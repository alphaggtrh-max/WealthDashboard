"use client";

import {useState} from "react";

const DATA_KEYS = [
  "portfolio-tracker-v1",
  "wealth-budget-v1",
  "wealth-notebook-v1",
  "wealth-csv-import-history-v1",
  "wealthdashboard-trading212-snapshot-v1",
  "wealthdashboard-portfolio-history-v1",
  "wealthdashboard-portfolio-value-v1",
  "wealth-cashflow-start-month-v1",
  "wealth-cashflow-skipped-baselines-v1",
] as const;

type MigrationResult = {
  ok?: boolean;
  migratedKeys?: number;
  portfolioAssets?: number;
  portfolioSnapshots?: number;
  notebookEntries?: number;
  error?: string;
};

type ImportResult = {
  ok?: boolean;
  counts?: Record<string, number>;
  message?: string;
  error?: string;
};

type NormalizeResult = {
  ok?: boolean;
  datasetCount?: number;
  counts?: Record<string, number>;
  message?: string;
  error?: string;
};

export default function CloudDataMigration() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [normalized, setNormalized] = useState<NormalizeResult | null>(null);
  const [relational, setRelational] = useState<ImportResult | null>(null);

  async function normalizeCloudBackup() {
    const response = await fetch("/api/normalize-legacy", {
      method:"POST",
      credentials:"same-origin",
      headers:{"Content-Type":"application/json"},
      body:"{}",
    });
    const data = await response.json() as NormalizeResult;
    if (!response.ok) throw new Error(data.error || "Die Strukturierung ist fehlgeschlagen.");
    setNormalized(data);
  }


  async function importRelational() {
    setBusy(true);
    setRelational(null);
    try {
      const response = await fetch("/api/import-legacy-relational", {
        method:"POST",
        credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:"{}",
      });
      const data = await response.json() as ImportResult;
      if (!response.ok) throw new Error(data.error || "Der relationale Import ist fehlgeschlagen.");
      setRelational(data);
    } catch (error) {
      setRelational({error:error instanceof Error ? error.message : "Unbekannter Importfehler."});
    } finally {
      setBusy(false);
    }
  }

  async function migrate() {
    setBusy(true);
    setResult(null);
    setNormalized(null);
    try {
      const storage: Record<string, unknown> = {};
      for (const key of DATA_KEYS) {
        const raw = localStorage.getItem(key);
        if (raw === null) continue;
        try { storage[key] = JSON.parse(raw); }
        catch { storage[key] = raw; }
      }

      if (!Object.keys(storage).length) {
        setResult({error:"In diesem Browser wurden keine bisherigen WealthDashboard-Daten gefunden. Du kannst stattdessen das bereits gespeicherte Cloud-Backup strukturieren."});
        return;
      }

      const response = await fetch("/api/migrate-legacy", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        credentials:"same-origin",
        body:JSON.stringify({
          format:"wealthdashboard-browser-migration",
          version:1,
          exportedAt:new Date().toISOString(),
          storage,
        }),
      });
      const data = await response.json() as MigrationResult;
      if (!response.ok) throw new Error(data.error || "Die Übertragung ist fehlgeschlagen.");
      setResult(data);
      await normalizeCloudBackup();
    } catch (error) {
      setResult({error:error instanceof Error ? error.message : "Unbekannter Fehler bei der Übertragung."});
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card">
      <div className="card-heading">
        <div>
          <h2>Browser-Daten in die Cloud übertragen</h2>
          <p>Überträgt vorhandene Portfolio-, Budget- und Notizbuchdaten in deine Neon-Datenbank und strukturiert sie anschließend in getrennte Datenbereiche.</p>
        </div>
      </div>
      <p className="muted small">Die lokalen Originaldaten und das vollständige Cloud-Backup bleiben erhalten. Die Übertragung kann erneut ausgeführt werden, ohne doppelte Datensätze anzulegen.</p>
      <div style={{display:"flex",gap:".65rem",flexWrap:"wrap"}}>
        <button className="button button-primary" type="button" onClick={migrate} disabled={busy}>
          {busy ? "Daten werden verarbeitet…" : "Lokale Daten migrieren"}
        </button>
        <button className="button" type="button" onClick={async()=>{setBusy(true);setNormalized(null);try{await normalizeCloudBackup();}catch(error){setNormalized({error:error instanceof Error?error.message:"Strukturierung fehlgeschlagen."});}finally{setBusy(false);}}} disabled={busy}>
          Cloud-Backup erneut strukturieren
        </button>
        <button className="button" type="button" onClick={importRelational} disabled={busy}>
          {busy ? "Import läuft…" : "In relationale Tabellen importieren"}
        </button>
      </div>
      {result?.error && <p className="small" role="alert" style={{color:"var(--danger, #dc5b5b)"}}>{result.error}</p>}
      {result?.ok && <p className="statusline" role="status">Backup gespeichert: {result.migratedKeys ?? 0} Datenbereiche · {result.portfolioAssets ?? 0} Assets · {result.portfolioSnapshots ?? 0} Snapshots · {result.notebookEntries ?? 0} Notizbuch-Einträge.</p>}
      {normalized?.error && <p className="small" role="alert" style={{color:"var(--danger, #dc5b5b)"}}>{normalized.error}</p>}
      {normalized?.ok && <div className="statusline" role="status">Cloud-Daten strukturiert: {normalized.datasetCount ?? 0} Datenbereiche. {normalized.message}</div>}
      {relational?.error && <p className="small" role="alert" style={{color:"var(--danger, #dc5b5b)"}}>{relational.error}</p>}
      {relational?.ok && <div className="statusline" role="status">Relationaler Import abgeschlossen: {Object.entries(relational.counts ?? {}).map(([key,value]) => `${key}: ${value}`).join(" · ")}. {relational.message}</div>}
    </article>
  );
}
