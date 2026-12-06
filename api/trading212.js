// Read-only Trading 212 API integration for Vercel.
// Credentials are server-side environment variables and are never returned to the browser.
const KEY = process.env.TRADING212_API_KEY;
const SECRET = process.env.TRADING212_API_SECRET;
const ENV = String(process.env.TRADING212_ENV || "live").toLowerCase();
const BASE = ENV === "demo" ? "https://demo.trading212.com/api/v0" : "https://live.trading212.com/api/v0";

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  return res.end(JSON.stringify(body));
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
      429: "Trading 212 rate limit reached. Wait before trying again."
    };
    const error = new Error(messages[response.status] || ("Trading 212 returned HTTP " + response.status));
    error.status = response.status;
    throw error;
  }
  return data;
}
module.exports = async (req, res) => {
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "GET" && req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (!KEY || !SECRET) return send(res, 200, {
    configured: false, environment: ENV === "demo" ? "demo" : "live",
    message: "Add TRADING212_API_KEY and TRADING212_API_SECRET to Vercel Environment Variables."
  });
  if (req.method === "GET") {
    try {
      const summary = await t212("/equity/account/summary");
      return send(res, 200, {
        configured: true, connected: true, environment: ENV === "demo" ? "demo" : "live",
        mode: "read-only", provider: "Trading 212", currency: summary.currency || "EUR",
        totalValue: Number(summary.totalValue ?? summary.investments?.currentValue) || 0
      });
    } catch (error) {
      return send(res, error.status || 502, { configured: true, connected: false, error: error.message || "Trading 212 connection failed" });
    }
  }
  try {
    const [summary, rawPositions] = await Promise.all([
      t212("/equity/account/summary"),
      t212("/equity/positions")
    ]);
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
    return send(res, 200, {
      configured: true, environment: ENV === "demo" ? "demo" : "live",
      currency: summary.currency || "EUR",
      totalValue: Number(summary.totalValue ?? summary.investments?.currentValue) || 0,
      cash: summary.cash || null,
      investments: summary.investments || null,
      positions, capturedAt: new Date().toISOString()
    });
  } catch (error) {
    return send(res, error.status || 502, { error: error.message || "Trading 212 sync failed" });
  }
};
