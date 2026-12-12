import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: NextRequest) {
  const expected = process.env.WEALTHDASHBOARD_CFD_SYNC_TOKEN;
  const header = request.headers.get("authorization");
  if (!expected || expected.length < 32 || !header?.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7));
  const secret = Buffer.from(expected);
  return supplied.length === secret.length && timingSafeEqual(supplied, secret);
}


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
  let supplied: Buffer;
  try { supplied = Buffer.from(signature, "base64url"); } catch { return false; }
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

export async function POST(request: NextRequest) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 16_384) return NextResponse.json({ error: "Payload too large" }, { status: 413 });

  try {
    const body = await request.json() as Record<string, unknown>;

    // Reuse this existing API function for SSO to avoid adding another Vercel function.
    if (body.action === "tradinggh-sso") {
      if (!hasValidSiteSession(request)) {
        return NextResponse.json({ error: "Unlock WealthDashboard before opening the TradingGH workspace." }, { status: 401 });
      }
      const sharedSecret = process.env.WEALTHDASHBOARD_CFD_SYNC_TOKEN;
      if (!sharedSecret || sharedSecret.length < 32) {
        return NextResponse.json({ error: "TradingGH single sign-on is not configured." }, { status: 503 });
      }
      const tradingGhUrl = (process.env.TRADINGGH_URL || "https://trading-bot-personal-ten.vercel.app").replace(/\\/$/, "");
      const upstream = await fetch(tradingGhUrl + "/api/sync?action=wealthdashboard-sso", {
        method: "POST",
        headers: { Authorization: "Bearer " + sharedSecret, "Content-Type": "application/json" },
        body: "{}",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        return NextResponse.json({ error: data.error || "TradingGH single sign-on failed." }, { status: upstream.status });
      }
      if (data.email !== "alphaggtrh@gmail.com" || typeof data.token !== "string") {
        return NextResponse.json({ error: "TradingGH returned an unexpected account session." }, { status: 502 });
      }
      return NextResponse.json({ email: data.email, token: data.token }, {
        headers: { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" },
      });
    }

    if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const id = typeof body.id === "string" ? body.id.trim().slice(0, 180) : "";
    const symbol = typeof body.symbol === "string" ? body.symbol.trim().toUpperCase().slice(0, 32) : "";
    const dateValue = typeof body.date === "string" ? body.date : "";
    const amount = Number(body.netPnl);
    const grossPnl = Number(body.grossPnl);
    const fees = Number(body.fees);
    const entry = Number(body.entry);
    const exit = Number(body.exit);
    const quantity = Number(body.quantity);
    const side = body.side === "SELL" ? "SELL" : body.side === "BUY" ? "BUY" : "";
    const datePart = dateValue.slice(0, 10);
    const date = new Date(datePart + "T12:00:00Z");

    if (!id || !symbol || !side || !/^\d{4}-\d{2}-\d{2}$/.test(datePart) || !Number.isFinite(date.getTime()) ||
        !Number.isFinite(amount) || !Number.isFinite(grossPnl) ||
        !Number.isFinite(fees) || !Number.isFinite(entry) ||
        !Number.isFinite(exit) || !Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json({ error: "Invalid CFD trade payload" }, { status: 400 });
    }

    const sourceId = id;
    const recordId = "tradinggh-cfd-trade:" + sourceId;
    const entryDate = datePart;
    const row = {
      id: "tradinggh-cfd-" + sourceId,
      source: "tradinggh",
      sourceKey: "tradinggh-cfd:" + sourceId,
      type: "income",
      date: entryDate,
      title: symbol + " CFD trade",
      amount: Math.round(amount * 100) / 100,
      category: "CFD trade",
      note: side + " · " + quantity + " units · Entry " + entry + " · Exit " + exit +
        " · Gross P&L " + grossPnl + " EUR · Fees " + fees + " EUR",
    };

    await prisma.legacyDatasetRecord.upsert({
      where: { dataset_sourceId: { dataset: "tradinggh_cfd_trade", sourceId } },
      create: { id: recordId, dataset: "tradinggh_cfd_trade", sourceId, data: json(row) },
      update: { data: json(row), importedAt: new Date() },
    });

    return NextResponse.json({ ok: true, id: row.id, entry: row }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("TradingGH CFD trade ingest failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "CFD trade could not be saved" }, { status: 500 });
  }
}
