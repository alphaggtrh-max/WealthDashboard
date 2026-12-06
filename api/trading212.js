// Read-only Trading 212 API integration for Vercel.
// Credentials remain server-side. Successful snapshots are cached per warm function
// instance, and upstream 429 responses trigger a cooldown.
const KEY = process.env.TRADING212_API_KEY;
const SECRET = process.env.TRADING212_API_SECRET;
const ENV = String(process.env.TRADING212_ENV || "live").toLowerCase();
const BASE = ENV === "demo" ? "https://demo.trading212.com/api/v0" : "https://live.trading212.com/api/v0";
const CACHE_TTL_MS = 60_000;
const DEFAULT_COOLDOWN_MS = 60_000;
let snapshotCache = null;
let snapshotCachedAt = 0;
let syncInFlight = null;
let rateLimitedUntil = 0;

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  return res.end(JSON.stringify(body));
}
function retrySeconds() {
  return Math.max(1, Math.ceil((rateLimitedUntil - Date.now()) / 1000));
}
async function t212(path) {
  const auth = Buffer.from(KEY + ":" + SECRET, "utf8").toString("base64");
  const response = await fetch(BASE + path, {
    headers: { Authorization: "Basic " + auth, Accept: "application/json", "User-Agent": "WealthDashboard/1.0" }
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
  if (!response.ok) {
    const messages = {
      401: "Trading 212 rejected the API credentials. Check the key and secret.",
      403: "The API key is missing the required account or portfolio permissions.",
      429: "Trading 212 rate limit reached. The integration is cooling down before the next request."
    };
    if (response.status === 429) {
      const header = response.headers.get("retry-after");
      const retryMs = header && /^\d+$/.test(header) ? Number(header) * 1000 : DEFAULT_COOLDOWN_MS;
      rateLimitedUntil = Math.max(rateLimitedUntil, Date.now() + retryMs);
    }
    const error = new Error(messages[response.status] || ("Trading 212 returned HTTP " + response.status));
    error.status = response.status;
    throw error;
  }
  return data;
}
async function fetchSnapshot() {
  if (Date.now() < rateLimitedUntil) {
    const error = new Error("Trading 212 rate limit cooldown is active. Try again in " + retrySeconds() + " seconds.");
    error.status = 429;
    error.retryAfter = retrySeconds();
    throw error;
  }
  // Sequential requests avoid bursting both endpoints at once.
  const summary = await t212("/equity/account/summary");
  const rawPositions = await t212("/equity/positions");
  const positions = (Array.isArray(rawPositions) ? rawPositions : []).map(p => ({
    ticker: p.instrument && p.instrument.ticker || "",
    isin: p.instrument && p.instrument.isin || "",
    name: p.instrument && p.instrument.name || (p.instrument && p.instrument.ticker) || "Unknown instrument",
    currency: p.instrument && p.instrument.currency || summary.currency || "EUR",
    quantity: Number(p.quantity) || 0,
    currentPrice: Number(p.currentPrice) || 0,
    currentValue: Number(p.walletImpact && p.walletImpact.currentValue) || 0,
    totalCost: Number(p.walletImpact && p.walletImpact.totalCost) || 0,
    unrealizedProfitLoss: Number(p.walletImpact && p.walletImpact.unrealizedProfitLoss) || 0
  }));
  return {
    configured: true,
    environment: ENV === "demo" ? "demo" : "live",
    currency: summary.currency || "EUR",
    totalValue: Number(summary.totalValue ?? summary.investments?.currentValue) || 0,
    cash: summary.cash || null,
    investments: summary.investments || null,
    positions,
    capturedAt: new Date().toISOString()
  };
}
module.exports = async (req, res) => {
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "GET" && req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (!KEY || !SECRET) return send(res, 200, {
    configured: false,
    environment: ENV === "demo" ? "demo" : "live",
    message: "Add TRADING212_API_KEY and TRADING212_API_SECRET to Vercel Environment Variables."
  });

  // Status checks must not consume Trading 212 API quota.
  if (req.method === "GET") {
    return send(res, 200, {
      configured: true,
      connected: Boolean(snapshotCache && Date.now() - snapshotCachedAt < CACHE_TTL_MS),
      environment: ENV === "demo" ? "demo" : "live",
      mode: "read-only",
      provider: "Trading 212",
      cached: Boolean(snapshotCache),
      capturedAt: snapshotCache?.capturedAt || null,
      rateLimited: Date.now() < rateLimitedUntil,
      retryAfter: Date.now() < rateLimitedUntil ? retrySeconds() : 0
    });
  }

  if (Date.now() < rateLimitedUntil) {
    return send(res, 429, { error: "Trading 212 rate limit cooldown is active. Try again in " + retrySeconds() + " seconds.", retryAfter: retrySeconds(), cached: Boolean(snapshotCache) });
  }
  if (snapshotCache && Date.now() - snapshotCachedAt < CACHE_TTL_MS) {
    return send(res, 200, { ...snapshotCache, cached: true });
  }
  if (!syncInFlight) {
    syncInFlight = fetchSnapshot()
      .then(data => {
        snapshotCache = data;
        snapshotCachedAt = Date.now();
        return data;
      })
      .finally(() => { syncInFlight = null; });
  }
  try {
    const data = await syncInFlight;
    return send(res, 200, { ...data, cached: false });
  } catch (error) {
    return send(res, error.status || 502, {
      error: error.message || "Trading 212 sync failed",
      retryAfter: error.retryAfter || (error.status === 429 ? retrySeconds() : 0),
      cached: Boolean(snapshotCache)
    });
  }
};
