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

export async function PUT(request: NextRequest) {
  if (!hasValidSiteSession(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json() as Record<string, unknown>;
    const sourceKey = typeof body.sourceKey === "string" ? body.sourceKey : "";
    if (!sourceKey.startsWith("tradinggh-cfd:")) {
      return NextResponse.json({ error: "Invalid CFD source key" }, { status: 400 });
    }
    const sourceId = sourceKey.slice("tradinggh-cfd:".length).trim().slice(0, 180);
    const datePart = typeof body.date === "string" ? body.date.slice(0, 10) : "";
    const amount = Number(body.amount);
    if (!sourceId || !/^\\d{4}-\\d{2}-\\d{2}$/.test(datePart) || !Number.isFinite(amount)) {
      return NextResponse.json({ error: "Invalid CFD transaction" }, { status: 400 });
    }
    const row = {
      id: "tradinggh-cfd-" + sourceId,
      source: "tradinggh",
      sourceKey: "tradinggh-cfd:" + sourceId,
      type: "income",
      date: datePart,
      title: typeof body.title === "string" ? body.title.slice(0, 160) : "CFD trade",
      amount: Math.round(amount * 100) / 100,
      category: "CFD trade",
      note: typeof body.note === "string" ? body.note.slice(0, 1000) : "",
    };
    await prisma.legacyDatasetRecord.upsert({
      where: { dataset_sourceId: { dataset: "tradinggh_cfd_trade", sourceId } },
      create: { id: "tradinggh-cfd-trade:" + sourceId, dataset: "tradinggh_cfd_trade", sourceId, data: json(row) },
      update: { data: json(row), importedAt: new Date() },
    });
    return NextResponse.json({ ok: true, entry: row }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Cashflow CFD update failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "CFD trade could not be updated" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!hasValidSiteSession(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json() as Record<string, unknown>;
    const sourceKey = typeof body.sourceKey === "string" ? body.sourceKey : "";
    if (!sourceKey.startsWith("tradinggh-cfd:")) {
      return NextResponse.json({ error: "Invalid CFD source key" }, { status: 400 });
    }
    const sourceId = sourceKey.slice("tradinggh-cfd:".length).trim().slice(0, 180);
    if (!sourceId) return NextResponse.json({ error: "Missing CFD transaction ID" }, { status: 400 });
    await prisma.$transaction([
      prisma.legacyDatasetRecord.deleteMany({ where: { dataset: "tradinggh_cfd_trade", sourceId } }),
      prisma.legacyNotebookEntry.deleteMany({ where: { sourceKey: "tradinggh-cfd:" + sourceId } }),
    ]);
    return NextResponse.json({ ok: true, sourceId, deleted: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Cashflow CFD deletion failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "CFD trade could not be deleted" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 16_384) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  try {
    const body = await request.json() as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.trim().slice(0, 180) : "";
    if (!id) return NextResponse.json({ error: "Missing transaction ID" }, { status: 400 });
    const sourceId = id;
    if (body.action === "delete") {
      await prisma.$transaction([
        prisma.legacyDatasetRecord.deleteMany({ where: { dataset: "tradinggh_cfd_trade", sourceId } }),
        // Remove stale copies created by older cashflow snapshots as well.
        prisma.legacyNotebookEntry.deleteMany({ where: { sourceKey: "tradinggh-cfd:" + sourceId } }),
      ]);
      return NextResponse.json({ ok: true, id, deleted: true }, { headers: { "Cache-Control": "no-store" } });
    }
    const datePart = typeof body.date === "string" ? body.date.slice(0, 10) : "";
    const amount = Number(body.netPnl ?? body.pnl);
    const fees = Number(body.fees ?? 0);
    const symbol = typeof body.symbol === "string" ? body.symbol.trim().toUpperCase().slice(0, 32) : "";
    const title = typeof body.title === "string" ? body.title.slice(0, 160) : (symbol ? symbol + " CFD trade" : "CFD trade");
    const note = typeof body.note === "string" ? body.note.slice(0, 1000) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart) || !Number.isFinite(new Date(datePart + "T12:00:00Z").getTime()) ||
        !Number.isFinite(amount) || !Number.isFinite(fees)) {
      return NextResponse.json({ error: "Invalid CFD transaction payload" }, { status: 400 });
    }
    const row = {
      id: "tradinggh-cfd-" + sourceId,
      source: "tradinggh",
      sourceKey: "tradinggh-cfd:" + sourceId,
      type: "income",
      date: datePart,
      title,
      amount: Math.round(amount * 100) / 100,
      category: "CFD trade",
      note: note || (fees ? "Fees: " + fees + " EUR" : ""),
    };
    await prisma.legacyDatasetRecord.upsert({
      where: { dataset_sourceId: { dataset: "tradinggh_cfd_trade", sourceId } },
      create: { id: "tradinggh-cfd-trade:" + sourceId, dataset: "tradinggh_cfd_trade", sourceId, data: json(row) },
      update: { data: json(row), importedAt: new Date() },
    });
    return NextResponse.json({ ok: true, id: row.id, entry: row }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("TradingGH CFD trade ingest failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "CFD trade could not be saved" }, { status: 500 });
  }
}
