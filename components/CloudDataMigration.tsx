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
  message?: string;
  error?: string;
};

export default function CloudDataMigration() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MigrationResult | null>(null);

  async function migrate() {
    setBusy(true);
    setResult(null);
    try {
      const storage: Record<string, unknown> = {};
      for (const key of DATA_KEYS) {
        const raw = localStorage.getItem(key);
        if (raw === null) continue;
        try {
          storage[key] = JSON.parse(raw);
        } catch {
          storage[key] = raw;
        }
      }

      if (!Object.keys(storage).length) {
        setResult({error: "In diesem Browser wurden keine bisherigen WealthDashboard-Daten gefunden. Öffne zuerst den klassischen Portfolio-Workspace im selben Browser."});
        return;
      }

      const response = await fetch("/api/migrate-legacy", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        credentials: "same-origin",
        body: JSON.stringify({
          format: "wealthdashboard-browser-migration",
          version: 1,
          exportedAt: new Date().toISOString(),
          storage,
        }),
      });
      const data = await response.json() as MigrationResult;
      if (!response.ok) throw new Error(data.error || "Die Übertragung ist fehlgeschlagen.");
      setResult(data);
    } catch (error) {
      setResult({error: error instanceof Error ? error.message : "Unbekannter Fehler bei der Übertragung."});
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card">
      <div className="card-heading">
        <div>
          <h2>Browser-Daten in die Cloud übertragen</h2>
          <p>Überträgt vorhandene Portfolio-, Budget- und Notizbuchdaten aus diesem Browser in deine Neon-Datenbank.</p>
        </div>
      </div>
      <p className="muted small">Die lokalen Originaldaten bleiben unverändert. Die Übertragung kann bei Bedarf erneut ausgeführt werden; sie ersetzt nur den gespeicherten Cloud-Backup-Stand und erzeugt keine doppelten Portfolio-Einträge.</p>
      <button className="button button-primary" type="button" onClick={migrate} disabled={busy}>
        {busy ? "Daten werden übertragen…" : "Lokale Daten jetzt migrieren"}
      </button>
      {result?.error && <p className="small" role="alert" style={{color:"var(--danger, #dc5b5b)"}}>{result.error}</p>}
      {result?.ok && (
        <div className="statusline" role="status">
          Übertragung erfolgreich: {result.migratedKeys ?? 0} Datenbereiche gespeichert · {result.portfolioAssets ?? 0} Assets · {result.portfolioSnapshots ?? 0} Snapshots · {result.notebookEntries ?? 0} Notizbuch-Einträge.
        </div>
      )}
    </article>
  );
}
