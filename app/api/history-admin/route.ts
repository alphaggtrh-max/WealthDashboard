import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cleanSymbol(value: unknown): string | null {
  const raw = String(value ?? "").trim().toUpperCase();
  if (!raw || raw.length > 24 || !/^[A-Z0-9.^_-]+(\.[A-Z0-9]{1,8})?$/.test(raw)) return null;
  return raw.endsWith(".US") ? raw.slice(0, -3) : raw;
}
function providerSymbol(symbol: string): string {
  const suffix = symbol.includes(".") ? symbol.split(".").pop() || "" : "";
  const exchanges = new Set(["US", "AS", "XETRA", "DE", "F", "LSE", "L", "TO", "PA", "SW", "MI", "MC", "HK", "T", "AU", "V", "NE", "ST", "OL", "CO", "BR", "VI", "WA", "SG", "KS", "KQ", "HE", "IR"]);
  if (exchanges.has(suffix)) return symbol;
  return symbol.includes(".") ? symbol.replace(/\./g, "-") + ".US" : symbol + ".US";
}
async function readSymbols(url: string): Promise<string[]> {
  const response = await fetch(url, { headers: { "User-Agent": "WealthDashboard/2.2" }, cache: "no-store" });
  if (!response.ok) throw new Error("Constituent list returned HTTP " + response.status);
  const csv = await response.text();
  const lines = csv.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error("Constituent list is empty.");
  const headers = lines[0].replace(/^\uFEFF/, "").split(",").map((x) => x.replace(/^"|"$/g, "").trim().toLowerCase());
  let index = headers.findIndex((x) => ["symbol", "ticker", "ticker symbol"].includes(x));
  if (index < 0) index = 0;
  return lines.slice(1).map((line) => {
    const cells = line.split(",");
    return cleanSymbol(cells[index]?.replace(/^"|"$/g, ""));
  }).filter((x): x is string => Boolean(x));
}

export async function GET() {
  try {
    const [groups, barCount, latest, total] = await Promise.all([
      prisma.historicalPriceSync.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.historicalPriceBar.count(),
      prisma.historicalPriceBar.aggregate({ _max: { updatedAt: true } }),
      prisma.historicalPriceSync.count(),
    ]);
    const statuses = Object.fromEntries(groups.map((group) => [group.status, group._count._all]));
    return NextResponse.json({
      ok: true, totalSymbols: total, cachedBars: barCount, statuses,
      lastDatabaseWrite: latest._max.updatedAt?.toISOString() ?? null,
      lookbackYears: Math.max(1, Math.min(5, Number(process.env.HISTORY_LOOKBACK_YEARS || 1))),
      dailyProviderLimit: 20, dailyBatchSize: 18,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Historical data status failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Could not read historical-data status." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  try {
    const body = await request.json().catch(() => ({}));
    const [positions, watchlist, legacyAssets, legacyT212] = await Promise.all([
      prisma.position.findMany({ select: { symbol: true } }),
      prisma.watchlistItem.findMany({ select: { symbol: true } }),
      prisma.legacyPortfolioAsset.findMany({ select: { ticker: true } }),
      prisma.legacyTrading212Position.findMany({ select: { ticker: true } }),
    ]);
    const symbols = new Set<string>();
    const add = (value: unknown) => { const symbol = cleanSymbol(value); if (symbol) symbols.add(symbol); };
    positions.forEach((row) => add(row.symbol));
    watchlist.forEach((row) => add(row.symbol));
    legacyAssets.forEach((row) => add(row.ticker));
    legacyT212.forEach((row) => add(row.ticker));

    const warnings: string[] = [];
    const lists = [
      ["S&P 500", "https://raw.githubusercontent.com/zyhe16/top-us-stock-tickers/main/tickers/sp500.csv"],
      ["Nasdaq-100", "https://raw.githubusercontent.com/Gary-Strauss/NASDAQ100_Constituents/master/data/nasdaq100_constituents.csv"],
    ] as const;
    const indexCounts: Record<string, number> = {};
    for (const [label, url] of lists) {
      try {
        const values = await readSymbols(url);
        indexCounts[label] = values.length;
        values.forEach((symbol) => add(symbol));
      } catch (error) {
        warnings.push(label + " list unavailable: " + (error instanceof Error ? error.message : "fetch failed"));
      }
    }

    const years = Math.max(1, Math.min(5, Number(process.env.HISTORY_LOOKBACK_YEARS || 1)));
    const targetFrom = new Date(Date.now() - years * 365 * 86400000);
    const rows = [...symbols].map((symbol) => ({
      symbol, providerSymbol: providerSymbol(symbol), status: "pending",
      targetFrom, lastError: null,
    }));
    const inserted = rows.length
      ? await prisma.historicalPriceSync.createMany({ data: rows, skipDuplicates: true })
      : { count: 0 };
    if (rows.length) {
      await prisma.historicalPriceSync.updateMany({
        where: { symbol: { in: rows.map((row) => row.symbol) }, targetFrom: { gt: targetFrom } },
        data: { targetFrom, status: "pending", lastAttemptAt: null, lastError: null },
      });
    }
    if (body?.retryBlocked === true) {
      await prisma.historicalPriceSync.updateMany({
        where: { status: "blocked" }, data: { status: "pending", lastAttemptAt: null, lastError: null, targetFrom },
      });
    }
    const counts = await prisma.historicalPriceSync.groupBy({ by: ["status"], _count: { _all: true } });
    return NextResponse.json({
      ok: true, addedToQueue: inserted.count, universeSymbols: symbols.size,
      indexCounts, portfolioSources: { livePositions: positions.length, watchlist: watchlist.length, legacyAssets: legacyAssets.length, trading212: legacyT212.length },
      lookbackYears: years, statuses: Object.fromEntries(counts.map((group) => [group.status, group._count._all])),
      warnings,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Historical data enqueue failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Could not queue historical symbols." }, { status: 500 });
  }
}
