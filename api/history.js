// Historical daily prices: Finnhub primary, EODHD shared-quota fallback.
const EODHD = process.env.EODHD_API_TOKEN || process.env.EODHistoricalData;
const FINNHUB = process.env.FINNHUB_API_KEY;
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");
  res.end(JSON.stringify(body));
}
const days = { "1w": 7, "1m": 31, "3m": 93, "6m": 186, "1y": 366, "2y": 731, "5y": 1827 };
function symbolForFinnhub(s) { return s.endsWith(".US") ? s.slice(0, -3) : s; }
async function providerError(response, provider) {
  const body = (await response.text()).trim().replace(/\s+/g, " ").slice(0, 220);
  return new Error(provider + " HTTP " + response.status + (body ? ": " + body : ""));
}
async function fromEodhd(symbol, from, to) {
  const url = "https://eodhd.com/api/eod/" + encodeURIComponent(symbol) + "?api_token=" + encodeURIComponent(EODHD) + "&fmt=json&period=d&from=" + from + "&to=" + to;
  const r = await fetch(url, { headers: { "User-Agent": "WealthDashboard/2.1" } });
  if (!r.ok) throw await providerError(r, "EODHD");
  const raw = await r.json();
  if (!Array.isArray(raw)) throw new Error(raw.message || "Unexpected EODHD response");
  return raw.map(x => ({ date: x.date, close: Number(x.adjusted_close ?? x.close), volume: Number(x.volume || 0) })).filter(x => x.date && Number.isFinite(x.close));
}
async function fromFinnhub(symbol, start, end) {
  const ticker = symbolForFinnhub(symbol);
  if (symbol.includes(".") && !symbol.endsWith(".US")) throw new Error("Finnhub does not support this exchange-qualified symbol; EODHD will be tried.");
  const url = "https://finnhub.io/api/v1/stock/candle?symbol=" + encodeURIComponent(ticker) + "&resolution=D&from=" + Math.floor(start.getTime() / 1000) + "&to=" + Math.floor(end.getTime() / 1000) + "&token=" + encodeURIComponent(FINNHUB);
  const r = await fetch(url, { headers: { "User-Agent": "WealthDashboard/2.1" } });
  if (!r.ok) throw await providerError(r, "Finnhub");
  const d = await r.json();
  if (d.s !== "ok" || !Array.isArray(d.c)) throw new Error("Finnhub returned no daily candles (" + (d.s || "unknown") + ").");
  return d.c.map((close, i) => ({ date: new Date(d.t[i] * 1000).toISOString().slice(0, 10), close: Number(close), volume: Number(d.v?.[i] || 0) })).filter(x => Number.isFinite(x.close));
}
module.exports = async (req, res) => {
  const symbol = String(req.query.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9.^_-]{1,24}(\.[A-Z0-9]{1,8})?$/.test(symbol)) return send(res, 400, { error: "Invalid symbol." });
  const range = String(req.query.range || "1y");
  if (!days[range]) return send(res, 400, { error: "Unsupported range." });
  const end = new Date(), start = new Date(Date.now() - days[range] * 86400000);
  const from = start.toISOString().slice(0, 10), to = end.toISOString().slice(0, 10), errors = [];
  if (FINNHUB) {
    try {
      const data = await fromFinnhub(symbol, start, end);
      if (data.length) return send(res, 200, { symbol, range, data, source: "Finnhub", updatedAt: new Date().toISOString() });
      errors.push("Finnhub returned no prices");
    } catch (e) { errors.push(e.message); }
  }
  if (EODHD) {
    const budget = await require("../lib/eodhd-quota")();
    if (budget.allowed) {
      try {
        const eodSymbol = symbol.includes(".") ? symbol : symbol + ".US";
        const data = await fromEodhd(eodSymbol, from, to);
        if (data.length) return send(res, 200, { symbol, range, data, source: "EODHD", updatedAt: new Date().toISOString(), fallback: Boolean(FINNHUB), quotaRemaining: budget.remaining, quotaStorage: budget.storage });
        errors.push("EODHD returned no prices");
      } catch (e) { errors.push(e.message); }
    } else errors.push("EODHD fallback skipped: " + budget.reason + (budget.count ? " (" + budget.count + "/" + budget.limit + " used)" : ""));
  }
  if (!FINNHUB && !EODHD) errors.push("Set FINNHUB_API_KEY and/or EODHD_API_TOKEN (or EODHistoricalData) in Vercel.");
  return send(res, FINNHUB || EODHD ? 502 : 503, { error: "Historical data unavailable. " + errors.join(" | ") });
};
