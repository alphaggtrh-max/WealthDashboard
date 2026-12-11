import {NextRequest, NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKUP_KEY = "legacy_browser_data_v1";
const PREFIX = "legacy_normalized_v1:";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({error:"Cross-origin requests are not allowed."}, {status:403});
  }

  try {
    const backup = await prisma.appPreference.findUnique({where:{key:BACKUP_KEY}});
    if (!backup?.value) {
      return NextResponse.json({error:"Es wurde noch kein Browser-Backup in der Cloud gefunden."}, {status:404});
    }

    const parsed = JSON.parse(backup.value) as {storage?: Record<string, unknown>};
    const storage = object(parsed.storage);
    const portfolio = object(storage["portfolio-tracker-v1"]);
    const budget = object(storage["wealth-budget-v1"]);
    const trading212 = object(storage["wealthdashboard-trading212-snapshot-v1"]);
    const cashflow: Record<string, unknown> = {};
    if ("wealth-cashflow-start-month-v1" in storage) cashflow.startMonth = storage["wealth-cashflow-start-month-v1"];
    if ("wealth-cashflow-skipped-baselines-v1" in storage) cashflow.skippedBaselines = storage["wealth-cashflow-skipped-baselines-v1"];

    const datasets: Record<string, {sourceKey:string; data:unknown}> = {};
    const add = (name:string, sourceKey:string, data:unknown) => {
      datasets[name] = {sourceKey, data};
    };

    if ("portfolio-tracker-v1" in storage) {
      add("portfolio_assets","portfolio-tracker-v1",array(portfolio.assets));
      add("portfolio_deposits","portfolio-tracker-v1",array(portfolio.deposits));
      add("portfolio_snapshots","portfolio-tracker-v1",array(portfolio.snapshots));
      add("portfolio_transfers","portfolio-tracker-v1",array(portfolio.transfers));
      add("portfolio_cash_adjustments","portfolio-tracker-v1",array(portfolio.cashAdjustments));
      add("portfolio_cash_basis_adjustments","portfolio-tracker-v1",array(portfolio.cashBasisAdjustments));
      add("savings_plans","portfolio-tracker-v1",array(portfolio.plans));
    }
    if ("wealth-budget-v1" in storage) {
      add("budget_settings","wealth-budget-v1",{
        income:budget.income ?? null,
        savings:budget.savings ?? null,
        leisure:budget.leisure ?? null,
        other:budget.other ?? null,
      });
      add("budget_expenses","wealth-budget-v1",array(budget.expenses));
      add("budget_income","wealth-budget-v1",array(budget.incomes));
      add("budget_assets","wealth-budget-v1",array(budget.assets));
    }
    if ("wealth-notebook-v1" in storage) add("notebook_entries","wealth-notebook-v1",array(storage["wealth-notebook-v1"]));
    if ("wealthdashboard-trading212-snapshot-v1" in storage) add("trading212_snapshot","wealthdashboard-trading212-snapshot-v1",trading212);
    if ("wealthdashboard-portfolio-history-v1" in storage) add("portfolio_history","wealthdashboard-portfolio-history-v1",array(storage["wealthdashboard-portfolio-history-v1"]));
    if ("wealthdashboard-portfolio-value-v1" in storage) add("portfolio_value","wealthdashboard-portfolio-value-v1",storage["wealthdashboard-portfolio-value-v1"]);
    if ("wealth-csv-import-history-v1" in storage) add("csv_import_history","wealth-csv-import-history-v1",storage["wealth-csv-import-history-v1"]);
    if (Object.keys(cashflow).length) add("cashflow_settings","wealth-cashflow-start-month-v1",cashflow);

    const normalizedAt = new Date().toISOString();
    const counts: Record<string, number> = {};
    const operations = Object.entries(datasets).map(([name, dataset]) => {
      const dataCount = Array.isArray(dataset.data) ? dataset.data.length : 1;
      counts[name] = dataCount;
      const value = JSON.stringify({
        version:1,
        dataset:name,
        sourceKey:dataset.sourceKey,
        normalizedAt,
        data:dataset.data,
      });
      return prisma.appPreference.upsert({
        where:{key:PREFIX + name},
        create:{key:PREFIX + name,value},
        update:{value},
      });
    });

    const indexValue = JSON.stringify({
      version:1,
      normalizedAt,
      sourceMigratedAt:parsed && (parsed as {migratedAt?:string}).migratedAt || null,
      datasets:Object.keys(datasets),
      counts,
    });
    operations.push(prisma.appPreference.upsert({
      where:{key:PREFIX + "index"},
      create:{key:PREFIX + "index",value:indexValue},
      update:{value:indexValue},
    }));

    await prisma.$transaction(operations);
    return NextResponse.json({
      ok:true,
      normalizedAt,
      datasetCount:Object.keys(datasets).length,
      counts,
      message:"Der Cloud-Backup wurde in getrennte Datenbereiche strukturiert. Das Original-Backup blieb erhalten.",
    },{headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    console.error("Legacy data normalization failed:",error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({error:"Die Cloud-Daten konnten nicht strukturiert werden."},{status:500});
  }
}
