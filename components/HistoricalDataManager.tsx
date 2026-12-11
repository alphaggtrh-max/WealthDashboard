"use client";
import { useCallback, useEffect, useState } from "react";

type Status = {
  totalSymbols?: number; cachedBars?: number; statuses?: Record<string, number>;
  lookbackYears?: number; dailyProviderLimit?: number; dailyBatchSize?: number;
  lastDatabaseWrite?: string | null;
};
export default function HistoricalDataManager() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/history-admin", { cache: "no-store" });
      const data = await response.json();
      if (response.ok) setStatus(data);
      else setMessage(data.error || "Status unavailable.");
    } catch { setMessage("Could not reach the historical-data service."); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  async function enqueue() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/history-admin", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not start preload.");
      setMessage("Queued " + data.addedToQueue + " symbols. " +
        Object.entries(data.indexCounts || {}).map(([name, count]) => name + ": " + count).join(" · ") +
        (data.warnings?.length ? " · " + data.warnings.join(" · ") : ""));
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Preload failed."); }
    finally { setBusy(false); }
  }
  const queued = (status?.statuses?.pending || 0) + (status?.statuses?.error || 0);
  return <article className="card">
    <div className="card-heading"><div><h2>Historical market-data cache</h2><p>Preload stock history into Neon so charts read locally instead of calling a provider every time.</p></div><span className="connected-tag">DATABASE CACHE</span></div>
    <div className="settings-links">
      <span className="muted small">{status?.totalSymbols ?? "—"} symbols in universe</span>
      <span className="muted small">{status?.cachedBars?.toLocaleString() ?? "—"} daily bars stored</span>
      <span className="muted small">{status?.lookbackYears ?? 1} year preload depth</span>
    </div>
    <p className="muted small">The queue includes your portfolio and watchlist plus S&P 500 and Nasdaq-100 constituents. The daily updater processes up to {status?.dailyBatchSize ?? 18} symbols, staying below the shared 20-call EODHD limit. Blocked symbols are not retried automatically.</p>
    <div className="settings-links">
      <button className="button" type="button" onClick={enqueue} disabled={busy}>{busy ? "Queueing…" : "Queue stock universe"}</button>
      <button className="button" type="button" onClick={() => void refresh()} disabled={busy}>Refresh status</button>
    </div>
    {message && <p className="muted small" role="status">{message}</p>}
    {status?.statuses && <p className="muted small">Ready: {status.statuses.ready || 0} · Pending: {queued} · Blocked: {status.statuses.blocked || 0}</p>}
  </article>;
}
