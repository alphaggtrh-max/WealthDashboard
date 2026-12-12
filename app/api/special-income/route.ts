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

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const [rows, saved, backup] = await Promise.all([
      prisma.legacyNotebookEntry.findMany({ orderBy: [{ entryDate: "asc" }, { id: "asc" }] }),
      prisma.legacyDatasetRecord.findUnique({ where: { dataset_sourceId: { dataset: "portfolio_tracker_state", sourceId: "main" } } }),
      prisma.appPreference.findUnique({ where: { key: "legacy_browser_data_v1" } }),
    ]);
    const savedEntries = Array.isArray(asObject(saved?.data).notebookEntries) ? asObject(saved?.data).notebookEntries as unknown[] : [];
    const envelope = asObject(backup ? JSON.parse(backup.value) : {});
    const storage = asObject(envelope.storage);
    const backupEntries = Array.isArray(storage["wealth-notebook-v1"]) ? storage["wealth-notebook-v1"] as unknown[] : [];
    const candidates = [...rows.map((row) => row.rawData), ...savedEntries, ...backupEntries];
    const entries = candidates.map((candidate) => {
      const raw = asObject(candidate);
      const title = String(raw.title ?? "Special income");
      const category = String(raw.category ?? "Special Income");
      const type = String(raw.type ?? "").toLowerCase();
      const date = String(raw.date ?? "");
      const amount = Number(raw.amount ?? 0);
      return {
        id: String(raw.id ?? ""),
        date: date.slice(0, 10),
        title,
        amount,
        category,
        note: String(raw.note ?? ""),
        type,
      };
    }).filter((entry) =>
      entry.id &&
      entry.type === "income" &&
      (/bonus/i.test(entry.title) || /special\s*income/i.test(entry.title + " " + entry.category)) &&
      /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
      Number.isFinite(entry.amount) && entry.amount > 0
    );
    const uniqueEntries = [...new Map(entries.map((entry) => [entry.id, entry])).values()];
    return NextResponse.json({ ok: true, entries: uniqueEntries, count: uniqueEntries.length }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Special income export failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Special income could not be loaded" }, { status: 500 });
  }
}
