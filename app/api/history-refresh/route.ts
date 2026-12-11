import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const { refreshQueued } = require("../../../lib/historical-data");

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization") || "";
  if (!secret || authorization !== "Bearer " + secret) {
    return NextResponse.json({ error: "Unauthorized cron request." }, { status: 401 });
  }
  if (!(process.env.EODHD_API_TOKEN || process.env.EODHistoricalData)) {
    return NextResponse.json({ error: "EODHD_API_TOKEN is not configured." }, { status: 503 });
  }
  try {
    const result = await refreshQueued(18);
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Historical price refresh failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Historical price refresh failed." }, { status: 500 });
  }
}
