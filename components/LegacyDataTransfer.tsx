"use client";
import {useState} from "react";

const NOTEBOOK_KEY = "wealth-notebook-v1";
const BUDGET_KEY = "wealth-budget-v1";
const PREFIX = "wealth-";

type NotebookEntry = {
  id: string;
  type: "income" | "expense";
  date: string;
  title: string;
  amount: number;
  category: string;
  note: string;
};

function mergeArray(current: unknown[], incoming: unknown[]) {
  const result = [...current];
  const index = new Map<string, number>();
  result.forEach((item, i) => {
    const row=item&&typeof item==="object"?item as Record<string,unknown>:null;
    const key=row?.sourceKey? "sourceKey:"+String(row.sourceKey) : row?.id?String(row.id):JSON.stringify(item);
    index.set(key, i);
  });
  incoming.forEach((item) => {
    const row=item&&typeof item==="object"?item as Record<string,unknown>:null;
    const key=row?.sourceKey? "sourceKey:"+String(row.sourceKey) : row?.id?String(row.id):JSON.stringify(item);
    const found = index.get(key);
    if (found === undefined) {
      index.set(key, result.length);
      result.push(item);
    } else {
      result[found] = item;
    }
  });
  return result;
}

function mergeValue(current: unknown, incoming: unknown): unknown {
  if (Array.isArray(current) && Array.isArray(incoming)) return mergeArray(current, incoming);
  if (current && incoming && typeof current === "object" && typeof incoming === "object" && !Array.isArray(current) && !Array.isArray(incoming)) {
    const a = current as Record<string, unknown>;
    const b = incoming as Record<string, unknown>;
    const merged: Record<string, unknown> = {...a};
    Object.entries(b).forEach(([key, value]) => {
      merged[key] = key in a ? mergeValue(a[key], value) : value;
    });
    return merged;
  }
  return incoming;
}

function parseCsvRows(text: string): string[][] {
  const sample = text.slice(0, 5000);
  const candidates = [",", ";", "\t"];
  const delimiter = candidates
    .map((candidate) => ({candidate, count: (sample.split("\n")[0] || "").split(candidate).length - 1}))
    .sort((a, b) => b.count - a.count)[0].candidate;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(cell.trim()); cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

function normalizeHeader(value: string) {
  return value.toLocaleLowerCase("de-DE").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}

function parseAmount(value: string): number | null {
  let cleaned = value.replace(/[€$£\s]/g, "").replace(/[^0-9,.-]/g, "");
  if (!cleaned) return null;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    cleaned = cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(/,/g, "");
  } else if (cleaned.includes(",")) {
    cleaned = cleaned.replace(",", ".");
  }
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? amount : null;
}

function normalizeDate(value: string): string {
  const input = value.trim();
  if (!input) return new Date().toISOString().slice(0, 10);
  const german = input.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (german) return `${german[3]}-${german[2].padStart(2, "0")}-${german[1].padStart(2, "0")}`;
  const iso = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
}

