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
  if (!Number.isFinite(timestamp) || now - timestamp > 30 * 24 * 60 * 60 || timestamp > now + 60) return false;

  const expected = createHmac("sha256", secret).update(issued).digest();
  const supplied = Buffer.from(signature, "base64url");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function POST(request: NextRequest) {
  if (!hasValidSiteSession(request)) {
    return NextResponse.json({ error: "Please unlock WealthDashboard before opening TradingGH." }, { status: 401 });
  }

  const sharedSecret = process.env.WEALTHDASHBOARD_CFD_SYNC_TOKEN || "";
  if (sharedSecret.length < 32) {
    return NextResponse.json({ error: "TradingGH single sign-on is not configured on the server." }, { status: 503 });
  }

  const tradingGhUrl = (process.env.TRADINGGH_URL || "https://trading-bot-personal-ten.vercel.app").replace(/\/$/, "");
  try {
    const response = await fetch(tradingGhUrl + "/api/sync?action=wealthdashboard-sso", {
      method: "POST",
      headers: { Authorization: "Bearer " + sharedSecret },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.token !== "string") {
      console.error("TradingGH SSO token request failed:", response.status);
      return NextResponse.json({ error: data.error || "TradingGH could not create your shared session." }, { status: 502 });
    }

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("TradingGH SSO request failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "TradingGH could not be reached to authorize your session." }, { status: 502 });
  }
}
