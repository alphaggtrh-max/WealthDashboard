// Shared, atomic daily EODHD request budget.
// Prefer Upstash Redis when configured; use the existing Neon/Postgres database otherwise.
const LIMIT = 20;
async function reserveWithRedis(base, token, key) {
  const response = await fetch(base.replace(/\/$/, "") + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify([["INCR", key], ["EXPIRE", key, 172800]])
  });
  if (!response.ok) throw new Error("Redis quota counter returned HTTP " + response.status);
  const result = await response.json();
  const count = Number(result?.[0]?.result);
  if (!Number.isFinite(count)) throw new Error("Redis quota counter returned an invalid response");
  return { count, allowed: count <= LIMIT, remaining: Math.max(0, LIMIT - count), limit: LIMIT };
}
async function reserveWithPostgres(key) {
  const { PrismaClient } = require("@prisma/client");
  const prisma = globalThis.__wealthDashboardPrisma || new PrismaClient();
  globalThis.__wealthDashboardPrisma = prisma;
  const rows = await prisma.$queryRawUnsafe(
    'INSERT INTO "AppPreference" ("key", "value", "updatedAt") VALUES ($1, \'1\', NOW()) ' +
    'ON CONFLICT ("key") DO UPDATE SET "value" = (CASE WHEN "AppPreference"."value" ~ \'^[0-9]+$\' ' +
    'THEN CAST("AppPreference"."value" AS INTEGER) ELSE 0 END + 1)::text, "updatedAt" = NOW() RETURNING "value"',
    key
  );
  const count = Number(rows?.[0]?.value);
  if (!Number.isFinite(count)) throw new Error("Postgres quota counter returned an invalid response");
  return { count, allowed: count <= LIMIT, remaining: Math.max(0, LIMIT - count), limit: LIMIT };
}
module.exports = async function reserveEodhdCall() {
  const day = new Date().toISOString().slice(0, 10);
  const key = "wealthdashboard:eodhd:requests:" + day;
  const base = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (base && token) {
    try { return { ...(await reserveWithRedis(base, token, key)), storage: "Redis" }; }
    catch (error) {
      // Continue to Postgres if Redis is configured but temporarily unavailable.
      if (!process.env.DATABASE_URL) return { allowed: false, reason: error.message || "Redis quota counter unavailable" };
    }
  }
  if (!process.env.DATABASE_URL) {
    return { allowed: false, reason: "Configure DATABASE_URL (Neon/Postgres) or Upstash Redis for shared daily quota tracking" };
  }
  try { return { ...(await reserveWithPostgres(key)), storage: "Postgres" }; }
  catch (error) {
    return { allowed: false, reason: "Shared database quota counter unavailable: " + (error.message || "database error") };
  }
};
