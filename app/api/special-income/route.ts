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
  const raw = asObject(candidate);
  const rawDate = raw.date ?? raw.entryDate;
  const date = rawDate instanceof Date ? rawDate.toISOString().slice(0, 10) : String(rawDate ?? "").slice(0, 10);
  return {
    id: String(raw.id ?? raw.sourceId ?? ""),
    date,
    title: String(raw.title ?? raw.name ?? "Special income"),
    amount: Number(raw.amount ?? 0),
    category: String(raw.category ?? "Special Income"),
    note: String(raw.note ?? ""),
    type: String(raw.type ?? "").toLowerCase(),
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
    const [rows, saved, backup] = await Promise.all([
      prisma.legacyNotebookEntry.findMany({ orderBy: [{ entryDate: "asc" }, { id: "asc" }] }),
      prisma.legacyDatasetRecord.findUnique({ where: { dataset_sourceId: { dataset: "portfolio_tracker_state", sourceId: "main" } } }),
      prisma.appPreference.findUnique({ where: { key: "legacy_browser_data_v1" } }),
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

    // Prefer original rawData, but fall back to the normalized Prisma columns.
    // Older imports may have complete columns while rawData is partial.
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

    const entries = [...databaseEntries, ...savedEntries, ...backupEntries]
      .map(normalizeEntry)
      .filter(isSpecialIncome);
    const uniqueEntries = [...new Map(entries.map((entry) => [entry.id, entry])).values()]
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

    return NextResponse.json({ ok: true, entries: uniqueEntries, count: uniqueEntries.length }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Special income export failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Special income could not be loaded" }, { status: 500 });
  }
}
