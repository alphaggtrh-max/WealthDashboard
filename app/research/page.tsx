"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";

type EquityResult = { symbol:string; name:string; exchange?:string; source?:string };
type PricePoint = { date: string; close: number; volume: number };
type HistoryResponse = { symbol: string; range: string; data: PricePoint[]; source: string; updatedAt: string; error?: string };
type CompanyResponse = {
  symbol?: string;
  general?: { Name?: string; Sector?: string; Industry?: string; Exchange?: string; CurrencyCode?: string; Description?: string };
  highlights?: Record<string, string | number>;
  error?: string;
};

const ranges = [
  { label: "1W", value: "1w" },
  { label: "1M", value: "1m" },
  { label: "3M", value: "3m" },
  { label: "6M", value: "6m" },
  { label: "1Y", value: "1y" },
  { label: "5Y", value: "5y" },
];

const number = (value: number, digits = 2) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);

function formatDate(value: string, long = false) {
  const date = new Date(value + "T12:00:00Z");
  return new Intl.DateTimeFormat("en-GB", long
    ? { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }
    : { day: "2-digit", month: "short", timeZone: "UTC" }).format(date);
}

function formatCompact(value: number) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function PriceChart({ data, currency, source, activeIndex, setActiveIndex }: {
  data: PricePoint[];
  currency: string;
  source?: string;
  activeIndex: number | null;
  setActiveIndex: (index: number | null) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const width = 1000;
  const left = 66;
  const right = 984;
  const top = 24;
  const bottom = 266;
  const volumeTop = 300;
  const volumeBottom = 354;
  const values = data.map(point => point.close);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = Math.max((high - low) * 0.12, high * 0.004, 0.01);
  const min = low - pad;
  const max = high + pad;
  const maxVolume = Math.max(...data.map(point => point.volume), 1);
  const x = (index: number) => left + (data.length <= 1 ? 0 : (index / (data.length - 1)) * (right - left));
  const y = (value: number) => bottom - ((value - min) / (max - min)) * (bottom - top);
  const points = data.map((point, index) => [x(index), y(point.close)] as const);
  const line = points.map(([px, py], index) => `${index === 0 ? "M" : "L"} ${px.toFixed(2)} ${py.toFixed(2)}`).join(" ");
  const area = `${line} L ${right} ${bottom} L ${left} ${bottom} Z`;
  const selected = activeIndex === null ? data[data.length - 1] : data[activeIndex];
  const selectedX = activeIndex === null ? right : x(activeIndex);
  const selectedY = selected ? y(selected.close) : bottom;
  const currencyFormat = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD", maximumFractionDigits: 2 }).format(value);
  const dateIndexes = Array.from(new Set([0, Math.floor((data.length - 1) / 3), Math.floor(2 * (data.length - 1) / 3), data.length - 1]));

  function handleMove(event: MouseEvent<SVGSVGElement>) {
    if (!svgRef.current || data.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relative = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    setActiveIndex(Math.round(relative * (data.length - 1)));
  }

  return (
    <div className="price-chart-wrap">
      <div className="chart-hover-readout">
        <div><span>{activeIndex === null ? "LATEST CLOSE" : formatDate(selected.date, true)}</span><strong>{currencyFormat(selected.close)}</strong></div>
        <div><span>SESSION VOLUME</span><strong>{formatCompact(selected.volume)}</strong></div>
        <div><span>TRADING DATE</span><strong>{formatDate(selected.date, true)}</strong></div>
      </div>
      <svg ref={svgRef} className="price-chart" viewBox="0 0 1000 380" role="img" aria-label="Historical closing price and daily volume chart" onMouseMove={handleMove} onMouseLeave={() => setActiveIndex(null)}>
        <defs>
          <linearGradient id="price-area-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#d8b15f" stopOpacity=".25" />
            <stop offset="100%" stopColor="#d8b15f" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map(step => {
          const value = max - (step / 4) * (max - min);
          const py = top + (step / 4) * (bottom - top);
          return <g key={step}><line x1={left} x2={right} y1={py} y2={py} stroke="#2b3c4b" strokeDasharray="3 7" /><text x="0" y={py + 4} fill="#8193a3" fontSize="12">{currencyFormat(value)}</text></g>;
        })}
        <path d={area} fill="url(#price-area-fill)" />
        <path d={line} fill="none" stroke="#d8b15f" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((point, index) => {
          const barWidth = Math.max(2, Math.min(7, (right - left) / data.length * 0.62));
          const barHeight = (point.volume / maxVolume) * (volumeBottom - volumeTop);
          return <rect key={point.date} x={x(index) - barWidth / 2} y={volumeBottom - barHeight} width={barWidth} height={barHeight} rx="1" fill={index > 0 && point.close >= data[index - 1].close ? "#49d5a2" : "#ff7184"} opacity=".62" />;
        })}
        <text x="0" y="292" fill="#8193a3" fontSize="11" letterSpacing="1.5">VOLUME</text>
        {dateIndexes.map(index => <text key={index} x={x(index)} y="375" fill="#8193a3" fontSize="12" textAnchor={index === 0 ? "start" : index === data.length - 1 ? "end" : "middle"}>{formatDate(data[index].date)}</text>)}
        {selected && <g pointerEvents="none"><line x1={selectedX} x2={selectedX} y1={top} y2={volumeBottom} stroke="#d8b15f" strokeDasharray="4 5" opacity=".8" /><circle cx={selectedX} cy={selectedY} r="7" fill="#0f1a24" stroke="#e8c879" strokeWidth="3" /></g>}
      </svg>
      <div className="chart-legend"><span><i className="legend-price" /> Closing price</span><span><i className="legend-volume" /> Daily volume</span><span>Source: {source || "Market data provider"}</span></div>
    </div>
  );
}

