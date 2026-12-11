// Database-first daily history API. Provider requests only occur on a cache miss.
const { prisma, lookbackYears, isoDay, syncSymbol } = require("../lib/historical-data");

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(body));
}
const days = { "1w": 7, "1m": 31, "3m": 93, "6m": 186, "1y": 366, "2y": 731, "5y": 1827 };

module.exports = async (req, res) => {
  const symbol = String(req.query.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9.^_-]{1,24}(\.[A-Z0-9]{1,8})?$/.test(symbol)) return send(res, 400, { error: "Invalid symbol." });
  const cacheSymbol = symbol.endsWith(".US") ? symbol.slice(0, -3) : symbol;
  const range = String(req.query.range || "1y");
  if (!days[range]) return send(res, 400, { error: "Unsupported range." });

  const now = new Date();
  const requestedStart = new Date(now.getTime() - days[range] * 86400000);
  const maxHistoryStart = new Date(now.getTime() - lookbackYears() * 365 * 86400000);
  const effectiveStart = requestedStart > maxHistoryStart ? requestedStart : maxHistoryStart;
  const from = isoDay(effectiveStart);
  const to = isoDay(now);

  try {
    let rows = await prisma.historicalPriceBar.findMany({
      where: { symbol: cacheSymbol, date: { gte: new Date(from + "T00:00:00.000Z"), lte: new Date(to + "T00:00:00.000Z") } },
      orderBy: { date: "asc" },
    });

    if (!rows.length) {
      const syncState = await prisma.historicalPriceSync.findUnique({ where: { symbol: cacheSymbol } });
      if (syncState?.status === "blocked") {
        return send(res, 502, { error: syncState.lastError || "Historical provider access is blocked for this symbol.", symbol, source: "Neon" });
      }
      const recentFailure = syncState?.status === "error" && syncState.lastAttemptAt &&
        Date.now() - syncState.lastAttemptAt.getTime() < 12 * 60 * 60 * 1000;
      if (recentFailure) {
        return send(res, 502, { error: syncState.lastError || "Historical data is queued for retry.", symbol, source: "Neon" });
      }
      if (!(process.env.EODHD_API_TOKEN || process.env.EODHistoricalData)) {
        return send(res, 503, { error: "No cached history yet. Configure EODHD_API_TOKEN to populate the Neon cache.", symbol });
      }
      const result = await syncSymbol(cacheSymbol, from, to);
      if (result.status !== "ready") {
        return send(res, result.status === "quota" ? 429 : 502, {
          error: result.error || "Historical data is not available yet.",
          symbol, cacheStatus: result.status, quotaRemaining: result.quotaRemaining,
        });
      }
      rows = await prisma.historicalPriceBar.findMany({
        where: { symbol: cacheSymbol, date: { gte: new Date(from + "T00:00:00.000Z"), lte: new Date(to + "T00:00:00.000Z") } },
        orderBy: { date: "asc" },
      });
    }

    if (!rows.length) return send(res, 404, { error: "No daily prices are available in the configured history window.", symbol });
    const firstDate = rows[0].date.toISOString().slice(0, 10);
    const latestDate = rows[rows.length - 1].date.toISOString().slice(0, 10);
    const syncState = await prisma.historicalPriceSync.findUnique({ where: { symbol: cacheSymbol } });
    return send(res, 200, {
      symbol, range,
      data: rows.map((row) => ({
        date: row.date.toISOString().slice(0, 10),
        open: row.open, high: row.high, low: row.low,
        close: row.close, adjustedClose: row.adjustedClose, volume: row.volume,
      })),
      source: "Neon",
      provider: syncState?.source || "EODHD",
      updatedAt: syncState?.lastSyncedAt?.toISOString() || rows[rows.length - 1].updatedAt.toISOString(),
      coverageFrom: firstDate,
      coverageTo: latestDate,
      partial: new Date(firstDate + "T00:00:00.000Z").getTime() > requestedStart.getTime() + 7 * 86400000,
      configuredLookbackYears: lookbackYears(),
    });
  } catch (error) {
    console.error("Historical cache read failed:", error instanceof Error ? error.message : "unknown error");
    return send(res, 500, { error: "Unable to read historical prices from Neon.", symbol });
  }
};
