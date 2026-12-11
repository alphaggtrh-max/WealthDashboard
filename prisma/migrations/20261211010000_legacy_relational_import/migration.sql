CREATE TABLE "LegacyPortfolioAsset" (
  "id" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "name" TEXT NOT NULL,
  "ticker" TEXT, "isin" TEXT, "units" DOUBLE PRECISION, "lastPrice" DOUBLE PRECISION,
  "currency" TEXT, "totalCost" DOUBLE PRECISION, "unrealizedProfitLoss" DOUBLE PRECISION,
  "rawData" JSONB NOT NULL, "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyPortfolioAsset_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LegacyPortfolioAsset_sourceId_key" ON "LegacyPortfolioAsset"("sourceId");
CREATE INDEX "LegacyPortfolioAsset_ticker_idx" ON "LegacyPortfolioAsset"("ticker");
CREATE INDEX "LegacyPortfolioAsset_isin_idx" ON "LegacyPortfolioAsset"("isin");

CREATE TABLE "LegacyPortfolioSnapshot" (
  "id" TEXT NOT NULL, "snapshotAt" TIMESTAMP(3) NOT NULL, "values" JSONB NOT NULL,
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyPortfolioSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LegacyPortfolioSnapshot_snapshotAt_idx" ON "LegacyPortfolioSnapshot"("snapshotAt");

CREATE TABLE "LegacySavingsPlan" (
  "id" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "name" TEXT NOT NULL,
  "monthly" DOUBLE PRECISION, "rawData" JSONB NOT NULL,
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacySavingsPlan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LegacySavingsPlan_sourceId_key" ON "LegacySavingsPlan"("sourceId");

CREATE TABLE "LegacyBudgetSetting" (
  "id" TEXT NOT NULL DEFAULT 'default', "monthlyIncome" DOUBLE PRECISION,
  "monthlySavings" DOUBLE PRECISION, "monthlyLeisure" DOUBLE PRECISION,
  "monthlyOther" DOUBLE PRECISION, "rawData" JSONB NOT NULL,
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyBudgetSetting_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LegacyBudgetExpense" (
  "id" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "name" TEXT NOT NULL,
  "category" TEXT, "amount" DOUBLE PRECISION, "rawData" JSONB NOT NULL,
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyBudgetExpense_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LegacyBudgetExpense_sourceId_key" ON "LegacyBudgetExpense"("sourceId");
CREATE INDEX "LegacyBudgetExpense_category_idx" ON "LegacyBudgetExpense"("category");

CREATE TABLE "LegacyBudgetIncome" (
  "id" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "month" TEXT, "name" TEXT,
  "amount" DOUBLE PRECISION, "spent" DOUBLE PRECISION, "rawData" JSONB NOT NULL,
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyBudgetIncome_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LegacyBudgetIncome_sourceId_key" ON "LegacyBudgetIncome"("sourceId");
CREATE INDEX "LegacyBudgetIncome_month_idx" ON "LegacyBudgetIncome"("month");

CREATE TABLE "LegacyNotebookEntry" (
  "id" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "source" TEXT, "sourceKey" TEXT,
  "type" TEXT, "entryDate" TIMESTAMP(3), "title" TEXT, "amount" DOUBLE PRECISION,
  "category" TEXT, "note" TEXT, "rawData" JSONB NOT NULL,
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyNotebookEntry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LegacyNotebookEntry_sourceId_key" ON "LegacyNotebookEntry"("sourceId");
CREATE INDEX "LegacyNotebookEntry_entryDate_idx" ON "LegacyNotebookEntry"("entryDate");
CREATE INDEX "LegacyNotebookEntry_category_idx" ON "LegacyNotebookEntry"("category");

CREATE TABLE "LegacyTrading212Snapshot" (
  "id" TEXT NOT NULL DEFAULT 'latest', "capturedAt" TIMESTAMP(3),
  "environment" TEXT, "currency" TEXT, "totalValue" DOUBLE PRECISION,
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyTrading212Snapshot_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "LegacyTrading212Position" (
  "id" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "snapshotId" TEXT NOT NULL DEFAULT 'latest',
  "ticker" TEXT, "isin" TEXT, "name" TEXT, "currency" TEXT, "quantity" DOUBLE PRECISION,
  "currentPrice" DOUBLE PRECISION, "currentValue" DOUBLE PRECISION, "totalCost" DOUBLE PRECISION,
  "unrealizedProfitLoss" DOUBLE PRECISION, "rawData" JSONB NOT NULL,
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyTrading212Position_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LegacyTrading212Position_snapshotId_fkey" FOREIGN KEY ("snapshotId")
    REFERENCES "LegacyTrading212Snapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "LegacyTrading212Position_sourceId_key" ON "LegacyTrading212Position"("sourceId");
CREATE INDEX "LegacyTrading212Position_ticker_idx" ON "LegacyTrading212Position"("ticker");
CREATE INDEX "LegacyTrading212Position_isin_idx" ON "LegacyTrading212Position"("isin");

CREATE TABLE "LegacyPortfolioHistory" (
  "id" TEXT NOT NULL, "sourceId" TEXT NOT NULL, "snapshotAt" TIMESTAMP(3) NOT NULL,
  "value" DOUBLE PRECISION NOT NULL, "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyPortfolioHistory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LegacyPortfolioHistory_sourceId_key" ON "LegacyPortfolioHistory"("sourceId");
CREATE INDEX "LegacyPortfolioHistory_snapshotAt_idx" ON "LegacyPortfolioHistory"("snapshotAt");

CREATE TABLE "LegacyPortfolioValue" (
  "id" TEXT NOT NULL DEFAULT 'latest', "value" DOUBLE PRECISION,
  "capturedAt" TIMESTAMP(3), "currency" TEXT, "rawData" JSONB NOT NULL,
  "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyPortfolioValue_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LegacyDatasetRecord" (
  "id" TEXT NOT NULL, "dataset" TEXT NOT NULL, "sourceId" TEXT NOT NULL,
  "data" JSONB NOT NULL, "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegacyDatasetRecord_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LegacyDatasetRecord_dataset_sourceId_key" ON "LegacyDatasetRecord"("dataset", "sourceId");
CREATE INDEX "LegacyDatasetRecord_dataset_idx" ON "LegacyDatasetRecord"("dataset");
