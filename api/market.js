// Vercel serverless market-data gateway. Finnhub primary; EODHD quota-limited fallback.
// Never synthesize prices. All provider credentials stay server-side.
const EODHD = process.env.EODHD_API_TOKEN || process.env.EODHistoricalData;
const FINNHUB = process.env.FINNHUB_API_KEY;
const FRED_KEY = process.env.FRED_API_KEY;
const FRED_SERIES = ["DFF", "DGS10", "DGS2", "CPIAUCSL", "UNRATE", "GDP"];

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
  res.end(JSON.stringify(body));
}
async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": "PersonalBloomberg/1.0" } });
  if (!r.ok) { const body = (await r.text()).trim().replace(/\\s+/g, " ").slice(0, 180); throw new Error("Provider returned HTTP " + r.status + (body ? ": " + body : "")); }
  return r.json();
}
async function quote(symbol) {
  const clean = String(symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9.^_-]{1,24}(\\.[A-Z0-9]{1,8})?$/.test(clean)) throw new Error("Invalid symbol");
  // Finnhub's US ticker format omits EODHD's .US suffix.
  if (FINNHUB && (!clean.includes(".") || clean.endsWith(".US"))) {
    const ticker = clean.endsWith(".US") ? clean.slice(0, -3) : clean;
    const d = await getJson("https://finnhub.io/api/v1/quote?symbol=" + encodeURIComponent(ticker) + "&token=" + encodeURIComponent(FINNHUB));
    if (Number(d.c) > 0) return {
      symbol: clean, name: clean, price: Number(d.c), change: Number(d.d || 0),
      changePercent: Number(d.dp || 0), volume: null,
      timestamp: d.t ? new Date(d.t * 1000).toISOString() : new Date().toISOString(),
      source: "Finnhub"
    };
    throw new Error("Finnhub returned no current quote for " + clean);
  }
  if (EODHD) {
    const budget = await require("../lib/eodhd-quota")();
    if (budget.allowed) {
      const d = await getJson("https://eodhd.com/api/real-time/" + encodeURIComponent(clean) + "?api_token=" + encodeURIComponent(EODHD) + "&fmt=json");
      const q = Array.isArray(d) ? d[0] : d;
      if (q && Number.isFinite(Number(q.close ?? q.price))) return {
        symbol: clean, name: q.name || clean, price: Number(q.close ?? q.price),
        change: Number(q.change || 0), changePercent: Number(q.change_p || q.change_percent || 0),
        volume: Number(q.volume || 0), currency: q.currency || "USD",
        timestamp: q.timestamp ? new Date(Number(q.timestamp) * 1000).toISOString() : new Date().toISOString(),
        source: "EODHD", quotaRemaining: budget.remaining
      };
    }
    throw new Error("EODHD fallback unavailable: " + (budget.reason || "daily request allowance unavailable"));
  }
  throw new Error(FINNHUB ? "Finnhub does not support this exchange-qualified symbol and EODHD is not configured." : "Set FINNHUB_API_KEY in Vercel to enable US market quotes.");
}

async function macro() {
  if (!FRED_KEY) return FRED_SERIES.map(id => ({ id, value: null, date: null, error: "FRED_API_KEY is not configured" }));
  return Promise.all(FRED_SERIES.map(async id => {
    try {
      const url = "https://api.stlouisfed.org/fred/series/observations?series_id=" + encodeURIComponent(id) +
        "&api_key=" + encodeURIComponent(FRED_KEY) + "&file_type=json&sort_order=desc&limit=1";
      const d = await getJson(url);
      const latest = (d.observations || []).find(x => x.value !== ".");
      return { id, value: latest?.value ?? null, date: latest?.date ?? null };
    } catch (error) {
      return { id, value: null, date: null, error: error instanceof Error ? error.message : "FRED request failed" };
    }
  }));
}

module.exports = async function marketHandler(req, res) {
  const action = String(req.query.action || "quotes").toLowerCase();
  if (action === "status") {
    return json(res, 200, {
      providers: { finnhub: Boolean(FINNHUB), eodhd: Boolean(EODHD), fred: Boolean(FRED_KEY) },
      primary: "Finnhub",
      fallback: "EODHD",
      checkedAt: new Date().toISOString()
    });
  }
  if (action === "macro") {
    const data = await macro();
    return json(res, 200, { data, source: "FRED", updatedAt: new Date().toISOString() });
  }
  if (action === "quote") {
    const symbol = String(req.query.symbol || "").trim().toUpperCase();
    try {
      const data = await quote(symbol);
      return json(res, 200, { ...data, updatedAt: new Date().toISOString() });
    } catch (error) {
      return json(res, 502, { error: error instanceof Error ? error.message : "Quote unavailable", symbol });
    }
  }
  if (action === "quotes") {
    const symbols = String(req.query.symbols || "").split(",").map(x => x.trim().toUpperCase()).filter(Boolean).slice(0, 20);
    if (!symbols.length) return json(res, 400, { error: "Provide at least one ticker in the symbols query parameter.", data: [] });
    const results = await Promise.all(symbols.map(async symbol => {
      try { return await quote(symbol); }
      catch (error) { return { symbol, error: error instanceof Error ? error.message : "Quote unavailable" }; }
    }));
    const available = results.filter(x => Number.isFinite(x.price));
    return json(res, available.length ? 200 : 502, {
      data: results,
      updatedAt: new Date().toISOString(),
      providers: { finnhub: Boolean(FINNHUB), eodhd: Boolean(EODHD) },
      error: available.length ? undefined : "No quotes could be retrieved. Check provider configuration and symbol coverage."
    });
  }
  return json(res, 400, { error: "Unsupported market action. Use status, quote, quotes or macro." });
};
