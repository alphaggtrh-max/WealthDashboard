// Shared, atomic daily EODHD API-call budget.
// Prefer Upstash Redis; fall back to the existing Neon/Postgres database.
const LIMIT = 20;
async function reserveWithRedis(base, token, key, cost) {
  const response = await fetch(base.replace(/\/$/, "") + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify([["INCRBY", key, cost], ["EXPIRE", key, 172800]])
  });
  if (!response.ok) throw new Error("Redis quota counter returned HTTP " + response.status);
  const result = await response.json();
  const count = Number(result?.[0]?.result);
  if (!Number.isFinite(count)) throw new Error("Redis quota counter returned an invalid response");
  return { count, allowed: count <= LIMIT, remaining: Math.max(0, LIMIT - count), limit: LIMIT };
}
async function reserveWithPostgres(key, cost) {
  const { PrismaClient } = require("@prisma/client");
  const prisma = globalThis.__wealthDashboardPrisma || new PrismaClient();
  globalThis.__wealthDashboardPrisma = prisma;
  await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "AppPreference" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const rows = await prisma.$queryRawUnsafe(
    'INSERT INTO "AppPreference" ("key", "value", "updatedAt") VALUES ($1, $2::text, NOW()) ' +
    'ON CONFLICT ("key") DO UPDATE SET "value" = (CASE WHEN "AppPreference"."value" ~ \'^[0-9]+$\' ' +
    'THEN CAST("AppPreference"."value" AS INTEGER) ELSE 0 END + $3)::text, "updatedAt" = NOW() RETURNING "value"',
    key, String(cost), cost
  );
  const count = Number(rows?.[0]?.value);
  if (!Number.isFinite(count)) throw new Error("Postgres quota counter returned an invalid response");
  return { count, allowed: count <= LIMIT, remaining: Math.max(0, LIMIT - count), limit: LIMIT };
}
module.exports = async function reserveEodhdCall(cost = 1) {
  cost = Math.max(1, Math.min(20, Math.ceil(Number(cost) || 1)));
  const day = new Date().toISOString().slice(0, 10);
  const key = "wealthdashboard:eodhd:requests:" + day;
  const base = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (base && token) {
    try { return { ...(await reserveWithRedis(base, token, key, cost)), storage: "Redis" }; }
    catch (error) {
      if (!process.env.DATABASE_URL) return { allowed: false, reason: error.message || "Redis quota counter unavailable" };
    }
  }
  if (!process.env.DATABASE_URL) return { allowed: false, reason: "Configure DATABASE_URL (Neon/Postgres) or Upstash Redis for shared daily quota tracking" };
  try { return { ...(await reserveWithPostgres(key, cost)), storage: "Postgres" }; }
  catch (error) { return { allowed: false, reason: "Shared database quota counter unavailable: " + (error.message || "database error") }; }
};
