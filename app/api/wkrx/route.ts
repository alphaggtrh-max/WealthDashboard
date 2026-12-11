import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorized(request: NextRequest): boolean {
  const expectedToken = process.env.WKRX_API_TOKEN;
  const authorization = request.headers.get("authorization");

  if (!expectedToken || expectedToken.length < 32 || !authorization?.startsWith("Bearer ")) {
    return false;
  }

  const supplied = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(expectedToken);

  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function decimal(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export async function GET(request: NextRequest) {
  const headers = {
    "Cache-Control": "no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };

  if (!isAuthorized(request)) {
    return new NextResponse("Unauthorized", {
      status: 401,
      headers: { ...headers, "WWW-Authenticate": "Bearer" },
    });
  }

  try {
    const [
      portfolios,
      watchlist,
      budget,
      recurringExpenses,
      ledgerEntries,
      incomeEntries,
      calculatorScenarios,
      legacyDataPreference,
      normalizedPreferences,
    ] = await Promise.all([
      prisma.portfolio.findMany({
        orderBy: { updatedAt: "desc" },
        include: {
          positions: { orderBy: { symbol: "asc" } },
          transactions: { orderBy: { executedAt: "desc" }, take: 100 },
        },
      }),
      prisma.watchlistItem.findMany({ orderBy: [{ sortOrder: "asc" }, { symbol: "asc" }] }),
      prisma.budgetSetting.findUnique({ where: { id: "default" } }),
      prisma.recurringExpense.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
      prisma.ledgerEntry.findMany({ orderBy: { entryDate: "desc" }, take: 100 }),
      prisma.incomeEntry.findMany({ orderBy: { month: "desc" }, take: 24 }),
      prisma.calculatorScenario.findMany({ orderBy: { updatedAt: "desc" } }),
      prisma.appPreference.findUnique({ where: { key: "legacy_browser_data_v1" } }),
      prisma.appPreference.findMany({ where: { key: { startsWith: "legacy_normalized_v1:" } }, orderBy: { key: "asc" } }),
    ]);

    const serializedPortfolios = portfolios.map((portfolio) => ({
      id: portfolio.id,
      name: portfolio.name,
      currency: portfolio.currency,
      description: portfolio.description,
      createdAt: iso(portfolio.createdAt),
      updatedAt: iso(portfolio.updatedAt),
      positions: portfolio.positions.map((position) => ({
        id: position.id,
        symbol: position.symbol,
        name: position.name,
        quantity: decimal(position.quantity),
        averagePrice: decimal(position.averagePrice),
        currency: position.currency,
        assetType: position.assetType,
        updatedAt: iso(position.updatedAt),
      })),
      transactions: portfolio.transactions.map((transaction) => ({
        id: transaction.id,
        externalId: transaction.externalId,
        symbol: transaction.symbol,
        type: transaction.type,
        quantity: decimal(transaction.quantity),
        price: decimal(transaction.price),
        fees: decimal(transaction.fees),
        currency: transaction.currency,
        executedAt: iso(transaction.executedAt),
        source: transaction.source,
      })),
    }));

    let legacyData: unknown = null;
    if (legacyDataPreference?.value) {
      try { legacyData = JSON.parse(legacyDataPreference.value); } catch { legacyData = null; }
    }

    const normalizedLegacyData: Record<string, unknown> = {};
    for (const preference of normalizedPreferences) {
      try { normalizedLegacyData[preference.key.slice("legacy_normalized_v1:".length)] = JSON.parse(preference.value); }
      catch { normalizedLegacyData[preference.key.slice("legacy_normalized_v1:".length)] = null; }
    }

    const positionCount = serializedPortfolios.reduce(
      (total, portfolio) => total + portfolio.positions.length,
      0,
    );

    return NextResponse.json(
      {
        service: "wealthdashboard-wkrx",
        version: 1,
        readOnly: true,
        fetchedAt: new Date().toISOString(),
        summary: {
          portfolioCount: serializedPortfolios.length,
          positionCount,
          watchlistCount: watchlist.length,
          activeRecurringExpenseCount: recurringExpenses.length,
          ledgerEntryCount: ledgerEntries.length,
        },
        portfolios: serializedPortfolios,
        watchlist: watchlist.map((item) => ({
          symbol: item.symbol,
          name: item.name,
          sortOrder: item.sortOrder,
          createdAt: iso(item.createdAt),
        })),
        budget: budget
          ? {
              monthlyIncome: decimal(budget.monthlyIncome),
              monthlySavings: decimal(budget.monthlySavings),
              monthlyLeisure: decimal(budget.monthlyLeisure),
              monthlyOther: decimal(budget.monthlyOther),
              updatedAt: iso(budget.updatedAt),
            }
          : null,
        recurringExpenses: recurringExpenses.map((expense) => ({
          id: expense.id,
          name: expense.name,
          amount: decimal(expense.amount),
          category: expense.category,
          active: expense.active,
          updatedAt: iso(expense.updatedAt),
        })),
        ledgerEntries: ledgerEntries.map((entry) => ({
          id: entry.id,
          type: entry.type,
          amount: decimal(entry.amount),
          currency: entry.currency,
          category: entry.category,
          note: entry.note,
          entryDate: iso(entry.entryDate),
          source: entry.source,
        })),
        incomeEntries: incomeEntries.map((entry) => ({
          id: entry.id,
          label: entry.label,
          amount: decimal(entry.amount),
          month: entry.month,
        })),
        legacyData,
        normalizedLegacyData,
        calculatorScenarios: calculatorScenarios.map((scenario) => ({
          id: scenario.id,
          name: scenario.name,
          initialInvestment: decimal(scenario.initialInvestment),
          monthlyContribution: decimal(scenario.monthlyContribution),
          years: scenario.years,
          annualReturn: decimal(scenario.annualReturn),
          annualFee: decimal(scenario.annualFee),
          inflation: decimal(scenario.inflation),
          updatedAt: iso(scenario.updatedAt),
        })),
      },
      { headers },
    );
  } catch (error) {
    console.error(
      "WKRX data export failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return NextResponse.json(
      { error: "Unable to load WealthDashboard data." },
      { status: 500, headers },
    );
  }
}
