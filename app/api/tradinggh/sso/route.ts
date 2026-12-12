import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE_NAME = "wealth_access";
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60;
const TRADINGGH_URL = (process.env.TRADINGGH_URL || "https://trading-bot-personal-ten.vercel.app").replace(/\/$/, "");

function hasValidSiteSession(request: NextRequest) {
  const secret = process.env.SITE_AUTH_SECRET;
  const token = request.cookies.get(COOKIE_NAME)?.value || "";
  if (!secret || !token) return false;

  const [issued, signature, ...rest] = token.split(".");
  if (!issued || !signature || rest.length) return false;
  const timestamp = Number(issued);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(timestamp) || now - timestamp > COOKIE_MAX_AGE || timestamp > now + 60) return false;

  const expected = createHmac("sha256", secret).update(issued).digest();
  let supplied: Buffer;
  try { supplied = Buffer.from(signature, "base64url"); } catch { return false; }
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function POST(request: NextRequest) {
  if (!hasValidSiteSession(request)) {
    return NextResponse.json({ error: "Unlock WealthDashboard before opening the TradingGH workspace." }, {
      status: 401,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  const sharedSecret = process.env.WEALTHDASHBOARD_CFD_SYNC_TOKEN;
  if (!sharedSecret || sharedSecret.length < 32) {
    return NextResponse.json({ error: "TradingGH single sign-on is not configured." }, { status: 503 });
  }

  try {
    const upstream = await fetch(TRADINGGH_URL + "/api/sync?action=wealthdashboard-sso", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + sharedSecret,
        "Content-Type": "application/json",
      },
      body: "{}",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return NextResponse.json({ error: data.error || "TradingGH single sign-on failed." }, {
        status: upstream.status,
        headers: { "Cache-Control": "no-store, max-age=0" },
      });
    }
    if (data.email !== "alphaggtrh@gmail.com" || typeof data.token !== "string") {
      return NextResponse.json({ error: "TradingGH returned an unexpected account session." }, { status: 502 });
    }

    return NextResponse.json({ email: data.email, token: data.token }, {
      headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" },
    });
  } catch (error) {
    console.error("TradingGH SSO bridge failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Could not connect to TradingGH. Please reload the workspace." }, { status: 502 });
  }
}
