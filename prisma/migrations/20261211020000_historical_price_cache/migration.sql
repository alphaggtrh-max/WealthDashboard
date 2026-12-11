CREATE TABLE "HistoricalPriceBar" (
  "id" TEXT NOT NULL,
  "symbol" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "open" DOUBLE PRECISION,
  "high" DOUBLE PRECISION,
  "low" DOUBLE PRECISION,
  "close" DOUBLE PRECISION NOT NULL,
  "adjustedClose" DOUBLE PRECISION,
  "volume" DOUBLE PRECISION,
  "source" TEXT NOT NULL DEFAULT 'EODHD',
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HistoricalPriceBar_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HistoricalPriceBar_symbol_date_key" ON "HistoricalPriceBar"("symbol", "date");
CREATE INDEX "HistoricalPriceBar_date_idx" ON "HistoricalPriceBar"("date");

CREATE TABLE "HistoricalPriceSync" (
  "symbol" TEXT NOT NULL,
  "providerSymbol" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "targetFrom" DATE,
  "lastSyncedAt" TIMESTAMP(3),
  "lastAttemptAt" TIMESTAMP(3),
  "lastError" TEXT,
  "barsCount" INTEGER NOT NULL DEFAULT 0,
  "source" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HistoricalPriceSync_pkey" PRIMARY KEY ("symbol")
);
CREATE INDEX "HistoricalPriceSync_status_lastAttemptAt_idx" ON "HistoricalPriceSync"("status", "lastAttemptAt");
CREATE INDEX "HistoricalPriceSync_lastSyncedAt_idx" ON "HistoricalPriceSync"("lastSyncedAt");
