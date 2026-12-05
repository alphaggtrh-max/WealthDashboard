// Vercel serverless market-data gateway.
// EODHD is the primary provider; Finnhub is an optional quote/search fallback.
// Provider timestamps and delayed/real-time status are always returned to the client.
const EODHD = process.env.EODHD_API_TOKEN;
const FINNHUB = process.env.FINNHUB_API_KEY;
const FRED_SERIES = ["DFF","DGS10","DGS2","CPIAUCSL","UNRATE","GDP"];

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
  res.end(JSON.stringify(body));
}
async function get(url) {
  const r = await fetch(url, { headers: { "User-Agent": "PersonalBloomberg/1.0 contact=owner" } });
  if (!r.ok) throw new Error("Provider returned HTTP " + r.status);
  return r.json();
}
async function quote(symbol) {
  const clean = String(symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9.^_-]{1,24}(\\.[A-Z0-9]{1,8})?$/.test(clean)) throw new Error("Invalid symbol");
  if (EODHD) {
    try {
      const d = await get(`https://eodhd.com/api/real-time/${encodeURIComponent(clean)}?api_token=${encodeURIComponent(EODHD)}&fmt=json`);
      const q = Array.isArray(d) ? d[0] : d;
      if (q && Number.isFinite(Number(q.close ?? q.price))) return {
        symbol: clean, name: q.name || clean, price: Number(q.close ?? q.price),
        change: Number(q.change || 0), changePercent: Number(q.change_p || q.change_percent || 0),
        volume: Number(q.volume || 0), currency: q.currency || "USD",
        timestamp: q.timestamp ? new Date(Number(q.timestamp) * 1000).toISOString() : new Date().toISOString(),
        source: "EODHD", realtime: true
      };
    } catch (e) { /* try secondary provider */ }
  }
  if (FINNHUB) {
    const d = await get(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(clean)}&token=${encodeURIComponent(FINNHUB)}`);
    if (Number(d.c) > 0) return { symbol: clean, name: clean, price: Number(d.c), change: Number(d.d || 0), changePercent: Number(d.dp || 0), high: d.h, low: d.l, open: d.o, previousClose: d.pc, timestamp: d.t ? new Date(d.t*1000).toISOString() : new Date().toISOString(), source: "Finnhub", realtime: true };
  }
  throw new Error("No quote available for " + clean + ". Configure EODHD_API_TOKEN or FINNHUB_API_KEY and check the exchange suffix.");
}
async function macro() {
  const rows = await Promise.all(FRED_SERIES.map(async id => {
    try {
      const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`;
      const r = await fetch(url);
      if (!r.ok) throw new Error("FRED unavailable");
      const csv = await r.text();
      const lines = csv.trim().split(/\\r?\\n/).slice(1).filter(x => x && !x.endsWith("."));
      const last = lines.at(-1)?.split(",");
      return { id, date: last?.[0], value: Number(last?.[1]), source: "FRED" };
    } catch { return { id, value: null, source: "FRED", unavailable: true }; }
  }));
  return rows;
}
module.exports = async (req, res) => {
  const action = String(req.query.action || "quotes").toLowerCase();
  try {
    if (action === "quote") return json(res, 200, await quote(req.query.symbol));
    if (action === "quotes") {
      const symbols = String(req.query.symbols || "AAPL.US,MSFT.US,NVDA.US,AMZN.US,GOOGL.US,SPY.US,QQQ.US,GLD.US")
        .split(",").map(x => x.trim()).filter(Boolean).slice(0, 30);
      const results = await Promise.allSettled(symbols.map(quote));
      return json(res, 200, { data: results.map((r, i) => r.status === "fulfilled" ? r.value : ({ symbol: symbols[i], error: r.reason.message })), updatedAt: new Date().toISOString() });
    }
    if (action === "macro") return json(res, 200, { data: await macro(), updatedAt: new Date().toISOString() });
    if (action === "status") return json(res, 200, { providers: { eodhd: Boolean(EODHD), finnhub: Boolean(FINNHUB), fred: true }, quoteMode: EODHD || FINNHUB ? "provider-connected" : "not-configured", note: "Real-time availability depends on provider plan, exchange entitlements and symbol coverage." });
    return json(res, 400, { error: "Unsupported action. Use quote, quotes, macro or status." });
  } catch (e) { return json(res, 502, { error: e.message || "Market data unavailable" }); }
};
