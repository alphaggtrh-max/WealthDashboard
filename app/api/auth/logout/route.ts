import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const tradingGhToken = request.cookies.get("tradinggh_session")?.value;
  if (tradingGhToken) {
    const tradingGhUrl = (process.env.TRADINGGH_URL || "https://trading-bot-personal-alphaggtrh-8001s-projects.vercel.app").replace(/\/$/, "");
    try {
      await fetch(tradingGhUrl + "/api/auth/update-profile?action=logout", {
        method: "POST",
        headers: { Authorization: "Bearer " + tradingGhToken },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // Local logout must still complete if TradingGH is temporarily offline.
    }
  }

  const response = NextResponse.json({ ok: true });
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
  response.cookies.set("wealth_access", "", options);
  response.cookies.set("tradinggh_session", "", options);
  return response;
}
