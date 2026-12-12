import { timingSafeEqual } from "node:crypto";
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

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 16_384) return NextResponse.json({ error: "Payload too large" }, { status: 413 });

  try {
    const body = await request.json() as Record<string, unknown>;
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

    if (!id || !symbol || !side || !/^\\d{4}-\\d{2}-\\d{2}$/.test(datePart) || !Number.isFinite(date.getTime()) ||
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