export default function Research() {
  const [symbol, setSymbol] = useState("AAPL.US");
  const [range, setRange] = useState("1y");
  const [history, setHistory] = useState<HistoryResponse | null>(null);
  const [company, setCompany] = useState<CompanyResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [companyQuery,setCompanyQuery]=useState("");
  const [equityResults,setEquityResults]=useState<EquityResult[]>([]);
  const [searchBusy,setSearchBusy]=useState(false);
  const [searchError,setSearchError]=useState("");
  const searchTimer=useRef<ReturnType<typeof setTimeout>|null>(null);

  const load = useCallback(async (nextSymbol = symbol, nextRange = range) => {
    const cleanSymbol = nextSymbol.trim().toUpperCase();
    if (!cleanSymbol) { setError("Enter a ticker symbol."); return; }
    setBusy(true);
    setError("");
    setActiveIndex(null);
    try {
      const response = await fetch(`/api/history?symbol=${encodeURIComponent(cleanSymbol)}&range=${nextRange}`);
      const result = await response.json() as HistoryResponse;
      if (!response.ok || result.error) throw new Error(result.error || `Historical data request failed (HTTP ${response.status}).`);
      if (!Array.isArray(result.data) || result.data.length === 0) throw new Error("No historical prices were returned for this instrument.");
      setHistory(result);
      try {
        const companyResponse = await fetch(`/api/company?symbol=${encodeURIComponent(cleanSymbol)}`);
        const companyResult = await companyResponse.json() as CompanyResponse;
        setCompany(companyResponse.ok && !companyResult.error ? companyResult : null);
      } catch {
        // Company fundamentals are optional; keep the historical price chart visible.
        setCompany(null);
      }
    } catch (reason) {
      setHistory(null);
      setCompany(null);
      setError(reason instanceof Error ? reason.message : "Unable to load research data.");
    } finally {
      setBusy(false);
    }
  }, [symbol, range]);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("symbol") || "AAPL.US";
    setSymbol(requested);
    setCompanyQuery(requested);
    void load(requested, "1y");
  }, []);

  function updateCompanyQuery(value:string) {
    setCompanyQuery(value);
    setSearchError("");
    if(searchTimer.current) clearTimeout(searchTimer.current);
    if(value.trim().length<2){setEquityResults([]);setSearchBusy(false);return;}
    searchTimer.current=setTimeout(async()=>{
      setSearchBusy(true);
      try{
        const response=await fetch("/api/stocks?action=search&q="+encodeURIComponent(value.trim()));
        const data=await response.json();
        if(!response.ok) throw new Error(data.error||"Company search failed.");
        setEquityResults(data.results||[]);
        if(!(data.results||[]).length)setSearchError("No matching equities. Try a ticker or a shorter company name.");
      }catch(error){setEquityResults([]);setSearchError(error instanceof Error?error.message:"Company search unavailable.");}
      finally{setSearchBusy(false);}
    },300);
  }
  function chooseEquity(item:EquityResult){
    setSymbol(item.symbol);
    setCompanyQuery(item.name);
    setEquityResults([]);
    setSearchError("");
    void load(item.symbol,range);
  }

  const stats = useMemo(() => {
    if (!history?.data?.length) return null;
    const data = history.data;
    const first = data[0].close;
    const latest = data[data.length - 1].close;
    const change = latest - first;
    return {
      latest,
      change,
      percent: first ? (change / first) * 100 : 0,
      high: Math.max(...data.map(point => point.close)),
      low: Math.min(...data.map(point => point.close)),
      volume: data[data.length - 1].volume,
      count: data.length,
    };
  }, [history]);

  const currency = company?.general?.CurrencyCode || "USD";
  const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(value);

  function chooseRange(nextRange: string) {
    setRange(nextRange);
    void load(symbol, nextRange);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(symbol, range);
  }

  return (
    <>
      <header className="page-header research-header">
        <div><div className="eyebrow">EQUITY INTELLIGENCE / HISTORICAL MARKET DATA</div><h1>Research</h1><p className="muted">Historical market performance, trading activity and company fundamentals.</p></div>
        <div className="research-source"><span className="source-live-dot" /> {history?.source ? history.source.toUpperCase()+" DATA" : "MARKET DATA"}</div>
      </header>

      <form className="card research-toolbar" onSubmit={submit}>
        <div className="research-company-search"><label><span>SEARCH COMPANY OR TICKER</span><input value={companyQuery} onChange={event=>updateCompanyQuery(event.target.value)} placeholder="NVIDIA, Apple, Google, NVDA…" autoComplete="off"/></label>{searchBusy&&<small>Searching equities…</small>}{searchError&&<small className="research-search-error">{searchError}</small>}{equityResults.length>0&&<div className="research-search-results">{equityResults.map(item=><button type="button" key={item.symbol} onClick={()=>chooseEquity(item)}><b>{item.name}</b><span>{item.symbol}{item.exchange?" · "+item.exchange:""}</span></button>)}</div>}</div>
        <label className="research-symbol-field"><span>INSTRUMENT / TICKER</span><input value={symbol} onChange={event => setSymbol(event.target.value.toUpperCase())} placeholder="AAPL.US" spellCheck={false} /></label>
        <div className="research-range-field"><span>HISTORICAL PERIOD</span><div className="research-range-tabs">{ranges.map(item => <button type="button" key={item.value} className={range === item.value ? "research-range active" : "research-range"} onClick={() => chooseRange(item.value)}>{item.label}</button>)}</div></div>
        <button className="button button-primary research-load" type="submit" disabled={busy}>{busy ? "Loading…" : "Load instrument"}</button>
      </form>

      {error && <div className="notice error-notice research-error"><strong>Market data unavailable</strong><span>{error}</span></div>}
      {busy && !history && <div className="card research-loading"><span className="loading-indicator" /> Retrieving historical market data…</div>}

      {history && stats && <>
        <section className="research-instrument-heading">
          <div><div className="eyebrow">INSTRUMENT PROFILE</div><h2>{company?.general?.Name || history.symbol}</h2><p>{history.symbol}{company?.general?.Exchange ? ` · ${company.general.Exchange}` : ""}{company?.general?.Sector ? ` · ${company.general.Sector}` : ""}</p></div>
          <div className="research-updated">LAST DATA POINT <strong>{formatDate(history.data[history.data.length - 1].date, true)}</strong></div>
        </section>

        <section className="research-stat-grid">
          <article className="stat-card research-primary-stat"><div className="stat-top">LATEST CLOSE <span className="tiny-tag">EOD</span></div><div className="stat-value">{money(stats.latest)}</div><div className="research-stat-caption">Latest available daily closing price</div></article>
          <article className="stat-card"><div className="stat-top">PERIOD CHANGE</div><div className={stats.change >= 0 ? "stat-value positive" : "stat-value negative"}>{stats.change >= 0 ? "+" : ""}{money(stats.change)}</div><div className={stats.percent >= 0 ? "research-stat-caption positive" : "research-stat-caption negative"}>{stats.percent >= 0 ? "+" : ""}{number(stats.percent)}% over selected period</div></article>
          <article className="stat-card"><div className="stat-top">PERIOD HIGH</div><div className="stat-value">{money(stats.high)}</div><div className="research-stat-caption">Highest daily close in range</div></article>
          <article className="stat-card"><div className="stat-top">PERIOD LOW</div><div className="stat-value">{money(stats.low)}</div><div className="research-stat-caption">Lowest daily close in range</div></article>
        </section>

        <article className="card research-chart-card">
          <div className="card-heading research-chart-heading"><div><h2>Price performance</h2><p>Daily closing price and traded volume · {history.data.length} sessions</p></div><span className="source-tag">ADJUSTED CLOSE</span></div>
          <PriceChart data={history.data} currency={currency} source={history.source} activeIndex={activeIndex} setActiveIndex={setActiveIndex} />
        </article>

        <section className="research-lower-grid">
          <article className="card research-volume-card"><div className="card-heading"><div><h2>Trading activity</h2><p>Most recent reported session</p></div></div><div className="research-volume-number">{formatCompact(stats.volume)}</div><div className="research-stat-caption">Shares traded on {formatDate(history.data[history.data.length - 1].date, true)}</div><div className="research-volume-meta"><span>Observations<strong>{number(stats.count, 0)}</strong></span><span>Data frequency<strong>Daily</strong></span><span>Provider<strong>EODHD</strong></span></div></article>
          <article className="card research-company-card"><div className="card-heading"><div><h2>Company intelligence</h2><p>Issuer profile and selected fundamentals</p></div></div>{company?.general ? <><div className="company-sector">{company.general.Sector || "Listed company"}{company.general.Industry ? ` / ${company.general.Industry}` : ""}</div><p>{company.general.Description || "No company description is available from the data provider."}</p><div className="company-fundamentals">{Object.entries(company.highlights || {}).slice(0, 6).map(([key, value]) => <div key={key}><span>{key.replace(/([A-Z])/g, " $1").replace(/TTM/g, "(TTM)")}</span><strong>{typeof value === "number" ? number(value) : String(value)}</strong></div>)}</div></> : <div className="research-company-unavailable">Historical prices are available. Company fundamentals are not available for this symbol or provider plan.</div>}</article>
        </section>
        <footer className="research-footnote">Prices are end-of-day observations, not live or intraday quotes. Period performance compares the first and latest available closes and excludes dividends.</footer>
      </>}
    </>
  );
}
