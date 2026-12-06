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
    const key = item && typeof item === "object" && "id" in item
      ? String((item as {id: unknown}).id)
      : JSON.stringify(item);
    index.set(key, i);
  });
  incoming.forEach((item) => {
    const key = item && typeof item === "object" && "id" in item
      ? String((item as {id: unknown}).id)
      : JSON.stringify(item);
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

function readStored(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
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

  function exportBackup() {
    const storage: Record<string, unknown> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(PREFIX)) continue;
      const value = readStored(key);
      if (value !== null) storage[key] = value;
    }
    const backup = {format: "wealthdashboard-backup", version: 1, exportedAt: new Date().toISOString(), storage};
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {type: "application/json"}));
    const a = document.createElement("a");
    a.href = url;
    a.download = "wealthdashboard-backup.json";
    a.click();
    URL.revokeObjectURL(url);
    setMessage("Backup exported.");
  }

  async function importBackup(file?: File) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      if (file.name.toLowerCase().endsWith(".csv")) {
        const entries = parseNotebookCsv(await file.text());
        const current = readStored(NOTEBOOK_KEY);
        const merged = mergeValue(Array.isArray(current) ? current : [], entries);
        localStorage.setItem(NOTEBOOK_KEY, JSON.stringify(merged));
        setMessage(`Imported ${entries.length} transaction(s) from CSV. Reloading your notebook…`);
        window.setTimeout(() => window.location.reload(), 700);
        return;
      }
      const parsed: unknown = JSON.parse(await file.text());
      const root = parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
      const incoming: Record<string, unknown> = {};
      if (Array.isArray(parsed)) {
        incoming[NOTEBOOK_KEY] = parsed;
      } else if (root) {
        const storage = root.storage && typeof root.storage === "object" ? root.storage as Record<string, unknown> : null;
        if (storage) Object.entries(storage).forEach(([key, value]) => {
          if (key.startsWith(PREFIX)) incoming[key] = value;
        });
        if (Array.isArray(root.notebook)) incoming[NOTEBOOK_KEY] = root.notebook;
        else if (Array.isArray(root.entries)) incoming[NOTEBOOK_KEY] = root.entries;
        if (root.budget && typeof root.budget === "object") incoming[BUDGET_KEY] = root.budget;
        if (root.income && typeof root.income === "object") incoming[BUDGET_KEY] = root.income;
        if (Array.isArray(root[NOTEBOOK_KEY])) incoming[NOTEBOOK_KEY] = root[NOTEBOOK_KEY];
        if (root[BUDGET_KEY] && typeof root[BUDGET_KEY] === "object") incoming[BUDGET_KEY] = root[BUDGET_KEY];
        if (!Object.keys(incoming).length && ["income", "expenses", "savings", "leisure", "incomes"].some((key) => key in root)) {
          incoming[BUDGET_KEY] = root;
        }
      }
      if (!Object.keys(incoming).length) throw new Error("This file does not contain recognizable WealthDashboard data.");
      let imported = 0;
      Object.entries(incoming).forEach(([key, value]) => {
        const current = readStored(key);
        const merged = current === null ? value : mergeValue(current, value);
        localStorage.setItem(key, JSON.stringify(merged));
        imported++;
      });
      setMessage(`Imported ${imported} data section(s). Reloading your workspace…`);
      window.setTimeout(() => window.location.reload(), 700);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import this file.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="form-actions" style={{alignItems:"center",flexWrap:"wrap"}}>
    <button className="button" type="button" onClick={exportBackup}>Export all data</button>
    <label className="button" style={{cursor:busy?"wait":"pointer",opacity:busy?0.65:1}}>
      {busy ? "Importing…" : "Import old data"}
      <input type="file" accept=".json,.csv,application/json,text/csv" disabled={busy} style={{display:"none"}} onChange={(event) => { const file = event.target.files?.[0]; void importBackup(file); event.currentTarget.value = ""; }} />
    </label>
    {message && <span className="muted small" role="status">{message}</span>}
  </div>;
}
