import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const WINDOW_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 5;
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

function getPrisma() {
  const global = globalThis as typeof globalThis & { __wealthDashboardPrisma?: PrismaClient };
  if (!global.__wealthDashboardPrisma) global.__wealthDashboardPrisma = new PrismaClient();
  return global.__wealthDashboardPrisma;
}

function response(body: Record<string, unknown>, status: number, retryAfter?: number) {
  const result = NextResponse.json(body, { status });
  result.headers.set("Cache-Control", "no-store, max-age=0");
  result.headers.set("Pragma", "no-cache");
  if (retryAfter !== undefined) result.headers.set("Retry-After", String(retryAfter));
  return result;
}

async function reserveLoginAttempt(ip: string) {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / WINDOW_SECONDS) * WINDOW_SECONDS;
  const retryAfter = Math.max(1, windowStart + WINDOW_SECONDS - now);
  const ipHash = createHash("sha256").update(ip).digest("hex");
  const key = `wealthdashboard:auth:login:${ipHash}:${windowStart}`;
  const prisma = getPrisma();

  // Share the same small key/value table already used by the app's API quota counter.
  await prisma.$executeRawUnsafe(
    'CREATE TABLE IF NOT EXISTS "AppPreference" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)'
  );
  const rows = await prisma.$queryRawUnsafe<Array<{ count: number }>>(
    'INSERT INTO "AppPreference" ("key", "value", "updatedAt") VALUES ($1, \'1\', NOW()) ' +
    'ON CONFLICT ("key") DO UPDATE SET "value" = (CAST("AppPreference"."value" AS INTEGER) + 1)::text, "updatedAt" = NOW() ' +
    'RETURNING CAST("value" AS INTEGER) AS count',
    key
  );
  const count = Number(rows?.[0]?.count);
  if (!Number.isFinite(count)) throw new Error("Login rate-limit counter returned an invalid result");

  // Keep the rate-limit table bounded without storing raw IP addresses.
  await prisma.$executeRawUnsafe(
    'DELETE FROM "AppPreference" WHERE "key" LIKE \'wealthdashboard:auth:login:%\' AND "updatedAt" < NOW() - INTERVAL \'1 day\''
  );

  return { allowed: count <= MAX_ATTEMPTS, retryAfter };
}

async function clearLoginAttempts(ip: string) {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / WINDOW_SECONDS) * WINDOW_SECONDS;
  const ipHash = createHash("sha256").update(ip).digest("hex");
  await getPrisma().$executeRawUnsafe(
    'DELETE FROM "AppPreference" WHERE "key" = $1',
    `wealthdashboard:auth:login:${ipHash}:${windowStart}`
  );
}

export async function POST(request: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  const secret = process.env.SITE_AUTH_SECRET;
  if (!password || !secret) {
    return response({ error: "Password protection is not configured. Add SITE_PASSWORD and SITE_AUTH_SECRET in Vercel." }, 503);
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 4096) return response({ error: "Request is too large." }, 413);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response({ error: "Invalid request." }, 400);
  }
  const submittedValue = body && typeof body === "object" && "password" in body
    ? (body as { password?: unknown }).password
    : undefined;
  if (typeof submittedValue !== "string" || submittedValue.length > 1024) {
    return response({ error: "Please enter a valid password." }, 400);
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip = (forwardedFor?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown").slice(0, 128);

  let limit: { allowed: boolean; retryAfter: number };
  try {
    limit = await reserveLoginAttempt(ip);
  } catch {
    // Fail closed: do not silently disable brute-force protection if shared storage is unavailable.
    return response({ error: "Login is temporarily unavailable. Please try again shortly." }, 503);
  }
  if (!limit.allowed) {
    return response(
      { error: "Too many login attempts. Please wait before trying again.", retryAfter: limit.retryAfter },
      429,
      limit.retryAfter
    );
  }

  const submitted = Buffer.from(submittedValue);
  const expected = Buffer.from(password);
  if (submitted.length !== expected.length || !timingSafeEqual(submitted, expected)) {
    return response({ error: "Incorrect password." }, 401);
  }

  try {
    await clearLoginAttempts(ip);
  } catch {
    // A successful authentication remains valid; the fixed window expires automatically.
  }

  const issued = Math.floor(Date.now() / 1000).toString();
  const signature = createHmac("sha256", secret).update(issued).digest("base64url");
  const result = response({ ok: true }, 200);
  result.cookies.set("wealth_access", issued + "." + signature, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE
  });
  return result;
}
