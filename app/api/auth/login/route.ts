import { createHash, createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const WINDOW_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15 * 60;
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60;
const LOCK_PREFIX = "wealthdashboard:auth:lock:";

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

function getClientIp(request: NextRequest) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  return (forwardedFor?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown").slice(0, 128);
}

function getIpHash(ip: string) {
  return createHash("sha256").update(ip).digest("hex");
}

async function getLockout(ip: string) {
  const key = LOCK_PREFIX + getIpHash(ip);
  const rows = await getPrisma().$queryRawUnsafe<Array<{ value: string }>>(
    'SELECT "value" FROM "AppPreference" WHERE "key" = $1',
    key
  );
  const until = Number(rows?.[0]?.value || 0);
  const retryAfter = Math.max(0, until - Math.floor(Date.now() / 1000));
  if (retryAfter === 0 && until > 0) {
    await getPrisma().$executeRawUnsafe('DELETE FROM "AppPreference" WHERE "key" = $1', key);
  }
  return retryAfter;
}

async function reserveLoginAttempt(ip: string) {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / WINDOW_SECONDS) * WINDOW_SECONDS;
  const ipHash = getIpHash(ip);
  const key = `wealthdashboard:auth:login:${ipHash}:${windowStart}`;
  const lockKey = LOCK_PREFIX + ipHash;
  const prisma = getPrisma();

  await prisma.$executeRawUnsafe(
    'CREATE TABLE IF NOT EXISTS "AppPreference" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)'
  );

  const existingLock = await getLockout(ip);
  if (existingLock > 0) return { allowed: false, retryAfter: existingLock };

  const rows = await prisma.$queryRawUnsafe<Array<{ count: number }>>(
    'INSERT INTO "AppPreference" ("key", "value", "updatedAt") VALUES ($1, \'1\', NOW()) ' +
    'ON CONFLICT ("key") DO UPDATE SET "value" = (CAST("AppPreference"."value" AS INTEGER) + 1)::text, "updatedAt" = NOW() ' +
    'RETURNING CAST("value" AS INTEGER) AS count',
    key
  );
  const count = Number(rows?.[0]?.count);
  if (!Number.isFinite(count)) throw new Error("Login rate-limit counter returned an invalid result");

  if (count > MAX_ATTEMPTS) {
    const lockUntil = now + LOCKOUT_SECONDS;
    await prisma.$executeRawUnsafe(
      'INSERT INTO "AppPreference" ("key", "value", "updatedAt") VALUES ($1, $2, NOW()) ' +
      'ON CONFLICT ("key") DO UPDATE SET "value" = GREATEST(CAST("AppPreference"."value" AS BIGINT), CAST($2 AS BIGINT))::text, "updatedAt" = NOW()',
      lockKey,
      String(lockUntil)
    );
    return { allowed: false, retryAfter: LOCKOUT_SECONDS };
  }

  await prisma.$executeRawUnsafe(
    'DELETE FROM "AppPreference" WHERE "key" LIKE \'wealthdashboard:auth:login:%\' AND "updatedAt" < NOW() - INTERVAL \'1 day\''
  );
  return { allowed: true, retryAfter: 0 };
}

async function clearLoginAttempts(ip: string) {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = Math.floor(now / WINDOW_SECONDS) * WINDOW_SECONDS;
  const ipHash = getIpHash(ip);
  await getPrisma().$executeRawUnsafe(
    'DELETE FROM "AppPreference" WHERE "key" = $1 OR "key" = $2',
    `wealthdashboard:auth:login:${ipHash}:${windowStart}`,
    LOCK_PREFIX + ipHash
  );
}

export async function GET(request: NextRequest) {
  try {
    await getPrisma().$executeRawUnsafe(
      'CREATE TABLE IF NOT EXISTS "AppPreference" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)'
    );
    const retryAfter = await getLockout(getClientIp(request));
    return response({ locked: retryAfter > 0, retryAfter }, 200);
  } catch {
    return response({ locked: false, retryAfter: 0 }, 200);
  }
}

export async function POST(request: NextRequest) {
  const secret = process.env.SITE_AUTH_SECRET;
  if (!secret) return response({ error: "Authentication is not configured. Add SITE_AUTH_SECRET in Vercel." }, 503);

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

  const ip = getClientIp(request);
  let limit: { allowed: boolean; retryAfter: number };
  try {
    limit = await reserveLoginAttempt(ip);
  } catch {
    return response({ error: "Login is temporarily unavailable. Please try again shortly." }, 503);
  }
  if (!limit.allowed) {
    return response(
      { error: "Too many login attempts. Password entry is locked for 15 minutes.", retryAfter: limit.retryAfter },
      429,
      limit.retryAfter
    );
  }

  let storedPasswordHash = "";
  try {
    await getPrisma().$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "AppPreference" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)');
    const rows = await getPrisma().$queryRawUnsafe<Array<{value:string}>>('SELECT "value" FROM "AppPreference" WHERE "key" = $1', "wealthdashboard:auth:password_hash");
    storedPasswordHash = rows[0]?.value || "";
  } catch {
    return response({ error: "Password verification is temporarily unavailable." }, 503);
  }
  let passwordValid = false;
  if (storedPasswordHash) {
    try {
      const [salt, hex] = storedPasswordHash.split(":");
      const actual = scryptSync(submittedValue, salt, 64);
      const expected = Buffer.from(hex, "hex");
      passwordValid = expected.length === actual.length && timingSafeEqual(actual, expected);
    } catch { passwordValid = false; }
  } else {
    const configuredPassword = process.env.SITE_PASSWORD || "";
    const submitted = Buffer.from(submittedValue);
    const expected = Buffer.from(configuredPassword);
    passwordValid = !!configuredPassword && submitted.length === expected.length && timingSafeEqual(submitted, expected);
  }
  if (!passwordValid) return response({ error: "Incorrect password." }, 401);

  try {
    await clearLoginAttempts(ip);
  } catch {
    // The lockout still expires automatically after 15 minutes.
  }

  // TradingGH SSO is best-effort only. WealthDashboard must remain usable
  // even when the separate TradingGH service is unavailable.
  const tradingGhUrl = (process.env.TRADINGGH_URL || "https://trading-bot-personal-alphaggtrh-8001s-projects.vercel.app").replace(/\/$/, "");
  const bridgeSecret = process.env.WEALTHDASHBOARD_CFD_SYNC_TOKEN || "";
  let tradingGhSession = "";
  if (bridgeSecret.length >= 32) {
    try {
      const ssoResponse = await fetch(tradingGhUrl + "/api/sync?action=wealthdashboard-sso", {
        method: "POST",
        headers: { Authorization: "Bearer " + bridgeSecret, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      const ssoData = await ssoResponse.json().catch(() => ({}));
      if (ssoResponse.ok && typeof ssoData.token === "string") tradingGhSession = ssoData.token;
      else console.warn("TradingGH SSO unavailable; continuing with WealthDashboard-only session:", ssoResponse.status);
    } catch (error) {
      console.warn("TradingGH SSO unavailable; continuing with WealthDashboard-only session.");
    }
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
  if (tradingGhSession) result.cookies.set("tradinggh_session", tradingGhSession, {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: COOKIE_MAX_AGE
  });
  return result;
}
