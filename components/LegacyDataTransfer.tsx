"use client";
import {useState} from "react";

const NOTEBOOK_KEY = "wealth-notebook-v1";
const BUDGET_KEY = "wealth-budget-v1";
const PREFIX = "wealth-";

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
      const parsed: unknown = JSON.parse(await file.text());
      const root = parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
      const incoming: Record<string, unknown> = {};
      if (Array.isArray(parsed)) {
        // Legacy Financial Notebook export: a plain array of entries.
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
        // Also accept a raw legacy budget object.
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
      <input type="file" accept=".json,application/json" disabled={busy} style={{display:"none"}} onChange={(event) => { const file = event.target.files?.[0]; void importBackup(file); event.currentTarget.value = ""; }} />
    </label>
    {message && <span className="muted small" role="status">{message}</span>}
  </div>;
}
