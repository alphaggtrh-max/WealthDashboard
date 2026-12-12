import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: NextRequest) {
  const expected = process.env.WEALTHDASHBOARD_CFD_SYNC_TOKEN;
  const header = request.headers.get("authorization");
  if (!expected || expected.length < 32 || !header?.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7));
  const secret = Buffer.from(expected);
  return supplied.length === secret.length && timingSafeEqual(supplied, secret);
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function normalizeEntry(candidate: unknown) {
  const outer = asObject(candidate);
  const nested = asObject(outer.entry ?? outer.data ?? outer.payload);
  const raw = { ...nested, ...outer };
  const rawDate = raw.date ?? raw.entryDate ?? raw.createdAt ?? raw.timestamp ?? raw.month;
  let date = rawDate instanceof Date
    ? rawDate.toISOString().slice(0, 10)
    : String(rawDate ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{4}-\d{2}$/.test(String(rawDate ?? ""))) {
    date = String(rawDate).slice(0, 7) + "-01";
  }
  const title = String(raw.title ?? raw.name ?? raw.label ?? raw.description ?? raw.note ?? "Special income");
  const category = String(raw.category ?? raw.source ?? "Special Income");
  const rawType = String(raw.type ?? raw.entryType ?? raw.kind ?? raw.direction ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  const isBonusLabel = /bonus|special\s*income/i.test(title) || /bonus|special\s*income/i.test(category);
  const incomeTypes = new Set(["income", "bonus", "special_income", "credit", "deposit"]);
  const type = incomeTypes.has(rawType) || (!rawType && isBonusLabel) ? "income" : rawType;
  return {
    id: String(raw.id ?? raw.sourceId ?? ""),
    date,
    title,
    amount: Number(raw.amount ?? raw.value ?? 0),
    category,
    note: String(raw.note ?? raw.description ?? ""),
    type,
  };
}

function isSpecialIncome(entry: ReturnType<typeof normalizeEntry>) {
  return Boolean(
    entry.id &&
    entry.type === "income" &&
    (/bonus|special\s*income/i.test(entry.title) ||
      /bonus|special\s*income/i.test(entry.category)) &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
    Number.isFinite(entry.amount) &&
    entry.amount > 0
  );
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const [rows, saved, backup, ledgerRows, incomeRows, budgetIncomeRows] = await Promise.all([
      prisma.legacyNotebookEntry.findMany({ orderBy: [{ entryDate: "asc" }, { id: "asc" }] }),
      prisma.legacyDatasetRecord.findUnique({ where: { dataset_sourceId: { dataset: "portfolio_tracker_state", sourceId: "main" } } }),
      prisma.appPreference.findUnique({ where: { key: "legacy_browser_data_v1" } }),
      prisma.ledgerEntry.findMany({ where: { type: { in: ["income", "Income", "bonus", "Bonus"] } }, orderBy: [{ entryDate: "asc" }, { id: "asc" }] }),
      prisma.incomeEntry.findMany({ orderBy: [{ month: "asc" }, { id: "asc" }] }),
      prisma.legacyBudgetIncome.findMany({ orderBy: [{ month: "asc" }, { id: "asc" }] }),
    ]);

    const savedData = asObject(saved?.data);
    const savedEntries = Array.isArray(savedData.notebookEntries) ? savedData.notebookEntries as unknown[] : [];
    let backupEntries: unknown[] = [];
    if (backup?.value) {
      try {
        const envelope = asObject(JSON.parse(backup.value));
        const storage = asObject(envelope.storage);
        backupEntries = Array.isArray(storage["wealth-notebook-v1"]) ? storage["wealth-notebook-v1"] as unknown[] : [];
      } catch {
        console.warn("Legacy notebook backup could not be parsed for special income export.");
      }
    }

    const databaseEntries = rows.map((row) => {
      const raw = asObject(row.rawData);
      return {
        ...raw,
        id: raw.id ?? row.sourceId ?? row.id,
        type: raw.type ?? row.type,
        date: raw.date ?? row.entryDate,
        title: raw.title ?? row.title,
        amount: raw.amount ?? row.amount,
        category: raw.category ?? row.category,
        note: raw.note ?? row.note,
      };
    });
    const ledgerEntries = ledgerRows.map((row) => ({
      id: row.id,
      type: row.type,
      date: row.entryDate,
      title: row.note || row.category,
      amount: Number(row.amount),
      category: row.category,
      note: row.note || "",
    }));
    const currentIncomeEntries = incomeRows.map((row) => ({
      id: row.id,
      type: "income",
      date: /^\d{4}-\d{2}$/.test(row.month) ? row.month + "-01" : "",
      title: row.label,
      amount: Number(row.amount),
      category: row.label,
    }));
    const legacyBudgetEntries = budgetIncomeRows.map((row) => {
      const raw = asObject(row.rawData);
      return {
        ...raw,
        id: raw.id ?? row.sourceId ?? row.id,
        type: raw.type ?? "income",
        date: raw.date ?? (row.month && /^\d{4}-\d{2}$/.test(row.month) ? row.month + "-01" : ""),
        title: raw.title ?? raw.name ?? row.name ?? "Special income",
        amount: raw.amount ?? row.amount,
        category: raw.category ?? raw.name ?? row.name ?? "Special Income",
      };
    });

    const allCandidates = [
      ...databaseEntries,
      ...savedEntries,
      ...backupEntries,
      ...ledgerEntries,
      ...currentIncomeEntries,
      ...legacyBudgetEntries,
    ];
    const normalized = allCandidates.map(normalizeEntry);
    const entries = normalized.filter(isSpecialIncome);
    const uniqueEntries = [...new Map(entries.map((entry) => [entry.id, entry])).values()]
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

    console.info("Special income export completed", {
      notebookRows: rows.length,
      savedStateRows: savedEntries.length,
      backupRows: backupEntries.length,
      ledgerRows: ledgerRows.length,
      incomeRows: incomeRows.length,
      legacyBudgetIncomeRows: budgetIncomeRows.length,
      matchedEntries: uniqueEntries.length,
      totalAmount: Math.round(uniqueEntries.reduce((sum, entry) => sum + entry.amount, 0) * 100) / 100,
    });

    return NextResponse.json({
      ok: true,
      entries: uniqueEntries,
      count: uniqueEntries.length,
      diagnostics: {
        notebookRows: rows.length,
        savedStateRows: savedEntries.length,
        backupRows: backupEntries.length,
        ledgerRows: ledgerRows.length,
        incomeRows: incomeRows.length,
        legacyBudgetIncomeRows: budgetIncomeRows.length,
      },
    }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Special income export failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Special income could not be loaded" }, { status: 500 });
  }
}
