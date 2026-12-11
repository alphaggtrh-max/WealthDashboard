// Neon-backed daily OHLCV cache and quota-aware EODHD synchronizer.
const { PrismaClient } = require("@prisma/client");
const prisma = globalThis.__wealthHistoricalPrisma || new PrismaClient();
globalThis.__wealthHistoricalPrisma = prisma;

function lookbackYears() {
  const value = Number(process.env.HISTORY_LOOKBACK_YEARS || 1);
  return Math.max(1, Math.min(5, Number.isFinite(value) ? Math.floor(value) : 1));
}
function providerSymbol(symbol) {
  const value = String(symbol || "").trim().toUpperCase();
  const suffix = value.includes(".") ? value.split(".").pop() : "";
  const exchanges = new Set(["US", "AS", "XETRA", "DE", "F", "LSE", "L", "TO", "PA", "SW", "MI", "MC", "HK", "T", "AU", "V", "NE", "ST", "OL", "CO", "BR", "VI", "WA", "SG", "KS", "KQ", "HE", "OL", "IR"]);
  if (exchanges.has(suffix)) return value;
  return value.includes(".") ? value.replace(/\./g, "-") + ".US" : value + ".US";
}
function isoDay(value) {
  return new Date(value).toISOString().slice(0, 10);
}
async function fetchEodhd(symbol, from, to) {
  const token = process.env.EODHD_API_TOKEN || process.env.EODHistoricalData;
  if (!token) throw new Error("EODHD_API_TOKEN is not configured.");
  const url = "https://eodhd.com/api/eod/" + encodeURIComponent(symbol) +
    "?api_token=" + encodeURIComponent(token) + "&fmt=json&period=d&from=" + from + "&to=" + to;
  const response = await fetch(url, { headers: { "User-Agent": "WealthDashboard/2.2" } });
  if (!response.ok) {
    const body = (await response.text()).trim().replace(/\s+/g, " ").slice(0, 220);
    const error = new Error("EODHD HTTP " + response.status + (body ? ": " + body : ""));
    error.status = response.status;
    throw error;
  }
  const raw = await response.json();
  if (!Array.isArray(raw)) throw new Error(raw.message || "Unexpected EODHD response.");
  return raw.map((row) => {
    const rawClose = Number(row.close);
    const adjustedClose = Number(row.adjusted_close ?? row.close);
    const factor = rawClose > 0 && Number.isFinite(adjustedClose) ? adjustedClose / rawClose : 1;
    return {
      date: row.date,
      open: Number.isFinite(Number(row.open)) ? Number(row.open) * factor : null,
      high: Number.isFinite(Number(row.high)) ? Number(row.high) * factor : null,
      low: Number.isFinite(Number(row.low)) ? Number(row.low) * factor : null,
      close: adjustedClose,
      adjustedClose: Number.isFinite(adjustedClose) ? adjustedClose : null,
      volume: Number.isFinite(Number(row.volume)) ? Number(row.volume) : null,
    };
  }).filter((row) => row.date && Number.isFinite(row.close) && row.close > 0);
}
async function storeBars(symbol, bars) {
  if (!bars.length) return 0;
  const data = bars.map((bar) => ({
    symbol,
    date: new Date(bar.date + "T00:00:00.000Z"),
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    adjustedClose: bar.adjustedClose,
    volume: bar.volume,
    source: "EODHD",
  }));
  const result = await prisma.historicalPriceBar.createMany({ data, skipDuplicates: true });
  return result.count;
}
async function syncSymbol(symbol, from, to, options = {}) {
  const normalized = String(symbol || "").trim().toUpperCase();
  const provider = providerSymbol(normalized);
  const existing = await prisma.historicalPriceSync.findUnique({ where: { symbol: normalized } });
  if (!options.force && existing?.status === "blocked") {
    return { symbol: normalized, status: "blocked", error: existing.lastError || "Provider access blocked." };
  }
  const reserve = await require("./eodhd-quota")();
  if (!reserve.allowed) return { symbol: normalized, status: "quota", error: reserve.reason, quotaRemaining: reserve.remaining };
  const attemptedAt = new Date();
  try {
    const bars = await fetchEodhd(provider, from, to);
    const inserted = await storeBars(normalized, bars);
    await prisma.historicalPriceSync.upsert({
      where: { symbol: normalized },
      create: {
        symbol: normalized, providerSymbol: provider, status: bars.length ? "ready" : "error",
        targetFrom: new Date(from + "T00:00:00.000Z"), lastSyncedAt: bars.length ? attemptedAt : null,
        lastAttemptAt: attemptedAt, barsCount: inserted, source: "EODHD",
        lastError: bars.length ? null : "EODHD returned no daily prices.",
      },
      update: {
        providerSymbol: provider, status: bars.length ? "ready" : "error",
        ...(bars.length ? { lastSyncedAt: attemptedAt } : {}),
        lastAttemptAt: attemptedAt, barsCount: { increment: inserted }, source: "EODHD",
        lastError: bars.length ? null : "EODHD returned no daily prices.",
      },
    });
    return { symbol: normalized, status: bars.length ? "ready" : "empty", received: bars.length, inserted, quotaRemaining: reserve.remaining };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Historical data request failed.";
    const blocked = Number(error?.status) === 403;
    await prisma.historicalPriceSync.upsert({
      where: { symbol: normalized },
      create: {
        symbol: normalized, providerSymbol: provider, status: blocked ? "blocked" : "error",
        targetFrom: new Date(from + "T00:00:00.000Z"), lastAttemptAt: attemptedAt, lastError: message,
      },
      update: {
        providerSymbol: provider, status: blocked ? "blocked" : "error",
        lastAttemptAt: attemptedAt, lastError: message,
      },
    });
    return { symbol: normalized, status: blocked ? "blocked" : "error", error: message };
  }
}
async function refreshQueued(limit = 18) {
  const now = new Date();
  const retryBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const jobs = await prisma.historicalPriceSync.findMany({
    where: {
      status: { in: ["pending", "error", "ready"] },
      AND: [
        { OR: [{ status: "pending" }, { lastSyncedAt: null }, { lastSyncedAt: { lt: retryBefore } }] },
        { OR: [{ status: "pending" }, { lastAttemptAt: null }, { lastAttemptAt: { lt: retryBefore } }] },
      ],
    },
    orderBy: [{ lastSyncedAt: "asc" }, { symbol: "asc" }],
    take: Math.max(1, Math.min(18, Number(limit) || 18)),
  });
  const results = [];
  const years = lookbackYears();
  for (const job of jobs) {
    const oldest = await prisma.historicalPriceBar.findFirst({
      where: { symbol: job.symbol }, orderBy: { date: "asc" }, select: { date: true },
    });
    const needsBackfill = job.targetFrom && oldest && job.targetFrom.getTime() < oldest.date.getTime() - 10 * 86400000;
    const start = !job.lastSyncedAt || needsBackfill
      ? (job.targetFrom || new Date(Date.now() - years * 365 * 86400000))
      : new Date(job.lastSyncedAt.getTime() - 7 * 86400000);
    const result = await syncSymbol(job.symbol, isoDay(start), isoDay(now));
    results.push(result);
    if (result.status === "quota") break;
  }
  const remaining = await prisma.historicalPriceSync.count({ where: { status: "pending" } });
  return { processed: results.length, remainingPending: remaining, results };
}
module.exports = { prisma, lookbackYears, providerSymbol, isoDay, fetchEodhd, storeBars, syncSymbol, refreshQueued };
