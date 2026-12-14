import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const tradingGhUrl = () => (process.env.TRADINGGH_URL || "https://trading-bot-personal-alphaggtrh-8001s-projects.vercel.app").replace(/\/$/, "");

export async function GET(request: NextRequest) {
  const token = request.cookies.get("tradinggh_session")?.value;
  if (!token) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  try {
    const headers = { Authorization: "Bearer " + token };
    const [profileResponse, settingsResponse] = await Promise.all([
      fetch(tradingGhUrl() + "/api/sync?profile=1", { headers, cache: "no-store", signal: AbortSignal.timeout(10000) }),
      fetch(tradingGhUrl() + "/api/user-settings", { headers, cache: "no-store", signal: AbortSignal.timeout(10000) }),
    ]);
    const profile = await profileResponse.json().catch(() => ({}));
    const settings = await settingsResponse.json().catch(() => ({}));
    if (!profileResponse.ok) return NextResponse.json({ error: profile.error || "TradingGH session expired." }, { status: 401 });
    return NextResponse.json({
      email: profile.email || "",
      username: profile.username || "",
      avatarUrl: profile.avatarUrl || null,
      profitLossColors: settingsResponse.ok && settings.canCustomize === true ? settings.profitLossColors || null : null,
      colorSettingsAvailable: settingsResponse.ok && settings.canCustomize === true,
      colorSettingsStatus: settingsResponse.status,
      visualTheme: settings.visualTheme === "retro" ? "retro" : "modern",
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "TradingGH account could not be reached." }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get("tradinggh_session")?.value;
  if (!token) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const username = typeof body.username === "string" ? body.username : undefined;
  const avatarUrl = body.avatarUrl === null || typeof body.avatarUrl === "string" ? body.avatarUrl : undefined;
  if (username === undefined && avatarUrl === undefined) return NextResponse.json({ error: "No profile changes supplied." }, { status: 400 });
  try {
    const response = await fetch(tradingGhUrl() + "/api/auth/update-profile", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ ...(username !== undefined ? { username } : {}), ...(avatarUrl !== undefined ? { avatarUrl } : {}) }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "TradingGH profile could not be updated." }, { status: 502 });
  }
}
