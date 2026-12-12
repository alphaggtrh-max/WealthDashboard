import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const DATASET = "portfolio_tracker_state";
const SOURCE_ID = "main";
type Row = Record<string, unknown>;
function obj(value: unknown): Row { return value && typeof value === "object" && !Array.isArray(value) ? value as Row : {}; }
function arr(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function json(value: unknown): Prisma.InputJsonValue { return (value === undefined ? {} : value) as Prisma.InputJsonValue; }
function specialIncomeRows(value: unknown) {
  const rows = arr(value).map((item) => obj(item)).filter((row) => {
    const type = String(row.type ?? "").toLowerCase();
    const title = String(row.title ?? "");
    const category = String(row.category ?? "");
    return type === "income" && (/bonus/i.test(title) || /special\s*income/i.test(title + " " + category));
  }).map((row) => ({
    id: String(row.id ?? ""),
    date: String(row.date ?? ""),
    title: String(row.title ?? "Special income"),
    amount: Number(row.amount ?? 0),
    category: String(row.category ?? "Special Income"),
    note: String(row.note ?? ""),
  })).filter((row) => row.id && /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.amount) && row.amount > 0);
  return [...new Map(rows.map((row) => [row.id, row])).values()];
}

export async function GET() {
  try {
    const [saved, cloudNotebookEntries] = await Promise.all([
      prisma.legacyDatasetRecord.findUnique({ where: { dataset_sourceId: { dataset: DATASET, sourceId: SOURCE_ID } } }),
      prisma.legacyNotebookEntry.findMany({ orderBy: [{ entryDate: "asc" }, { id: "asc" }] }),
    ]);
    const combinedNotebookEntries = [...(saved ? arr(obj(saved.data).notebookEntries) : []), ...cloudNotebookEntries.map((row) => row.rawData)];
    if (saved) {
      const savedData = obj(saved.data);
      return NextResponse.json({ ok: true, source: "neon", ...savedData, specialIncome: specialIncomeRows(combinedNotebookEntries) }, { headers: { "Cache-Control": "no-store" } });
    }

    const backup = await prisma.appPreference.findUnique({ where: { key: "legacy_browser_data_v1" } });
    if (!backup) return NextResponse.json({ ok: true, source: "empty", state: null, budgetData: null, notebookEntries: [], csvImportHistory: [] }, { headers: { "Cache-Control": "no-store" } });
    const envelope = obj(JSON.parse(backup.value));
    const storage = obj(envelope.storage);
    const state = storage["portfolio-tracker-v1"] ?? null;
    const budgetData = storage["wealth-budget-v1"] ?? null;
    const notebookEntries = arr(storage["wealth-notebook-v1"]);
    const csvImportHistory = arr(storage["wealth-csv-import-history-v1"]);
    return NextResponse.json({
      ok: true, source: "legacy-backup", state, budgetData, notebookEntries, csvImportHistory,
      specialIncome: specialIncomeRows([...notebookEntries, ...cloudNotebookEntries.map((row) => row.rawData)]),
      migratedAt: envelope.migratedAt ?? null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Portfolio tracker cloud read failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Portfolio-Tracker-Daten konnten nicht aus Neon geladen werden." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 4_000_000) return NextResponse.json({ error: "Portfolio backup is too large." }, { status: 413 });
  try {
    const body = obj(await request.json());
    const state = obj(body.state);
    const budgetData = obj(body.budgetData);
    const notebookEntries = arr(body.notebookEntries);
    const csvImportHistory = arr(body.csvImportHistory);
    if (!Array.isArray(state.assets) || !Array.isArray(state.plans) || !Array.isArray(state.deposits) ||
        !Array.isArray(state.snapshots) || !Array.isArray(state.transfers) ||
        !Array.isArray(state.cashAdjustments) || !Array.isArray(state.cashBasisAdjustments) ||
        notebookEntries.length > 5000 || csvImportHistory.length > 1000) {
      return NextResponse.json({ error: "Ungültiger Portfolio-Tracker-Datensatz." }, { status: 400 });
    }
    const data = {
      version: 1,
      updatedAt: new Date().toISOString(),
      state: json(state),
      budgetData: json(budgetData),
      notebookEntries: json(notebookEntries),
      csvImportHistory: json(csvImportHistory),
    };
    await prisma.legacyDatasetRecord.upsert({
      where: { dataset_sourceId: { dataset: DATASET, sourceId: SOURCE_ID } },
      create: { id: DATASET + ":" + SOURCE_ID, dataset: DATASET, sourceId: SOURCE_ID, data: json(data) },
      update: { data: json(data), importedAt: new Date() },
    });
    return NextResponse.json({
      ok: true, source: "neon", updatedAt: data.updatedAt,
      counts: {
        assets: arr(state.assets).length, plans: arr(state.plans).length,
        deposits: arr(state.deposits).length, snapshots: arr(state.snapshots).length,
        transfers: arr(state.transfers).length, cashAdjustments: arr(state.cashAdjustments).length,
        cashBasisAdjustments: arr(state.cashBasisAdjustments).length,
        notebookEntries: notebookEntries.length, csvImports: csvImportHistory.length,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Portfolio tracker cloud write failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Portfolio-Tracker-Daten konnten nicht in Neon gespeichert werden." }, { status: 500 });
  }
}
