import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
function obj(value: unknown): Row { return value && typeof value === "object" && !Array.isArray(value) ? value as Row : {}; }
function arr(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function str(value: unknown): string | null { return value === null || value === undefined || value === "" ? null : String(value); }
function num(value: unknown): number | null { if (value === null || value === undefined || value === "") return null; const n=Number(value); return Number.isFinite(n)?n:null; }
function date(value: unknown): Date | null { if (!value) return null; const d=new Date(String(value)); return Number.isNaN(d.getTime())?null:d; }
function json(value: unknown): Prisma.InputJsonValue { return (value === undefined ? {} : value) as Prisma.InputJsonValue; }

export async function GET() {
  try {
    const [entries, setting, expenses, incomes, extras] = await Promise.all([
      prisma.legacyNotebookEntry.findMany({ orderBy: [{ entryDate: "asc" }, { id: "asc" }] }),
      prisma.legacyBudgetSetting.findUnique({ where: { id: "default" } }),
      prisma.legacyBudgetExpense.findMany({ orderBy: { name: "asc" } }),
      prisma.legacyBudgetIncome.findMany({ orderBy: [{ month: "asc" }, { name: "asc" }] }),
      prisma.legacyDatasetRecord.findMany({ where: { dataset: { in: ["budget_assets", "cashflow_settings", "csv_import_history", "tradinggh_cfd_trade"] } }, orderBy: [{ dataset: "asc" }, { sourceId: "asc" }] }),
    ]);
    const settingRaw = obj(setting?.rawData);
    const budget = {
      income: setting?.monthlyIncome ?? num(settingRaw.income) ?? 0,
      savings: setting?.monthlySavings ?? num(settingRaw.savings) ?? 0,
      leisure: setting?.monthlyLeisure ?? num(settingRaw.leisure) ?? 0,
      other: setting?.monthlyOther ?? num(settingRaw.other) ?? 0,
      expenses: expenses.map((x) => x.rawData),
      incomes: incomes.map((x) => x.rawData),
      assets: extras.filter((x) => x.dataset === "budget_assets").map((x) => x.data),
    };
    const settings = extras.find((x) => x.dataset === "cashflow_settings");
    const settingsData = obj(settings?.data);
    return NextResponse.json({
      ok: true,
      entries: [
        ...entries.map((x) => x.rawData),
        ...extras.filter((x) => x.dataset === "tradinggh_cfd_trade").map((x) => x.data),
      ],
      budget,
      startMonth: str(settingsData.startMonth),
      skippedBaselines: arr(settingsData.skippedBaselines).map(String),
      csvImportHistory: extras.filter((x) => x.dataset === "csv_import_history").map((x) => x.data),
      counts: { entries: entries.length, expenses: expenses.length, incomes: incomes.length },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Cloud cashflow read failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Cashflow-Daten konnten nicht aus Neon geladen werden." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const origin=request.headers.get("origin");
  if(origin && origin!==request.nextUrl.origin) return NextResponse.json({error:"Cross-origin requests are not allowed."},{status:403});
  const length=Number(request.headers.get("content-length")||0);
  if(length>2_000_000) return NextResponse.json({error:"Payload is too large."},{status:413});
  try {
    const body=obj(await request.json());
    const entries=arr(body.entries), budget=obj(body.budget);
    if(entries.length>5000 || arr(budget.expenses).length>1000 || arr(budget.incomes).length>1000) {
      return NextResponse.json({error:"Zu viele Datensätze."},{status:400});
    }
    // Entries can originate from different datasets (notebook, CFD imports,
    // manual cashflow). Their original IDs are only unique inside their source.
    // The endpoint replaces the full snapshot on every save, so use a unique
    // storage key per row index and keep the original ID inside rawData.
    const notebookRows=entries.map((value,index)=>{
      const row=obj(value), storageId="notebook:"+String(index), entryDate=date(row.date);
      return {
        id:storageId, sourceId:storageId, source:str(row.source), sourceKey:str(row.sourceKey),
        type:str(row.type), entryDate, title:str(row.title), amount:num(row.amount),
        category:str(row.category), note:str(row.note), rawData:json(value),
      };
    });
    const expenseRows=arr(budget.expenses).map((value,index)=>{
      const row=obj(value), sourceId=str(row.id)??String(index);
      return {id:"budget-expense:"+sourceId,sourceId,name:str(row.name)??"Expense",category:str(row.category),amount:num(row.amount),rawData:json(value)};
    });
    const incomeRows=arr(budget.incomes).map((value,index)=>{
      const row=obj(value), sourceId=str(row.id)??String(index);
      return {id:"budget-income:"+sourceId,sourceId,month:str(row.month),name:str(row.name),amount:num(row.amount),spent:num(row.spent),rawData:json(value)};
    });
    const settingRaw={income:num(budget.income)??0,savings:num(budget.savings)??0,leisure:num(budget.leisure)??0,other:num(budget.other)??0};
    const assets=arr(budget.assets);
    const cashflowSettings={startMonth:str(body.startMonth),skippedBaselines:arr(body.skippedBaselines).map(String)};
    const csvHistory=arr(body.csvImportHistory);
    await prisma.$transaction(async(tx)=>{
      await tx.legacyNotebookEntry.deleteMany();
      await tx.legacyBudgetExpense.deleteMany();
      await tx.legacyBudgetIncome.deleteMany();
      await tx.legacyDatasetRecord.deleteMany({where:{dataset:{in:["budget_assets","cashflow_settings","csv_import_history"]}}});
      await tx.legacyBudgetSetting.upsert({
        where:{id:"default"},
        create:{id:"default",monthlyIncome:settingRaw.income,monthlySavings:settingRaw.savings,monthlyLeisure:settingRaw.leisure,monthlyOther:settingRaw.other,rawData:json(settingRaw)},
        update:{monthlyIncome:settingRaw.income,monthlySavings:settingRaw.savings,monthlyLeisure:settingRaw.leisure,monthlyOther:settingRaw.other,rawData:json(settingRaw),importedAt:new Date()},
      });
      if(notebookRows.length) await tx.legacyNotebookEntry.createMany({data:notebookRows});
      if(expenseRows.length) await tx.legacyBudgetExpense.createMany({data:expenseRows});
      if(incomeRows.length) await tx.legacyBudgetIncome.createMany({data:incomeRows});
      const extraRows=[
        ...assets.map((data,index)=>({id:"budget_assets:"+String(obj(data).id??index),dataset:"budget_assets",sourceId:String(obj(data).id??index),data:json(data)})),
        {id:"cashflow_settings:default",dataset:"cashflow_settings",sourceId:"default",data:json(cashflowSettings)},
        ...csvHistory.map((data,index)=>({id:"csv_import_history:"+String(obj(data).id??index),dataset:"csv_import_history",sourceId:String(obj(data).id??index),data:json(data)})),
      ];
      if(extraRows.length) await tx.legacyDatasetRecord.createMany({data:extraRows});
    });
    return NextResponse.json({ok:true,counts:{entries:notebookRows.length,expenses:expenseRows.length,incomes:incomeRows.length}},{headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    console.error("Cloud cashflow write failed:",error instanceof Error?error.message:"unknown error");
    return NextResponse.json({error:"Cashflow-Daten konnten nicht in Neon gespeichert werden."},{status:500});
  }
}
