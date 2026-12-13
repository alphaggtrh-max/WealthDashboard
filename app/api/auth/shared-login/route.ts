import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
const MAX_AGE = 30 * 24 * 60 * 60;

export async function POST(request: NextRequest) {
  const secret = process.env.SITE_AUTH_SECRET;
  if (!secret) return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password || email.length > 254 || password.length > 1024) return NextResponse.json({ error: "Enter your TradingGH email and password." }, { status: 400 });
  const allowedEmail = (process.env.WEALTHDASHBOARD_ACCOUNT_EMAIL || "alphaggtrh@gmail.com").trim().toLowerCase();
  if (email !== allowedEmail) return NextResponse.json({ error: "This WealthDashboard is linked to a different TradingGH account." }, { status: 403 });

  const base = (process.env.TRADINGGH_URL || "https://trading-bot-personal-ten.vercel.app").replace(/\/$/, "");
  let upstream: Response;
  try {
    upstream = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, deviceId: "wealthdashboard" }),
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    return NextResponse.json({ error: "TradingGH could not be reached. Please try again." }, { status: 502 });
  }
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok || typeof data.token !== "string") {
    return NextResponse.json({ error: upstream.status === 401 ? "Incorrect email or password." : data.error || "TradingGH sign-in failed." }, { status: upstream.status === 401 ? 401 : upstream.status === 429 ? 429 : 502 });
  }

  const issued = Math.floor(Date.now() / 1000).toString();
  const signature = createHmac("sha256", secret).update(issued).digest("base64url");
  const result = NextResponse.json({ ok: true, email: data.email, username: data.username, avatarUrl: data.avatarUrl || null }, { headers: { "Cache-Control": "no-store" } });
  const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
  result.cookies.set("wealth_access", issued + "." + signature, { ...options, maxAge: MAX_AGE });
  result.cookies.set("tradinggh_session", data.token, { ...options, maxAge: MAX_AGE });
  return result;
}
