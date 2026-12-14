import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hasValidSiteSession(request: NextRequest) {
  const secret = process.env.SITE_AUTH_SECRET;
  const token = request.cookies.get("wealth_access")?.value || "";
  if (!secret || !token) return false;
  const [issued, signature, ...rest] = token.split(".");
  if (!issued || !signature || rest.length) return false;
  const timestamp = Number(issued);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(timestamp) || now - timestamp > 7 * 24 * 60 * 60 || timestamp > now + 60) return false;
  const expected = createHmac("sha256", secret).update(issued).digest();
  const supplied = Buffer.from(signature, "base64url");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function GET(request: NextRequest) {
  if (!hasValidSiteSession(request)) {
    return NextResponse.json({ error: "Please unlock WealthDashboard first." }, { status: 401 });
  }

  const tradingGhUrl = (process.env.TRADINGGH_URL || "https://trading-bot-personal-alphaggtrh-8001s-projects.vercel.app").replace(/\/$/, "");
  try {
    const response = await fetch(tradingGhUrl + "/api/user-settings", {
      method: "GET",
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.error("TradingGH theme lookup failed:", response.status);
      return NextResponse.json({ error: "TradingGH appearance settings are unavailable." }, { status: 502 });
    }
    const settings = await response.json();
    const theme = settings.visualTheme === "retro" ? "retro" : "modern";
    return NextResponse.json({ theme, source: "tradinggh", syncedAt: new Date().toISOString() }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("TradingGH theme lookup failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Could not reach TradingGH appearance settings." }, { status: 502 });
  }
}
