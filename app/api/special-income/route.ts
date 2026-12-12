import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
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

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const rows = await prisma.legacyNotebookEntry.findMany({ orderBy: [{ entryDate: "asc" }, { id: "asc" }] });
    const entries = rows.map((row) => {
      const raw = asObject(row.rawData);
      const title = String(raw.title ?? row.title ?? "Special income");
      const category = String(raw.category ?? row.category ?? "Special Income");
      const type = String(raw.type ?? row.type ?? "").toLowerCase();
      const date = String(raw.date ?? row.entryDate?.toISOString().slice(0, 10) ?? "");
      const amount = Number(raw.amount ?? row.amount ?? 0);
      return {
        id: String(raw.id ?? row.sourceId ?? row.id),
        date: date.slice(0, 10),
        title,
        amount,
        category,
        note: String(raw.note ?? row.note ?? ""),
        type,
      };
    }).filter((entry) =>
      entry.type === "income" &&
      (/bonus/i.test(entry.title) || /special\s*income/i.test(entry.title + " " + entry.category)) &&
      /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
      Number.isFinite(entry.amount) && entry.amount > 0
    );
    return NextResponse.json({ ok: true, entries, count: entries.length }, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Special income export failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Special income could not be loaded" }, { status: 500 });
  }
}
