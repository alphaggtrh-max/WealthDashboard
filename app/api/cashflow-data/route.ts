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
    // TradingGH CFD rows have their own authoritative dataset. Older saves
    // also copied those rows into legacyNotebookEntry, so filter those copies
    // out and expose each CFD transaction only once from its source dataset.
    const cfdEntries = extras
      .filter((x) => x.dataset === "tradinggh_cfd_trade")
      .map((x) => x.data);
    const notebookEntries = entries
      .map((x) => x.rawData)
      .filter((value) => !String(obj(value).sourceKey ?? "").startsWith("tradinggh-cfd:"));
    const seenReadKeys = new Set<string>();
    const cashflowEntries = [...notebookEntries, ...cfdEntries].filter((value,index) => {
      const row = obj(value);
      const sourceKey = str(row.sourceKey);
      const id = str(row.id);
      const source = str(row.source) ?? "manual";
      const identity = sourceKey
        ? "sourceKey:" + sourceKey
        : id
          ? "source:" + source + ":" + id
          : "row:" + String(index);
      if (seenReadKeys.has(identity)) return false;
      seenReadKeys.add(identity);
      return true;
    });
    return NextResponse.json({
      ok: true,
      entries: cashflowEntries,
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
    // A cashflow save is a full snapshot. Deduplicate repeated copies by their
    // stable source key (or source + ID), never by amount/date/title alone.
    const seenEntryKeys = new Set<string>();
    const uniqueEntries = entries.filter((value,index) => {
      const row = obj(value);
      const id = str(row.id);
      const sourceKey = str(row.sourceKey);
      const source = str(row.source) ?? "manual";
      const identity = sourceKey
        ? "sourceKey:" + sourceKey
        : id
          ? "source:" + source + ":" + id
          : "row:" + String(index);
      if (seenEntryKeys.has(identity)) return false;
      seenEntryKeys.add(identity);
      return true;
    });
    const isTradingGhCfd = (value: unknown) =>
      String(obj(value).sourceKey ?? "").startsWith("tradinggh-cfd:") &&
      String(obj(value).sourceKey ?? "").slice("tradinggh-cfd:".length).length > 0;
    const cfdEntries = uniqueEntries.filter(isTradingGhCfd);
    const notebookEntries = uniqueEntries.filter((value) => !isTradingGhCfd(value));
    const notebookRows=notebookEntries.map((value,index)=>{
      const row=obj(value), id=str(row.id), sourceKey=str(row.sourceKey), source=str(row.source)??"manual";
      const identity=sourceKey ? "sourceKey:"+sourceKey : source+":"+(id??String(index));
      const storageId="notebook:"+encodeURIComponent(identity), entryDate=date(row.date);
      return {
        id:storageId, sourceId:storageId, source, sourceKey,
        type:str(row.type), entryDate, title:str(row.title), amount:num(row.amount),
        category:str(row.category), note:str(row.note), rawData:json(value),
      };
    });
    const cfdRows=cfdEntries.map((value)=>{
      const row=obj(value), sourceKey=String(row.sourceKey), sourceId=sourceKey.slice("tradinggh-cfd:".length);
      return {
        id:"tradinggh-cfd-trade:"+sourceId,
        dataset:"tradinggh_cfd_trade",
        sourceId,
        data:json(value),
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
      await tx.legacyDatasetRecord.deleteMany({where:{dataset:{in:["budget_assets","cashflow_settings","csv_import_history","tradinggh_cfd_trade"]}}});
      await tx.legacyBudgetSetting.upsert({
        where:{id:"default"},
        create:{id:"default",monthlyIncome:settingRaw.income,monthlySavings:settingRaw.savings,monthlyLeisure:settingRaw.leisure,monthlyOther:settingRaw.other,rawData:json(settingRaw)},
        update:{monthlyIncome:settingRaw.income,monthlySavings:settingRaw.savings,monthlyLeisure:settingRaw.leisure,monthlyOther:settingRaw.other,rawData:json(settingRaw),importedAt:new Date()},
      });
      if(notebookRows.length) await tx.legacyNotebookEntry.createMany({data:notebookRows});
      if(cfdRows.length) await tx.legacyDatasetRecord.createMany({data:cfdRows});
      if(expenseRows.length) await tx.legacyBudgetExpense.createMany({data:expenseRows});
      if(incomeRows.length) await tx.legacyBudgetIncome.createMany({data:incomeRows});
      const extraRows=[
        ...assets.map((data,index)=>({id:"budget_assets:"+String(obj(data).id??index),dataset:"budget_assets",sourceId:String(obj(data).id??index),data:json(data)})),
        {id:"cashflow_settings:default",dataset:"cashflow_settings",sourceId:"default",data:json(cashflowSettings)},
        ...csvHistory.map((data,index)=>({id:"csv_import_history:"+String(obj(data).id??index),dataset:"csv_import_history",sourceId:String(obj(data).id??index),data:json(data)})),
      ];
      if(extraRows.length) await tx.legacyDatasetRecord.createMany({data:extraRows});
    });
    return NextResponse.json({ok:true,counts:{entries:notebookRows.length,cfdTrades:cfdRows.length,expenses:expenseRows.length,incomes:incomeRows.length}},{headers:{"Cache-Control":"no-store"}});
  } catch(error) {
    console.error("Cloud cashflow write failed:",error instanceof Error?error.message:"unknown error");
    return NextResponse.json({error:"Cashflow-Daten konnten nicht in Neon gespeichert werden."},{status:500});
  }
}
