import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const tradingGhUrl = () => (process.env.TRADINGGH_URL || "https://trading-bot-personal-alphaggtrh-8001s-projects.vercel.app").replace(/\/$/, "");

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get("tradinggh_session")?.value;
    let response = await fetch(tradingGhUrl() + "/api/user-settings", {
      method: "GET",
      headers: token ? { Authorization: "Bearer " + token, Accept: "application/json" } : { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    // The icon is public identity. If a stale session cookie is present,
    // retry anonymously so the server-wide icon still loads for the visitor.
    if (response.status === 401 && token) {
      response = await fetch(tradingGhUrl() + "/api/user-settings", {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return NextResponse.json({ error: data.error || "App identity is unavailable." }, { status: response.status });
    return NextResponse.json({
      appLogos: data.appLogos || {},
      activeAppLogoId: data.activeAppLogoId || null,
      appLogo: data.appLogo || null,
      canCustomize: data.canCustomize === true,
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not reach the shared app identity service." }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  const token = request.cookies.get("tradinggh_session")?.value;
  if (!token) return NextResponse.json({ error: "Please sign in to TradingGH first." }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid app icon settings." }, { status: 400 });

  const appLogos = body.appLogos && typeof body.appLogos === "object" && !Array.isArray(body.appLogos) ? body.appLogos : {};
  const activeAppLogoId = typeof body.activeAppLogoId === "string" ? body.activeAppLogoId : "";
  if (Object.keys(appLogos).length > 40) return NextResponse.json({ error: "The app icon library can contain at most 40 icons." }, { status: 400 });
  for (const [id, logo] of Object.entries(appLogos)) {
    if (!id || id.length > 120 || typeof logo !== "string" || !logo.trim() || logo.length > 400000) {
      return NextResponse.json({ error: "Each icon must be a valid image under 300 KB." }, { status: 400 });
    }
  }
  if (activeAppLogoId && !appLogos[activeAppLogoId]) return NextResponse.json({ error: "Select an icon from the saved library." }, { status: 400 });

  try {
    const response = await fetch(tradingGhUrl() + "/api/user-settings", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ appLogos, activeAppLogoId }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status, headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not save the icon to the shared server." }, { status: 502 });
  }
}
