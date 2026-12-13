import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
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

function json(value: unknown): Prisma.InputJsonValue { return value as Prisma.InputJsonValue; }

function todayInBerlin() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return part("year") + "-" + part("month") + "-" + part("day");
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

function isImportableIncome(entry: ReturnType<typeof normalizeEntry>) {
  return Boolean(
    entry.id &&
    entry.type === "income" &&
    !/^tradinggh(?:-|$)/i.test(entry.id) &&
    !/^tradinggh(?:-|$)/i.test(entry.category) &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
    Number.isFinite(entry.amount) &&
    entry.amount > 0
  );
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const [rows, saved, backup, ledgerRows, incomeRows, budgetIncomeRows, cashflowSettings] = await Promise.all([
      prisma.legacyNotebookEntry.findMany({ orderBy: [{ entryDate: "asc" }, { id: "asc" }] }),
      prisma.legacyDatasetRecord.findUnique({ where: { dataset_sourceId: { dataset: "portfolio_tracker_state", sourceId: "main" } } }),
      prisma.appPreference.findUnique({ where: { key: "legacy_browser_data_v1" } }),
      prisma.ledgerEntry.findMany({ where: { type: { in: ["income", "Income", "bonus", "Bonus"] } }, orderBy: [{ entryDate: "asc" }, { id: "asc" }] }),
      prisma.incomeEntry.findMany({ orderBy: [{ month: "asc" }, { id: "asc" }] }),
      prisma.legacyBudgetIncome.findMany({ orderBy: [{ month: "asc" }, { id: "asc" }] }),
      prisma.legacyDatasetRecord.findUnique({ where: { dataset_sourceId: { dataset: "cashflow_settings", sourceId: "default" } } }),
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

    const syncOverrides = await prisma.legacyDatasetRecord.findMany({
      where: { dataset: "special_income_sync" },
    });
    // Older portfolio/notebook backups may contain stale copies of the same
    // transaction ID. Put the live Neon cash-flow notebook rows last so they
    // win deduplication after edits made in Cash Flow & Budget.
    const allCandidates = [
      ...savedEntries,
      ...backupEntries,
      ...ledgerEntries,
      ...databaseEntries,
    ];
    const normalized = allCandidates.map(normalizeEntry);
    const entries = normalized.filter(isImportableIncome);
    const overrideMap = new Map(syncOverrides.map((row) => [row.sourceId, asObject(row.data)]));
    const overridden = entries.flatMap((entry) => {
      const override = overrideMap.get(entry.id);
      if (override?.deleted === true) return [];
      return [override ? normalizeEntry({ ...entry, ...override, id: entry.id }) : entry];
    });
    const uniqueEntries = [...new Map(overridden.filter(isImportableIncome).map((entry) => [entry.id, entry])).values()]
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    const today = todayInBerlin();
    const recordingStartMonth = String(asObject(cashflowSettings?.data).startMonth || "");
    const recordingStartDate = /^\\d{4}-\\d{2}$/.test(recordingStartMonth)
      ? recordingStartMonth + "-01"
      : (uniqueEntries[0]?.date || today);
    // Future-dated records remain in WealthDashboard, but are not exported as
    // completed historical cash deposits until their date has actually passed.
    const historicalEntries = uniqueEntries.filter((entry) => entry.date >= recordingStartDate && entry.date <= today);

    console.info("Special income export completed", {
      notebookRows: rows.length,
      savedStateRows: savedEntries.length,
      backupRows: backupEntries.length,
      ledgerRows: ledgerRows.length,
      incomeRows: incomeRows.length,
      legacyBudgetIncomeRows: budgetIncomeRows.length,
      matchedEntries: historicalEntries.length,
      excludedFutureEntries: uniqueEntries.filter((entry) => entry.date > today).length,
      recordingStartDate,
      today,
      totalAmount: Math.round(historicalEntries.reduce((sum, entry) => sum + entry.amount, 0) * 100) / 100,
    });

    return NextResponse.json({
      ok: true,
      authoritative: true,
      entries: historicalEntries,
      count: historicalEntries.length,
      diagnostics: {
        notebookRows: rows.length,
        savedStateRows: savedEntries.length,
        backupRows: backupEntries.length,
        ledgerRows: ledgerRows.length,
        incomeRows: incomeRows.length,
        legacyBudgetIncomeRows: budgetIncomeRows.length,
        recordingStartDate,
        throughDate: today,
        excludedFutureEntries: uniqueEntries.length - historicalEntries.length,
      },
    }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Special income export failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Special income could not be loaded" }, { status: 500 });
  }
}


export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json() as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.trim().slice(0, 180) : "";
    const action = body.action;
    if (!id || (action !== "upsert" && action !== "delete")) {
      return NextResponse.json({ error: "Invalid special income mutation" }, { status: 400 });
    }
    const sourceId = id;
    if (action === "delete") {
      await prisma.legacyDatasetRecord.upsert({
        where: { dataset_sourceId: { dataset: "special_income_sync", sourceId } },
        create: { id: "special-income-sync-" + sourceId, dataset: "special_income_sync", sourceId, data: json({ deleted: true }) },
        update: { data: json({ deleted: true }), importedAt: new Date() },
      });
      return NextResponse.json({ ok: true, id, deleted: true }, { headers: { "Cache-Control": "no-store" } });
    }
    const date = typeof body.date === "string" ? body.date.slice(0, 10) : "";
    const amount = Number(body.amount);
    const title = typeof body.title === "string" ? body.title.slice(0, 180) : "Special income";
    const category = typeof body.category === "string" ? body.category.slice(0, 120) : "Special Income";
    const note = typeof body.note === "string" ? body.note.slice(0, 1000) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "Invalid special income date or amount" }, { status: 400 });
    }
    const data = { id, date, title, amount, category, note, type: "income", deleted: false };
    await prisma.legacyDatasetRecord.upsert({
      where: { dataset_sourceId: { dataset: "special_income_sync", sourceId } },
      create: { id: "special-income-sync-" + sourceId, dataset: "special_income_sync", sourceId, data: json(data) },
      update: { data: json(data), importedAt: new Date() },
    });
    return NextResponse.json({ ok: true, id, entry: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Special income mutation failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Special income could not be updated" }, { status: 500 });
  }
}
