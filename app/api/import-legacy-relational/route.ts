import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PREFIX = "legacy_normalized_v1:";

type Row = Record<string, unknown>;

function asObject(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
}
function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function stringValue(value: unknown): string | null {
  return value === null || value === undefined || value === "" ? null : String(value);
}
function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function dateValue(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}
function jsonValue(value: unknown): Prisma.InputJsonValue {
  return (value === undefined ? {} : value) as Prisma.InputJsonValue;
}
function stableId(prefix: string, value: unknown, index: number): string {
  const id = stringValue(asObject(value).id) ?? stringValue(asObject(value).sourceKey) ?? String(index);
  return prefix + ":" + id;
}
function sourceId(value: unknown, index: number): string {
  return stringValue(asObject(value).id) ?? stringValue(asObject(value).sourceKey) ?? String(index);
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
  }

  try {
    const preferences = await prisma.appPreference.findMany({
      where: { key: { startsWith: PREFIX } },
    });
    const datasets: Record<string, unknown> = {};
    for (const preference of preferences) {
      try {
        const parsed = asObject(JSON.parse(preference.value));
        datasets[preference.key.slice(PREFIX.length)] = parsed.data;
      } catch {
        datasets[preference.key.slice(PREFIX.length)] = null;
      }
    }
    if (!Object.keys(datasets).length) {
      return NextResponse.json({ error: "Keine normalisierten Legacy-Daten gefunden. Bitte zuerst die Daten normalisieren." }, { status: 404 });
    }

    const existing = await Promise.all([
      prisma.legacyPortfolioAsset.count(),
      prisma.legacyNotebookEntry.count(),
      prisma.legacyBudgetExpense.count(),
      prisma.legacyBudgetIncome.count(),
      prisma.legacyTrading212Position.count(),
      prisma.legacyPortfolioHistory.count(),
    ]);
    if (existing.some((count) => count > 0)) {
      return NextResponse.json({
        error: "Die relationalen Cloud-Daten sind bereits initialisiert. Der ursprüngliche Import wurde aus Sicherheitsgründen nicht erneut ausgeführt, damit spätere Änderungen in der App nicht überschrieben werden.",
        alreadyInitialized: true,
      }, { status: 409 });
    }

    const assets = asArray(datasets.portfolio_assets).map((value, index) => {
      const row = asObject(value);
      return {
        id: stableId("asset", value, index), sourceId: sourceId(value, index),
        name: stringValue(row.name) ?? "Unbenannter Vermögenswert",
        ticker: stringValue(row.ticker), isin: stringValue(row.isin),
        units: numberValue(row.units), lastPrice: numberValue(row.lastPrice),
        currency: stringValue(row.currency), totalCost: numberValue(row.totalCost),
        unrealizedProfitLoss: numberValue(row.unrealizedProfitLoss), rawData: jsonValue(value),
      };
    });

    const snapshots = asArray(datasets.portfolio_snapshots).flatMap((value, index) => {
      const row = asObject(value);
      const snapshotAt = dateValue(row.date);
      if (!snapshotAt) return [];
      return [{ id: stableId("snapshot", { id: row.date }, index), snapshotAt, values: jsonValue(row.values ?? {}) }];
    });

    const plans = asArray(datasets.savings_plans).map((value, index) => {
      const row = asObject(value);
      return {
        id: stableId("plan", value, index), sourceId: sourceId(value, index),
        name: stringValue(row.name) ?? "Sparplan", monthly: numberValue(row.monthly),
        rawData: jsonValue(value),
      };
    });

    const expenses = asArray(datasets.budget_expenses).map((value, index) => {
      const row = asObject(value);
      return {
        id: stableId("expense", value, index), sourceId: sourceId(value, index),
        name: stringValue(row.name) ?? "Ausgabe", category: stringValue(row.category),
        amount: numberValue(row.amount), rawData: jsonValue(value),
      };
    });
    const incomes = asArray(datasets.budget_income).map((value, index) => {
      const row = asObject(value);
      return {
        id: stableId("income", value, index), sourceId: sourceId(value, index),
        month: stringValue(row.month), name: stringValue(row.name),
        amount: numberValue(row.amount), spent: numberValue(row.spent), rawData: jsonValue(value),
      };
    });
    const notebook = asArray(datasets.notebook_entries).map((value, index) => {
      const row = asObject(value);
      return {
        id: stableId("notebook", value, index), sourceId: sourceId(value, index),
        source: stringValue(row.source), sourceKey: stringValue(row.sourceKey),
        type: stringValue(row.type), entryDate: dateValue(row.date),
        title: stringValue(row.title), amount: numberValue(row.amount),
        category: stringValue(row.category), note: stringValue(row.note), rawData: jsonValue(value),
      };
    });

    const tradingSnapshot = asObject(datasets.trading212_snapshot);
    const tradingPositions = asArray(tradingSnapshot.positions).map((value, index) => {
      const row = asObject(value);
      return {
        id: stableId("t212", value, index), sourceId: sourceId(value, index), snapshotId: "latest",
        ticker: stringValue(row.ticker), isin: stringValue(row.isin), name: stringValue(row.name),
        currency: stringValue(row.currency), quantity: numberValue(row.quantity),
        currentPrice: numberValue(row.currentPrice), currentValue: numberValue(row.currentValue),
        totalCost: numberValue(row.totalCost), unrealizedProfitLoss: numberValue(row.unrealizedProfitLoss),
        rawData: jsonValue(value),
      };
    });

    const history = asArray(datasets.portfolio_history).flatMap((value, index) => {
      const row = asObject(value);
      const snapshotAt = dateValue(row.date);
      const amount = numberValue(row.value);
      if (!snapshotAt || amount === null) return [];
      return [{ id: stableId("history", value, index), sourceId: sourceId(value, index), snapshotAt, value: amount }];
    });

    const budget = asObject(datasets.budget_settings);
    const t212CapturedAt = dateValue(tradingSnapshot.capturedAt);
    const portfolioValue = asObject(datasets.portfolio_value);
    const portfolioCapturedAt = dateValue(portfolioValue.capturedAt);

    const extraNames = [
      "portfolio_deposits", "portfolio_transfers", "portfolio_cash_adjustments",
      "portfolio_cash_basis_adjustments", "budget_assets", "csv_import_history", "cashflow_settings",
    ];
    const extraRows = extraNames.flatMap((dataset) => {
      const raw = datasets[dataset];
      const values = Array.isArray(raw) ? raw : raw === null || raw === undefined ? [] : [raw];
      return values.map((value, index) => ({
        id: dataset + ":" + sourceId(value, index), dataset,
        sourceId: sourceId(value, index), data: jsonValue(value),
      }));
    });

    const operations: Prisma.PrismaPromise<unknown>[] = [
      prisma.legacyTrading212Position.deleteMany(),
      prisma.legacyPortfolioAsset.deleteMany(),
      prisma.legacyPortfolioSnapshot.deleteMany(),
      prisma.legacySavingsPlan.deleteMany(),
      prisma.legacyBudgetExpense.deleteMany(),
      prisma.legacyBudgetIncome.deleteMany(),
      prisma.legacyNotebookEntry.deleteMany(),
      prisma.legacyPortfolioHistory.deleteMany(),
      prisma.legacyDatasetRecord.deleteMany(),
      prisma.legacyBudgetSetting.upsert({
        where: { id: "default" },
        create: {
          id: "default", monthlyIncome: numberValue(budget.income),
          monthlySavings: numberValue(budget.savings), monthlyLeisure: numberValue(budget.leisure),
          monthlyOther: numberValue(budget.other), rawData: jsonValue(budget),
        },
        update: {
          monthlyIncome: numberValue(budget.income), monthlySavings: numberValue(budget.savings),
          monthlyLeisure: numberValue(budget.leisure), monthlyOther: numberValue(budget.other),
          rawData: jsonValue(budget), importedAt: new Date(),
        },
      }),
      prisma.legacyTrading212Snapshot.upsert({
        where: { id: "latest" },
        create: {
          id: "latest", capturedAt: t212CapturedAt,
          environment: stringValue(tradingSnapshot.environment), currency: stringValue(tradingSnapshot.currency),
          totalValue: numberValue(tradingSnapshot.totalValue),
        },
        update: {
          capturedAt: t212CapturedAt, environment: stringValue(tradingSnapshot.environment),
          currency: stringValue(tradingSnapshot.currency), totalValue: numberValue(tradingSnapshot.totalValue),
          importedAt: new Date(),
        },
      }),
      prisma.legacyPortfolioValue.upsert({
        where: { id: "latest" },
        create: {
          id: "latest", value: numberValue(portfolioValue.value), capturedAt: portfolioCapturedAt,
          currency: stringValue(portfolioValue.currency), rawData: jsonValue(portfolioValue),
        },
        update: {
          value: numberValue(portfolioValue.value), capturedAt: portfolioCapturedAt,
          currency: stringValue(portfolioValue.currency), rawData: jsonValue(portfolioValue), importedAt: new Date(),
        },
      }),
    ];

    if (assets.length) operations.push(prisma.legacyPortfolioAsset.createMany({ data: assets }));
    if (snapshots.length) operations.push(prisma.legacyPortfolioSnapshot.createMany({ data: snapshots }));
    if (plans.length) operations.push(prisma.legacySavingsPlan.createMany({ data: plans }));
    if (expenses.length) operations.push(prisma.legacyBudgetExpense.createMany({ data: expenses }));
    if (incomes.length) operations.push(prisma.legacyBudgetIncome.createMany({ data: incomes }));
    if (notebook.length) operations.push(prisma.legacyNotebookEntry.createMany({ data: notebook }));
    if (tradingPositions.length) operations.push(prisma.legacyTrading212Position.createMany({ data: tradingPositions }));
    if (history.length) operations.push(prisma.legacyPortfolioHistory.createMany({ data: history }));
    if (extraRows.length) operations.push(prisma.legacyDatasetRecord.createMany({ data: extraRows }));

    await prisma.$transaction(operations);

    return NextResponse.json({
      ok: true,
      importedAt: new Date().toISOString(),
      counts: {
        portfolioAssets: assets.length, portfolioSnapshots: snapshots.length,
        savingsPlans: plans.length, budgetExpenses: expenses.length, budgetIncome: incomes.length,
        notebookEntries: notebook.length, trading212Positions: tradingPositions.length,
        portfolioHistory: history.length, additionalRecords: extraRows.length,
      },
      message: "Legacy-Daten wurden idempotent in relationale Tabellen importiert. Das ursprüngliche Backup und die normalisierten AppPreferences bleiben unverändert.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Relational legacy import failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Der relationale Import ist fehlgeschlagen. Bestehende Backup-Daten wurden nicht verändert." }, { status: 500 });
  }
}
