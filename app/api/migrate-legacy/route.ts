import {NextRequest, NextResponse} from "next/server";
import {prisma} from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_KEYS = new Set([
  "portfolio-tracker-v1",
  "wealth-budget-v1",
  "wealth-notebook-v1",
  "wealth-csv-import-history-v1",
  "wealthdashboard-trading212-snapshot-v1",
  "wealthdashboard-portfolio-history-v1",
  "wealthdashboard-portfolio-value-v1",
  "wealth-cashflow-start-month-v1",
  "wealth-cashflow-skipped-baselines-v1",
]);
const MAX_BYTES = 4 * 1024 * 1024;

function countArray(value: unknown, key: string): number {
  if (!value || typeof value !== "object") return 0;
  const candidate = (value as Record<string, unknown>)[key];
  return Array.isArray(candidate) ? candidate.length : 0;
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({error:"Cross-origin requests are not allowed."}, {status:403});
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BYTES) {
    return NextResponse.json({error:"The migration backup is too large (maximum 4 MB)."}, {status:413});
  }

  try {
    const payload = await request.json() as {
      format?: string;
      version?: number;
      exportedAt?: string;
      storage?: Record<string, unknown>;
    };

    if (payload?.format !== "wealthdashboard-browser-migration" || payload.version !== 1 || !payload.storage || typeof payload.storage !== "object" || Array.isArray(payload.storage)) {
      return NextResponse.json({error:"Invalid WealthDashboard migration payload."}, {status:400});
    }

    const storage: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(payload.storage)) {
      if (ALLOWED_KEYS.has(key)) storage[key] = value;
    }
    if (!Object.keys(storage).length) {
      return NextResponse.json({error:"No recognized WealthDashboard data was included."}, {status:400});
    }

    const serialized = JSON.stringify({
      format: "wealthdashboard-browser-migration",
      version: 1,
      migratedAt: new Date().toISOString(),
      originalExportedAt: payload.exportedAt || null,
      storage,
    });

    await prisma.appPreference.upsert({
      where: {key:"legacy_browser_data_v1"},
      create: {key:"legacy_browser_data_v1", value:serialized},
      update: {value:serialized},
    });

    const portfolio = storage["portfolio-tracker-v1"] as Record<string, unknown> | undefined;
    const notebook = storage["wealth-notebook-v1"];
    return NextResponse.json({
      ok:true,
      migratedKeys:Object.keys(storage).length,
      portfolioAssets:countArray(portfolio, "assets"),
      portfolioSnapshots:countArray(portfolio, "snapshots"),
      notebookEntries:Array.isArray(notebook) ? notebook.length : 0,
      migratedAt:new Date().toISOString(),
    }, {headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    console.error("Legacy browser migration failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({error:"Unable to save the browser data to the database."}, {status:500});
  }
}
