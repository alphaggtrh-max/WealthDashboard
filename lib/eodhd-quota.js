// Shared, atomic daily EODHD API-call budget.
// Prefer Upstash Redis; fall back to the existing Neon/Postgres database.
const LIMIT = 20;
async function reserveWithRedis(base, token, key, cost) {
  const script = "local n=tonumber(redis.call('GET',KEYS[1]) or '0'); local c=tonumber(ARGV[1]); local lim=tonumber(ARGV[2]); if n+c>lim then redis.call('EXPIRE',KEYS[1],172800); return {n,0}; end; n=redis.call('INCRBY',KEYS[1],c); redis.call('EXPIRE',KEYS[1],172800); return {n,1}";
  const response = await fetch(base.replace(/\/$/, "") + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify([["EVAL", script, "1", key, String(cost), String(LIMIT)]])
  });
  if (!response.ok) throw new Error("Redis quota counter returned HTTP " + response.status);
  const result = await response.json();
  const payload = result?.[0]?.result;
  const count = Number(payload?.[0]);
  const allowed = Number(payload?.[1]) === 1;
  if (!Number.isFinite(count)) throw new Error("Redis quota counter returned an invalid response");
  return { count, allowed, remaining: Math.max(0, LIMIT - count), limit: LIMIT };
}
async function reserveWithPostgres(key, cost) {
  const { PrismaClient } = require("@prisma/client");
  const prisma = globalThis.__wealthDashboardPrisma || new PrismaClient();
  globalThis.__wealthDashboardPrisma = prisma;
  await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "AppPreference" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const rows = await prisma.$queryRawUnsafe(
    'INSERT INTO "AppPreference" ("key", "value", "updatedAt") VALUES ($1, $2::text, NOW()) ' +
    'ON CONFLICT ("key") DO UPDATE SET "value" = (CAST("AppPreference"."value" AS INTEGER) + $3)::text, "updatedAt" = NOW() ' +
    'WHERE CAST("AppPreference"."value" AS INTEGER) + $3 <= $4 RETURNING "value"',
    key, String(cost), cost, LIMIT
  );
  if (rows?.length) {
    const count = Number(rows[0].value);
    if (!Number.isFinite(count)) throw new Error("Postgres quota counter returned an invalid response");
    return { count, allowed: true, remaining: Math.max(0, LIMIT - count), limit: LIMIT };
  }
  const current = await prisma.$queryRawUnsafe('SELECT "value" FROM "AppPreference" WHERE "key" = $1', key);
  const count = Number(current?.[0]?.value) || 0;
  return { count, allowed: false, remaining: Math.max(0, LIMIT - count), limit: LIMIT, reason: "Daily EODHD request limit reached" };
}
module.exports = async function reserveEodhdCall(cost = 1) {
  cost = Math.max(1, Math.min(LIMIT, Math.ceil(Number(cost) || 1)));
  const day = new Date().toISOString().slice(0, 10);
  const key = "wealthdashboard:eodhd:requests:" + day;
  const base = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (base && token) {
    try {
      const result = await reserveWithRedis(base, token, key, cost);
      return { ...result, storage: "Redis", ...(result.allowed ? {} : { reason: "Daily EODHD request limit reached" }) }; }
    catch (error) {
      if (!process.env.DATABASE_URL) return { allowed: false, reason: error.message || "Redis quota counter unavailable" };
    }
  }
  if (!process.env.DATABASE_URL) return { allowed: false, reason: "Configure DATABASE_URL (Neon/Postgres) or Upstash Redis for shared daily quota tracking" };
  try {
    const result = await reserveWithPostgres(key, cost);
    return { ...result, storage: "Postgres" }; }
  catch (error) { return { allowed: false, reason: "Shared database quota counter unavailable: " + (error.message || "database error") }; }
};