function parseNotebookCsv(csv: string): NotebookEntry[] {
  const rows = parseCsvRows(csv);
  if (rows.length < 2) throw new Error("The CSV file is empty or has no transaction rows.");
  const headers = rows[0].map(normalizeHeader);
  const find = (...names: string[]) => headers.findIndex((header) => names.includes(header));
  const dateIndex = find("date", "datum", "buchungsdatum", "transaktionsdatum");
  const typeIndex = find("type", "typ", "art", "transactiontype", "buchungsart");
  const titleIndex = find("title", "description", "beschreibung", "bezeichnung", "name", "verwendungszweck", "transaktion");
  const categoryIndex = find("category", "kategorie", "bereich");
  const noteIndex = find("note", "notes", "notiz", "notizen", "comment", "kommentar");
  const amountIndex = find("amount", "betrag", "sum", "summe", "value", "wert", "gesamtbetrag");
  const incomeIndex = find("income", "einnahme", "einnahmen", "incomeamount");
  const expenseIndex = find("expense", "ausgabe", "ausgaben", "expenseamount");
  if (titleIndex < 0 || (amountIndex < 0 && incomeIndex < 0 && expenseIndex < 0)) {
    throw new Error("CSV columns not recognized. Expected a description/title and an amount/betrag column (or separate income and expense columns).");
  }
  const entries: NotebookEntry[] = [];
  rows.slice(1).forEach((cells, rowNumber) => {
    const title = (cells[titleIndex] || "").trim();
    if (!title) return;
    const rawIncome = incomeIndex >= 0 ? parseAmount(cells[incomeIndex] || "") : null;
    const rawExpense = expenseIndex >= 0 ? parseAmount(cells[expenseIndex] || "") : null;
    const rawAmount = amountIndex >= 0 ? parseAmount(cells[amountIndex] || "") : null;
    const typeText = typeIndex >= 0 ? normalizeHeader(cells[typeIndex] || "") : "";
    let type: "income" | "expense";
    let amount: number;
    if (rawIncome !== null && rawIncome !== 0 && (rawExpense === null || rawExpense === 0)) {
      type = "income"; amount = Math.abs(rawIncome);
    } else if (rawExpense !== null && rawExpense !== 0 && (rawIncome === null || rawIncome === 0)) {
      type = "expense"; amount = Math.abs(rawExpense);
    } else if (rawAmount !== null && rawAmount !== 0) {
      const explicitIncome = /^(income|einnahme|einnahmen|gutschrift|gehalt)$/.test(typeText);
      const explicitExpense = /^(expense|ausgabe|ausgaben|lastschrift|zahlung)$/.test(typeText);
      type = explicitIncome ? "income" : explicitExpense ? "expense" : rawAmount < 0 ? "expense" : "income";
      amount = Math.abs(rawAmount);
    } else {
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) return;
    entries.push({
      id: `legacy-csv-${Date.now()}-${rowNumber}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      date: normalizeDate(dateIndex >= 0 ? cells[dateIndex] || "" : ""),
      title,
      amount,
      category: categoryIndex >= 0 ? (cells[categoryIndex] || "").trim() : "",
      note: noteIndex >= 0 ? (cells[noteIndex] || "").trim() : "",
    });
  });
  if (!entries.length) throw new Error("No valid transactions found. Check the CSV's description and amount columns.");
  return entries;
}

export default function LegacyDataTransfer() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function getCloud() {
    const response = await fetch("/api/cashflow-data", {cache:"no-store"});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Cloud data could not be loaded.");
    return data;
  }

  async function saveCloud(data: Record<string, unknown>) {
    const response = await fetch("/api/cashflow-data", {
      method:"PUT", credentials:"same-origin",
      headers:{"Content-Type":"application/json"}, body:JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Cloud data could not be saved.");
    return result;
  }

  async function exportBackup() {
    setBusy(true); setMessage("");
    try {
      let data:Record<string,unknown>;
      const localData=()=>{
        return {
          entries:JSON.parse(localStorage.getItem(NOTEBOOK_KEY)||"[]"),
          budget:JSON.parse(localStorage.getItem(BUDGET_KEY)||"{}"),
          startMonth:localStorage.getItem("wealth-cashflow-start-month-v1")||"2026-10",
          skippedBaselines:JSON.parse(localStorage.getItem("wealth-cashflow-skipped-baselines-v1")||"[]"),
        };
      };
      if(localStorage.getItem("wealth-cashflow-local-import-v1")==="1")data=localData();
      else {try { data=await getCloud(); } catch { data=localData(); }} 
      const backup = {
        format:"wealthdashboard-backup", version:1, exportedAt:new Date().toISOString(),
        notebook:data.entries || [], budget:data.budget || {},
        startMonth:data.startMonth, skippedBaselines:data.skippedBaselines || [],
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:"application/json"}));
      const a=document.createElement("a");a.href=url;a.download="wealthdashboard-backup.json";a.click();URL.revokeObjectURL(url);
      setMessage("Backup exported from " + (data.entries ? "available data." : "local storage."));
    } catch(error) { setMessage(error instanceof Error?error.message:"Could not export backup."); }
    finally { setBusy(false); }
  }

  async function importBackup(file?: File) {
    if (!file) return;
    setBusy(true); setMessage("");
    try {
      let incomingEntries: unknown[]=[];
      let incomingBudget: Record<string,unknown>|null=null;
      let startMonth=localStorage.getItem("wealth-cashflow-start-month-v1")||"2026-10";
      let skippedBaselines:unknown[]=[];
      if(file.name.toLowerCase().endsWith(".csv")) {
        incomingEntries=parseNotebookCsv(await file.text());
      } else {
        const parsed:unknown=JSON.parse(await file.text());
        const root=parsed&&typeof parsed==="object"&&!Array.isArray(parsed)?parsed as Record<string,unknown>:null;
        if(Array.isArray(parsed)) incomingEntries=parsed;
        else if(root) {
          if(Array.isArray(root.notebook))incomingEntries=root.notebook;
          else if(Array.isArray(root.entries))incomingEntries=root.entries;
          else if(Array.isArray(root[NOTEBOOK_KEY]))incomingEntries=root[NOTEBOOK_KEY] as unknown[];
          const candidate=root.budget??root[BUDGET_KEY];
          if(candidate&&typeof candidate==="object"&&!Array.isArray(candidate))incomingBudget=candidate as Record<string,unknown>;
          if(typeof root.startMonth==="string"&&/^\\d{4}-\\d{2}$/.test(root.startMonth))startMonth=root.startMonth;
          if(Array.isArray(root.skippedBaselines))skippedBaselines=root.skippedBaselines;
          const storage=root.storage&&typeof root.storage==="object"?root.storage as Record<string,unknown>:null;
          if(storage) {
            if(Array.isArray(storage[NOTEBOOK_KEY]))incomingEntries=storage[NOTEBOOK_KEY] as unknown[];
            const storedBudget=storage[BUDGET_KEY];
            if(storedBudget&&typeof storedBudget==="object"&&!Array.isArray(storedBudget))incomingBudget=storedBudget as Record<string,unknown>;
          }
        }
      }
      if(!incomingEntries.length&&!incomingBudget)throw new Error("This file does not contain notebook or budget data.");
      const normalized:NotebookEntry[]=[];
      incomingEntries.forEach((value,index)=>{
        if(!value||typeof value!=="object"||Array.isArray(value))return;
        const row=value as Record<string,unknown>;
        const type=row.type==="income"||row.type==="expense"?row.type:null;
        const title=String(row.title??row.name??"").trim();
        const amount=Number(row.amount);
        const date=String(row.date??"");
        if(!type||!title||!Number.isFinite(amount)||amount<=0||!/^\\d{4}-\\d{2}-\\d{2}$/.test(date))return;
        normalized.push({
          ...row,
          id:String(row.id??"backup-import-"+index),
          type,date,title,amount:Math.abs(amount),
          category:String(row.category??"Uncategorised"),
          note:String(row.note??""),
        } as NotebookEntry);
      });
      if(incomingEntries.length&&!normalized.length)throw new Error("The backup contains transactions, but none had a valid date, type, title and positive amount.");
      const currentEntries=JSON.parse(localStorage.getItem(NOTEBOOK_KEY)||"[]");
      const currentBudget=JSON.parse(localStorage.getItem(BUDGET_KEY)||"{}");
      if(!Array.isArray(currentEntries))throw new Error("Existing local notebook data is invalid; import was stopped to protect it.");
      const mergedEntries=mergeArray(currentEntries,normalized);
      const mergedBudget=incomingBudget?mergeValue(currentBudget,incomingBudget):currentBudget;
      // Save locally first. Import must remain possible even while Neon is unavailable.
      localStorage.setItem(NOTEBOOK_KEY,JSON.stringify(mergedEntries));
      if(incomingBudget)localStorage.setItem(BUDGET_KEY,JSON.stringify(mergedBudget));
      localStorage.setItem("wealth-cashflow-start-month-v1",startMonth);
      localStorage.setItem("wealth-cashflow-skipped-baselines-v1",JSON.stringify(skippedBaselines.map(String)));
      localStorage.setItem("wealth-cashflow-local-import-v1","1");
      setMessage(`Imported ${normalized.length} valid transaction(s) locally. Reloading…`);
      window.setTimeout(()=>window.location.reload(),500);
    } catch(error) { setMessage(error instanceof Error?error.message:"Could not import this file."); }
    finally { setBusy(false); }
  }

  return <div className="form-actions" style={{alignItems:"center",flexWrap:"wrap"}}>
    <button className="button" type="button" onClick={()=>void exportBackup()} disabled={busy}>Export cloud backup</button>
    <label className="button" style={{cursor:busy?"wait":"pointer",opacity:busy?0.65:1}}>
      {busy ? "Importing…" : "Import CSV / backup"}
      <input type="file" accept=".json,.csv,application/json,text/csv" disabled={busy} style={{display:"none"}} onChange={(event)=>{const file=event.target.files?.[0];void importBackup(file);event.currentTarget.value="";}}/>
    </label>
    {message&&<span className="muted small" role="status">{message}</span>}
  </div>;
}
