import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PositionInput = {
  ticker?: unknown; isin?: unknown; name?: unknown; currency?: unknown;
  quantity?: unknown; currentPrice?: unknown; currentValue?: unknown;
  totalCost?: unknown; unrealizedProfitLoss?: unknown;
};
function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function stringOrNull(value: unknown): string | null {
  return value === null || value === undefined || value === "" ? null : String(value);
}
function dateOrNull(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}
function json(value: unknown): Prisma.InputJsonValue {
  return (value === undefined ? {} : value) as Prisma.InputJsonValue;
}
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function GET() {
  try {
    const [assets, snapshots, plans, extra, t212, history, portfolioValue] = await Promise.all([
      prisma.legacyPortfolioAsset.findMany({ orderBy: { name: "asc" } }),
      prisma.legacyPortfolioSnapshot.findMany({ orderBy: { snapshotAt: "asc" } }),
      prisma.legacySavingsPlan.findMany({ orderBy: { name: "asc" } }),
      prisma.legacyDatasetRecord.findMany({ where: { dataset: { in: ["portfolio_deposits", "portfolio_transfers", "portfolio_cash_adjustments", "portfolio_cash_basis_adjustments", "csv_import_history", "cashflow_settings", "trading212_performance"] } }, orderBy: [{ dataset: "asc" }, { sourceId: "asc" }] }),
      prisma.legacyTrading212Snapshot.findUnique({ where: { id: "latest" }, include: { positions: true } }),
      prisma.legacyPortfolioHistory.findMany({ orderBy: { snapshotAt: "asc" } }),
      prisma.legacyPortfolioValue.findUnique({ where: { id: "latest" } }),
    ]);
    const latestSnapshot = snapshots[snapshots.length - 1];
    const snapshotValues = object(latestSnapshot?.values);
    const legacyPositions = assets.map((asset) => {
      const raw = object(asset.rawData);
      const currentValue = numberOrNull(snapshotValues[asset.sourceId] ?? snapshotValues[String(raw.id ?? "")]) ?? 0;
      const totalCost = asset.totalCost ?? 0;
      return {
        id: asset.id, sourceId: asset.sourceId, ticker: asset.ticker ?? asset.isin ?? asset.name,
        isin: asset.isin, name: asset.name, currency: asset.currency ?? "EUR",
        quantity: asset.units ?? 0, currentPrice: asset.lastPrice ?? 0,
        currentValue, totalCost, unrealizedProfitLoss: asset.unrealizedProfitLoss ?? (currentValue - totalCost),
      };
    });
    const livePositions = (t212?.positions ?? []).map((p) => ({
      ticker: p.ticker ?? "", isin: p.isin, name: p.name ?? p.ticker ?? "Unknown instrument",
      currency: p.currency ?? t212?.currency ?? "EUR", quantity: p.quantity ?? 0,
      currentPrice: p.currentPrice ?? 0, currentValue: p.currentValue ?? 0,
      totalCost: p.totalCost ?? 0, unrealizedProfitLoss: p.unrealizedProfitLoss ?? 0,
    }));
    const historyRows = [
      ...history.map((item) => ({ date: item.snapshotAt.toISOString().slice(0, 10), value: item.value })),
      ...snapshots.map((item) => ({ date: item.snapshotAt.toISOString().slice(0, 10), value: Object.values(object(item.values)).reduce<number>((sum, v) => sum + (Number(v) || 0), 0) })),
    ];
    const byDate = new Map<string, { date: string; value: number; profitLoss?: number; invested?: number }>();
    historyRows.forEach((point) => byDate.set(point.date, point));
    extra.filter((row) => row.dataset === "trading212_performance").forEach((row) => {
      const performance = object(row.data);
      const point = byDate.get(row.sourceId);
      if (point) {
        const profitLoss = numberOrNull(performance.profitLoss);
        const invested = numberOrNull(performance.invested);
        if (profitLoss !== null) point.profitLoss = profitLoss;
        if (invested !== null) point.invested = invested;
      }
    });
    const selectedPositions = livePositions.length ? livePositions : legacyPositions.filter((p) => p.currentValue > 0);
    const total = t212?.totalValue ?? portfolioValue?.value ?? selectedPositions.reduce((sum, p) => sum + p.currentValue, 0);
    return NextResponse.json({
      ok: true, source: livePositions.length ? "Trading 212 cloud snapshot" : "Imported portfolio data",
      positions: selectedPositions, totalValue: total, currency: t212?.currency ?? portfolioValue?.currency ?? "EUR",
      capturedAt: t212?.capturedAt?.toISOString() ?? portfolioValue?.capturedAt?.toISOString() ?? null,
      history: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
      assets, savingsPlans: plans,
      additionalRecords: extra.map((row) => ({ dataset: row.dataset, sourceId: row.sourceId, data: row.data })),
      counts: { assets: assets.length, positions: selectedPositions.length, snapshots: snapshots.length, savingsPlans: plans.length },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Cloud portfolio read failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Portfolio-Daten konnten nicht aus der Cloud geladen werden." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 2_000_000) return NextResponse.json({ error: "Snapshot is too large." }, { status: 413 });
  try {
    const body = object(await request.json());
    const positions = Array.isArray(body.positions) ? body.positions as PositionInput[] : null;
    const capturedAt = dateOrNull(body.capturedAt) ?? new Date();
    const totalValue = numberOrNull(body.totalValue);
    if (!positions || positions.length > 2000 || totalValue === null || totalValue < 0) {
      return NextResponse.json({ error: "Ungültiger Portfolio-Snapshot." }, { status: 400 });
    }
    const environment = stringOrNull(body.environment);
    const currency = stringOrNull(body.currency) ?? "EUR";
    const rows = positions.map((p, index) => {
      const ticker = stringOrNull(p.ticker);
      const isin = stringOrNull(p.isin);
      const sourceId = [ticker || "unknown", isin || "", String(index)].join(":");
      return {
        id: "live:" + capturedAt.getTime() + ":" + index,
        sourceId, snapshotId: "latest",
        ticker, isin, name: stringOrNull(p.name), currency: stringOrNull(p.currency) ?? currency,
        quantity: numberOrNull(p.quantity), currentPrice: numberOrNull(p.currentPrice),
        currentValue: numberOrNull(p.currentValue), totalCost: numberOrNull(p.totalCost),
        unrealizedProfitLoss: numberOrNull(p.unrealizedProfitLoss), rawData: json(p),
      };
    });
    await prisma.$transaction(async (tx) => {
      await tx.legacyTrading212Position.deleteMany({ where: { snapshotId: "latest" } });
      await tx.legacyTrading212Snapshot.upsert({
        where: { id: "latest" },
        create: { id: "latest", capturedAt, environment, currency, totalValue },
        update: { capturedAt, environment, currency, totalValue, importedAt: new Date() },
      });
      if (rows.length) await tx.legacyTrading212Position.createMany({ data: rows });
      await tx.legacyPortfolioValue.upsert({
        where: { id: "latest" },
        create: { id: "latest", value: totalValue, capturedAt, currency, rawData: json({ value: totalValue, capturedAt: capturedAt.toISOString(), currency }) },
        update: { value: totalValue, capturedAt, currency, rawData: json({ value: totalValue, capturedAt: capturedAt.toISOString(), currency }), importedAt: new Date() },
      });
      const day = capturedAt.toISOString().slice(0, 10);
      const hasBrokerPerformance = rows.length > 0 && positions.every((position) => numberOrNull(position.unrealizedProfitLoss) !== null);
      const brokerProfitLoss = hasBrokerPerformance
        ? positions.reduce((sum, position) => sum + (numberOrNull(position.unrealizedProfitLoss) ?? 0), 0)
        : null;
      const brokerInvested = hasBrokerPerformance
        ? positions.reduce((sum, position) => sum + (numberOrNull(position.totalCost) ?? 0), 0)
        : null;
      if (brokerProfitLoss !== null && brokerInvested !== null) {
        await tx.legacyDatasetRecord.upsert({
          where: { dataset_sourceId: { dataset: "trading212_performance", sourceId: day } },
          create: {
            id: "trading212-performance:" + day,
            dataset: "trading212_performance",
            sourceId: day,
            data: json({ profitLoss: brokerProfitLoss, invested: brokerInvested, capturedAt: capturedAt.toISOString(), currency }),
          },
          update: {
            data: json({ profitLoss: brokerProfitLoss, invested: brokerInvested, capturedAt: capturedAt.toISOString(), currency }),
            importedAt: new Date(),
          },
        });
      }
      await tx.legacyPortfolioHistory.upsert({
        where: { sourceId: "trading212:" + day },
        create: { id: "trading212-history:" + day, sourceId: "trading212:" + day, snapshotAt: new Date(day + "T12:00:00.000Z"), value: totalValue },
        update: { value: totalValue, snapshotAt: new Date(day + "T12:00:00.000Z") },
      });
    });
    return NextResponse.json({ ok: true, positionCount: rows.length, capturedAt: capturedAt.toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Cloud portfolio write failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Portfolio-Snapshot konnte nicht in Neon gespeichert werden." }, { status: 500 });
  }
}
