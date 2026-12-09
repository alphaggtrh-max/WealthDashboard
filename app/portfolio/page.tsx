"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
type Position={ticker:string;name:string;quantity:number;currentPrice:number;currentValue:number;totalCost:number;unrealizedProfitLoss:number;currency:string};
type SavedSnapshot={positions:Position[];capturedAt:string;environment?:string;currency?:string;totalValue?:number};
type LegacyState={assets?:any[];snapshots?:any[];deposits?:any[];cashBasisAdjustments?:any[]};
type Point={date:string;value:number};
const STORAGE_KEY="wealthdashboard-trading212-snapshot-v1",HISTORY_KEY="wealthdashboard-portfolio-history-v1",VALUE_KEY="wealthdashboard-portfolio-value-v1",LEGACY_KEY="portfolio-tracker-v1";
const eur=(n:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(n);
function readLegacy(){try{return JSON.parse(localStorage.getItem(LEGACY_KEY)||"null") as LegacyState|null}catch{return null}}
function legacySummary(state:LegacyState|null){
 if(!state||!Array.isArray(state.assets)||!Array.isArray(state.snapshots)||!state.snapshots.length)return {positions:[] as Position[],value:0,cost:0,history:[] as Point[]};
 const snaps=state.snapshots.slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 const latest=snaps[snaps.length-1],values=latest.values||{};
 const positions=state.assets.map(a=>{const value=Number(values[a.id])||0;const cost=(state.deposits||[]).filter(d=>d.assetId===a.id).reduce((s,d)=>s+(Number(d.amount)||0),0);return {ticker:String(a.ticker||a.isin||a.name||""),name:String(a.name||a.ticker||"Position"),quantity:Number(a.units)||0,currentPrice:Number(a.lastPrice)||0,currentValue:value,totalCost:cost,unrealizedProfitLoss:value-cost,currency:String(a.currency||"EUR")};}).filter(p=>p.currentValue>0);
 const history=snaps.map(s=>({date:String(s.date),value:Object.values(s.values||{}).reduce<number>((n,v)=>n+(Number(v)||0),0)+(Number(s.cash)||0)})).filter(p=>p.value>0);
 const value=history.at(-1)?.value||0;
 const cost=(state.deposits||[]).reduce((s,d)=>s+(Number(d.amount)||0),0)+(state.cashBasisAdjustments||[]).reduce((s,x)=>s+(Number(x.contribution??x.basis)||0),0);
 return {positions,value,cost,history};
}
function TrendChart({points}:{points:Point[]}){
 if(!points.length)return <div className="portfolio-chart-empty">A portfolio history chart will appear after your first saved snapshot.</div>;
 const values=points.map(p=>p.value),min=Math.min(...values),max=Math.max(...values),span=Math.max(1,max-min),w=900,h=230,pad=24;
 const xy=points.map((p,i)=>[pad+(points.length===1?0:i/(points.length-1))*(w-pad*2),h-pad-((p.value-min)/span)*(h-pad*2)]);
 const path=xy.map(([x,y],i)=>(i?"L":"M")+x.toFixed(1)+","+y.toFixed(1)).join(" ");
 const area=path+" L "+xy[xy.length-1][0]+" "+(h-pad)+" L "+xy[0][0]+" "+(h-pad)+" Z";
 return <div className="portfolio-trend"><div className="portfolio-chart-labels"><span>{eur(min)}</span><span>{eur(max)}</span></div><svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Portfolio value over time"><defs><linearGradient id="portfolio-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#56b8f5" stopOpacity=".3"/><stop offset="100%" stopColor="#56b8f5" stopOpacity="0"/></linearGradient></defs>{[0,1,2,3].map(i=><line key={i} x1={pad} x2={w-pad} y1={pad+i*(h-pad*2)/3} y2={pad+i*(h-pad*2)/3} stroke="var(--line)" strokeDasharray="4 6"/>)}<path d={area} fill="url(#portfolio-fill)"/><path d={path} fill="none" stroke="#56b8f5" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{xy.length>0&&<circle cx={xy[xy.length-1][0]} cy={xy[xy.length-1][1]} r="5" fill="#56b8f5" stroke="var(--panel)" strokeWidth="3"/>}</svg><div className="portfolio-chart-dates"><span>{points[0].date}</span><span>{points[points.length-1].date}</span></div></div>;
}
export default function Portfolio(){
 const [state,setState]=useState("Checking configuration…"),[positions,setPositions]=useState<Position[]>([]),[last,setLast]=useState("Never"),[error,setError]=useState(""),[retryAfter,setRetryAfter]=useState(0),[savedValue,setSavedValue]=useState(0),[legacyCost,setLegacyCost]=useState(0),[history,setHistory]=useState<Point[]>([]),[source,setSource]=useState("No portfolio snapshot"),[selectedHolding,setSelectedHolding]=useState<Position|null>(null);
 const saveValue=useCallback((value:number,capturedAt:string,currency="EUR")=>{if(!(value>0))return;const payload={value,capturedAt,currency};try{localStorage.setItem(VALUE_KEY,JSON.stringify(payload));setSavedValue(value);}catch{}},[]);
 const loadLocal=useCallback(()=>{
  let saved:SavedSnapshot|null=null;try{const raw=localStorage.getItem(STORAGE_KEY);if(raw)saved=JSON.parse(raw) as SavedSnapshot}catch{}
  const legacy=legacySummary(readLegacy());setLegacyCost(legacy.cost);
  let savedHistory:Point[]=[];try{const rawHistory=JSON.parse(localStorage.getItem(HISTORY_KEY)||"[]");if(Array.isArray(rawHistory))savedHistory=rawHistory.filter((x:any)=>x&&x.date&&Number.isFinite(Number(x.value))).map((x:any)=>({date:String(x.date),value:Number(x.value)}));}catch{}
  if(saved&&Array.isArray(saved.positions)&&(saved.positions.length||Number(saved.totalValue)>0)){
   setPositions(saved.positions);setLast(saved.capturedAt?new Date(saved.capturedAt).toLocaleString():"Never");
   const sum=saved.positions.reduce((s,p)=>s+(Number(p.currentValue)||0),0),value=Number(saved.totalValue)||sum;
   const cash=Math.max(0,value-sum);
   setHistory(()=>{const byDate=new Map<string,Point>();[...legacy.history,...savedHistory].forEach(point=>byDate.set(point.date,point));const date=(saved?.capturedAt||new Date().toISOString()).slice(0,10);byDate.set(date,{date,value});const next=[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));try{localStorage.setItem(HISTORY_KEY,JSON.stringify(next));}catch{}return next;});
   setSource("Trading 212 snapshot");saveValue(value,saved.capturedAt||new Date().toISOString(),saved.currency||"EUR");
   if(cash>0)setPositions(saved.positions.map(p=>p));
  }else if(legacy.positions.length){
   setPositions(legacy.positions);setLast("Legacy portfolio snapshot");setHistory(()=>{const byDate=new Map<string,Point>();[...legacy.history,...savedHistory].forEach(point=>byDate.set(point.date,point));const next=[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));return next;});setSource("Classic portfolio tracker");saveValue(legacy.value,legacy.history.at(-1)?.date||new Date().toISOString(),"EUR");
  }else{
   setPositions([]);setHistory(savedHistory);setSource("No portfolio snapshot");
   try{const raw=localStorage.getItem(VALUE_KEY);if(raw)setSavedValue(Number(JSON.parse(raw).value)||0)}catch{}
  }
 },[saveValue]);
 async function sync(){
  setState("Synchronising…");setError("");setRetryAfter(0);
  try{
   const r=await fetch("/api/trading212",{method:"POST"});const d=await r.json();
   if(!r.ok||d.error){setRetryAfter(Number(d.retryAfter)||0);throw Error(d.error||"Sync failed");}
   if(!d.configured)throw Error(d.message||"Trading 212 API credentials are not configured in Vercel.");
   const nextPositions=Array.isArray(d.positions)?d.positions:[];
   const capturedAt=d.capturedAt||new Date().toISOString(),sum=nextPositions.reduce((s:number,p:any)=>s+(Number(p.currentValue)||0),0);
   const snapshot:SavedSnapshot={positions:nextPositions,capturedAt,environment:d.environment,currency:d.currency,totalValue:Number(d.totalValue)||sum};
   try{localStorage.setItem(STORAGE_KEY,JSON.stringify(snapshot));}catch{setError("Browser storage is full. The latest sync is visible but could not be saved locally.");}
   setPositions(nextPositions);setLast(new Date(capturedAt).toLocaleString());setSource("Trading 212");saveValue(snapshot.totalValue||sum,capturedAt,d.currency||"EUR");
   setHistory(prev=>{const next=[...prev.filter(p=>p.date!==capturedAt.slice(0,10)),{date:capturedAt.slice(0,10),value:snapshot.totalValue||sum}].sort((a,b)=>a.date.localeCompare(b.date));try{localStorage.setItem(HISTORY_KEY,JSON.stringify(next));}catch{}return next;});
   setState("Connected · "+nextPositions.length+" positions"+(d.cached?" · cached":""));
  }catch(e:any){setState("Not connected");setError(e.message||"Trading 212 sync failed");}
 }
 useEffect(()=>{loadLocal();fetch("/api/trading212").then(r=>r.json()).then(d=>{if(!d.configured)setState(d.message||"API credentials not configured");else if(d.rateLimited){setState("Rate limit cooldown");setRetryAfter(Number(d.retryAfter)||0);}else if(d.connected)setState("Connected · cached snapshot available");else setState(current=>current.startsWith("Restored")?current:"API configured · ready for manual sync");}).catch(()=>setState(current=>current.startsWith("Restored")?current:"Connection unavailable"));const onStorage=(e:StorageEvent)=>{if(e.key===STORAGE_KEY||e.key===LEGACY_KEY)loadLocal()};window.addEventListener("storage",onStorage);window.addEventListener("focus",loadLocal);return()=>{window.removeEventListener("storage",onStorage);window.removeEventListener("focus",loadLocal)}},[loadLocal]);
 const total=useMemo(()=>{const sum=positions.reduce((a,p)=>a+(Number(p.currentValue)||0),0);return savedValue>0?savedValue:sum},[positions,savedValue]);
 const invested=positions.reduce((a,p)=>a+(Number(p.totalCost)||0),0),pnl=positions.reduce((a,p)=>a+(Number(p.unrealizedProfitLoss)||0),0),returnPct=invested?pnl/invested*100:0;
 const allocation=positions.filter(p=>p.currentValue>0).sort((a,b)=>b.currentValue-a.currentValue),sumPositions=allocation.reduce((s,p)=>s+p.currentValue,0),cash=Math.max(0,total-sumPositions);
 const colors=["#56b8f5","#d8b15f","#49d5a2","#a78bfa","#ff7184","#e88b55","#6fc5bc","#9ba8b5"];
 function Donut({items,total,cash,onSelect}:{items:Position[];total:number;cash:number;onSelect:(p:Position)=>void}){
  const radius=72,circumference=2*Math.PI*radius;
  let offset=0;
  return <svg className="portfolio-donut-svg" viewBox="0 0 180 180" role="group" aria-label="Clickable portfolio asset allocation">
   <circle cx="90" cy="90" r={radius} fill="none" stroke="var(--line)" strokeWidth="24"/>
   {items.map((p,i)=>{const length=total>0?Math.max(0,p.currentValue/total*circumference):0;const start=offset;offset+=length;return <circle key={p.ticker+"-"+i} cx="90" cy="90" r={radius} fill="none" stroke={colors[i%colors.length]} strokeWidth="24" strokeDasharray={Math.max(0,length-1)+" "+circumference} strokeDashoffset={-start} transform="rotate(-90 90 90)" className="portfolio-donut-segment" role="button" tabIndex={0} aria-label={"Open "+p.name} onClick={()=>onSelect(p)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect(p)}}}><title>{p.name}: {eur(p.currentValue)}</title></circle>})}
   {cash>0&&total>0&&<circle cx="90" cy="90" r={radius} fill="none" stroke="#657789" strokeWidth="24" strokeDasharray={Math.max(0,cash/total*circumference-1)+" "+circumference} strokeDashoffset={-offset} transform="rotate(-90 90 90)"><title>Cash / other: {eur(cash)}</title></circle>}
   <text x="90" y="87" textAnchor="middle" className="portfolio-donut-total">{eur(total)}</text><text x="90" y="104" textAnchor="middle" className="portfolio-donut-subtitle">PORTFOLIO</text>
  </svg>;
 }
 let cursor=0;const segments=allocation.map((p,i)=>{const start=cursor;cursor+=(total>0?p.currentValue/total:p.currentValue/(sumPositions||1))*100;return `${colors[i%colors.length]} ${start}% ${cursor}%`});if(cash>0&&total>0){const start=cursor;cursor+=cash/total*100;segments.push(`#657789 ${start}% ${cursor}%`)}
 const cost=invested||legacyCost,estimatedGain=invested?pnl:total-cost;
 return <><header className="page-header"><div><div className="eyebrow">PERSONAL WORKSPACE / PORTFOLIO ANALYTICS</div><h1>Portfolio</h1><p className="muted">Account overview, performance, allocation and holdings analysis.</p></div><div className="header-actions"><span className="muted small">Last sync: {last}</span><button className="button button-primary" onClick={sync}>↻ Sync Trading 212</button></div></header>
 <div className="notice"><b>Read-only connection.</b> Trading 212 credentials remain server-side. The dashboard also reads the classic portfolio tracker's saved snapshots and CSV-imported holdings from this browser.</div>{error&&<div className="notice error-notice">{error}{retryAfter>0?" Please wait for the cooldown to expire before syncing again.":error.toLowerCase().includes("credentials")?" Check TRADING212_API_KEY and TRADING212_API_SECRET in Vercel.":""}</div>}
 <section className="portfolio-kpis"><article className="stat-card"><div className="stat-top">TOTAL PORTFOLIO VALUE</div><div className="stat-value">{eur(total)}</div><div className="muted small">{source}</div></article><article className="stat-card"><div className="stat-top">INVESTED / COST BASIS</div><div className="stat-value">{eur(cost)}</div><div className="muted small">Recorded cost basis where available</div></article><article className="stat-card"><div className="stat-top">UNREALISED / ESTIMATED P&L</div><div className={"stat-value "+(estimatedGain>=0?"positive":"negative")}>{eur(estimatedGain)}</div><div className="muted small">{returnPct.toFixed(2)}% on broker cost basis</div></article><article className="stat-card"><div className="stat-top">OPEN POSITIONS</div><div className="stat-value">{positions.length}</div><div className="muted small">{state}</div></article></section>
 <section className="portfolio-dashboard-grid"><article className="card portfolio-wide"><div className="card-heading"><div><h2>Portfolio performance</h2><p>Saved portfolio value snapshots over time</p></div><span className="source-tag">{history.length} SNAPSHOTS</span></div><TrendChart points={history}/></article>
 <article className="card"><div className="card-heading"><div><h2>Asset allocation</h2><p>Current market value by holding</p></div></div>{allocation.length||cash>0?<><div className="portfolio-allocation"><Donut items={allocation} total={total} cash={cash} onSelect={setSelectedHolding}/><div className="portfolio-legend">{allocation.slice(0,5).map((p,i)=><button type="button" key={p.ticker+"-"+i} onClick={()=>setSelectedHolding(p)} className={"portfolio-legend-item"+(selectedHolding?.ticker===p.ticker?" selected":"")}><i style={{background:colors[i%colors.length]}}/><span>{p.name}</span><b>{total?(p.currentValue/total*100).toFixed(1):"0.0"}%</b></button>)}{allocation.length>5&&<div className="portfolio-legend-item cash-legend"><i style={{background:"#8b98a5"}}/><span>Other positions ({allocation.length-5})</span><b>{(allocation.slice(5).reduce((s,p)=>s+p.currentValue,0)/Math.max(1,total)*100).toFixed(1)}%</b></div>}{cash>0&&<div className="portfolio-legend-item cash-legend"><i style={{background:"#657789"}}/><span>Cash / other</span><b>{(cash/total*100).toFixed(1)}%</b></div>}</div></div>{selectedHolding&&<div className="portfolio-holding-detail"><div><span>SELECTED HOLDING</span><b>{selectedHolding.name}</b><small>{selectedHolding.ticker} · {selectedHolding.quantity.toLocaleString("de-DE",{maximumFractionDigits:6})} units</small></div><strong>{eur(selectedHolding.currentValue)}</strong><a href={"/research?symbol="+encodeURIComponent(selectedHolding.ticker)}>Open equity research ↗</a><button type="button" onClick={()=>setSelectedHolding(null)} aria-label="Close holding details">×</button></div>}</>:<div className="portfolio-chart-empty">Connect Trading 212 or import holdings in the classic portfolio workspace to see allocation.</div>}</article></section>
 <article className="card largest-positions-card"><div className="card-heading"><div><h2>Largest positions</h2><p>Your five largest holdings by current market value</p></div><a href="/portfolio.html" className="text-link">Full portfolio workspace ↗</a></div>{allocation.length?<div className="largest-position-list">{allocation.slice(0,5).map((p,i)=><a className="largest-position-row" key={p.ticker+"-"+i} href={"/research?symbol="+encodeURIComponent(p.ticker)}><span className="largest-position-rank">{i+1}</span><span className="largest-position-name"><b>{p.name}</b><small>{p.ticker} · {p.quantity.toLocaleString("de-DE",{maximumFractionDigits:4})} units</small></span><span className="largest-position-value"><b>{eur(p.currentValue)}</b><small>{total?(p.currentValue/total*100).toFixed(1):"0.0"}% of portfolio</small></span><span className={"largest-position-pnl "+(p.unrealizedProfitLoss>=0?"positive":"negative")}>{eur(p.unrealizedProfitLoss)}</span></a>)}</div>:<div className="portfolio-chart-empty">No holdings snapshot found yet.</div>}<div className="card-footer"><span>Portfolio value remains synced with the calculator.</span><a href="/calculator">Open investment calculator ↗</a></div></article>
 <div className="portfolio-calculator-sync"><span>Current portfolio value available to the calculator</span><b>{eur(total)}</b><a href="/calculator">Use in calculator →</a></div></>;
}
