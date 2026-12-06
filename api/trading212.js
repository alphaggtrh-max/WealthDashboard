// Read-only Trading 212 integration.
// The browser never receives API credentials. Keep this endpoint deliberately
// lightweight: the current portfolio sync needs only the open-positions route.
const KEY = process.env.TRADING212_API_KEY;
const SECRET = process.env.TRADING212_API_SECRET;
const ENV = String(process.env.TRADING212_ENV || "live").toLowerCase();
const BASE = ENV === "demo" ? "https://demo.trading212.com/api/v0" : "https://live.trading212.com/api/v0";

function send(res, status, body, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  for (const [name, value] of Object.entries(extraHeaders)) res.setHeader(name, value);
  return res.end(JSON.stringify(body));
}

async function t212(path) {
  const auth = Buffer.from(KEY + ":" + SECRET, "utf8").toString("base64");
  const response = await fetch(BASE + path, {
    headers: {
      Authorization: "Basic " + auth,
      Accept: "application/json",
      "User-Agent": "WealthDashboard/1.1"
    }
  });
  const headers = {
    limit: response.headers.get("x-ratelimit-limit"),
    period: response.headers.get("x-ratelimit-period"),
    remaining: response.headers.get("x-ratelimit-remaining"),
    reset: response.headers.get("x-ratelimit-reset"),
    used: response.headers.get("x-ratelimit-used")
  };
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = {}; }

  if (!response.ok) {
    let message = "Trading 212 returned HTTP " + response.status;
    if (response.status === 401) message = "Trading 212 rejected the API credentials. Check the key and secret.";
    if (response.status === 403) message = "The API key is missing the required account or portfolio permissions.";
    if (response.status === 429) {
      const resetAt = headers.reset ? new Date(Number(headers.reset) * 1000).toISOString() : null;
      message = "Trading 212 rate limit reached." + (resetAt ? " Try again after " + resetAt + "." : " Wait before trying again.");
    }
    const error = new Error(message);
    error.status = response.status;
    error.rateLimit = headers;
    throw error;
  }
  return { data, rateLimit: headers };
}

module.exports = async (req, res) => {
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "GET" && req.method !== "POST") return send(res, 405, { error: "Method not allowed" });

  if (!KEY || !SECRET) return send(res, 200, {
    configured: false,
    connected: false,
    environment: ENV === "demo" ? "demo" : "live",
    message: "Add TRADING212_API_KEY and TRADING212_API_SECRET to Vercel Environment Variables."
  });

  // A connection check must not call Trading 212. The account summary endpoint
  // is limited to one request every five seconds; making a remote request here
  // caused the page-load check and immediate sync to collide.
  if (req.method === "GET") {
    return send(res, 200, {
      configured: true,
      connected: null,
      environment: ENV === "demo" ? "demo" : "live",
      mode: "read-only",
      provider: "Trading 212",
      message: "Credentials are configured. Run a sync to verify the API connection."
    });
  }

  try {
    // Open positions is the only remote call needed for the current holdings
    // snapshot. It has its own documented limit of 1 request per second.
    const result = await t212("/equity/positions");
    const rawPositions = result.data;
    const positions = (Array.isArray(rawPositions) ? rawPositions : []).map(p => ({
      ticker: p.instrument && p.instrument.ticker || "",
      isin: p.instrument && p.instrument.isin || "",
      name: p.instrument && p.instrument.name || (p.instrument && p.instrument.ticker) || "Unknown instrument",
      currency: p.instrument && p.instrument.currency || "EUR",
      quantity: Number(p.quantity) || 0,
      currentPrice: Number(p.currentPrice) || 0,
      currentValue: Number(p.walletImpact && p.walletImpact.currentValue) || 0,
      totalCost: Number(p.walletImpact && p.walletImpact.totalCost) || 0,
      unrealizedProfitLoss: Number(p.walletImpact && p.walletImpact.unrealizedProfitLoss) || 0
    }));
    const totalValue = positions.reduce((sum, p) => sum + p.currentValue, 0);
    return send(res, 200, {
      configured: true,
      connected: true,
      environment: ENV === "demo" ? "demo" : "live",
      currency: positions[0]?.currency || "EUR",
      totalValue,
      cash: null,
      investments: null,
      positions,
      rateLimit: result.rateLimit,
      capturedAt: new Date().toISOString(),
      syncScope: "current_open_positions_only"
    });
  } catch (error) {
    return send(res, error.status || 502, {
      configured: true,
      connected: false,
      error: error.message || "Trading 212 sync failed",
      rateLimit: error.rateLimit || null
    });
  }
};
