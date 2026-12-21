"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
type Position={ticker:string;name:string;quantity:number;currentPrice:number;currentValue:number;totalCost:number;unrealizedProfitLoss:number;currency:string};
type Point={date:string;value:number;profitLoss?:number;invested?:number};
const eur=(n:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(n);
function TrendChart({points}:{points:Point[]}){
 const ranges=[{label:"1D",days:1},{label:"1W",days:7},{label:"1M",days:30},{label:"3M",days:90},{label:"6M",days:180},{label:"1Y",days:365},{label:"3Y",days:1095},{label:"5Y",days:1825},{label:"ALL",days:0}];
 const [range,setRange]=useState("ALL");
 const [hoverIndex,setHoverIndex]=useState<number|null>(null);
 const [pinnedIndex,setPinnedIndex]=useState<number|null>(null);
 const visible=useMemo(()=>{
  const sorted=[...points].sort((a,b)=>a.date.localeCompare(b.date));
  const selected=ranges.find(r=>r.label===range);
  if(!selected||selected.days===0||!sorted.length)return sorted;
  const cutoff=new Date();cutoff.setDate(cutoff.getDate()-selected.days);
  const filtered=sorted.filter(p=>new Date(p.date+"T23:59:59").getTime()>=cutoff.getTime());
  return filtered.length?filtered:sorted.slice(-1);
 },[points,range]);
 const activeIndex=pinnedIndex??hoverIndex;
 const active=activeIndex===null?null:visible[activeIndex]??null;
 const periodStart=visible[0]??null;
 const periodEnd=visible[visible.length-1]??null;
 const periodChange=periodStart&&periodEnd&&visible.length>1&&Number.isFinite(periodStart.profitLoss)&&Number.isFinite(periodEnd.profitLoss)?periodEnd.profitLoss!-periodStart.profitLoss!:null;
 const periodPercent=periodChange!==null&&periodStart&&Number.isFinite(periodStart.invested)&&periodStart.invested!>0?periodChange/periodStart.invested!*100:null;
 const periodColor=periodChange===null?"var(--muted)":periodChange>=0?"#35c98a":"#ff6878";
 const signedEur=periodChange===null?"—":(periodChange>0?"+":"")+eur(periodChange);
 const signedPercent=periodPercent===null?"—":(periodPercent>0?"+":"")+periodPercent.toFixed(2)+"%";
 if(!points.length)return <div className="portfolio-chart-empty">A portfolio history chart will appear after your first saved snapshot.</div>;
 const values=visible.map(p=>p.value),min=Math.min(...values),max=Math.max(...values),span=Math.max(1,max-min),w=900,h=250,pad=30;
 const xy=visible.map((p,i)=>[pad+(visible.length===1?0:i/(visible.length-1))*(w-pad*2),h-pad-((p.value-min)/span)*(h-pad*2)]);
 const path=xy.map(([x,y],i)=>(i?"L":"M")+x.toFixed(1)+","+y.toFixed(1)).join(" ");
 const area=path+" L "+xy[xy.length-1][0]+" "+(h-pad)+" L "+xy[0][0]+" "+(h-pad)+" Z";
 const chooseAt=(event:{currentTarget:SVGSVGElement;clientX:number},pin:boolean)=>{
  const rect=event.currentTarget.getBoundingClientRect();
  const x=(event.clientX-rect.left)/rect.width*w;
  let nearest=0,best=Infinity;
  xy.forEach(([px],i)=>{const distance=Math.abs(px-x);if(distance<best){best=distance;nearest=i;}});
  if(pin)setPinnedIndex(nearest);else setHoverIndex(nearest);
 };
 const activeX=activeIndex===null?null:xy[activeIndex]?.[0];
 const tooltipLeft=activeIndex===null?50:Math.max(8,Math.min(92,xy[activeIndex][0]/w*100));
 return <div className="portfolio-trend">
  <div className="portfolio-chart-toolbar"><div className="portfolio-chart-range" role="group" aria-label="Chart time range">{ranges.map(r=><button type="button" key={r.label} className={range===r.label?"active":""} onClick={()=>{setRange(r.label);setPinnedIndex(null);setHoverIndex(null);}}>{r.label}</button>)}</div><div className="portfolio-chart-summary"><div className="portfolio-chart-period-result" style={{color:periodColor}}><span>{range} Trading 212 P/L</span><strong>{signedPercent}</strong><small>{signedEur}{periodStart&&periodEnd&&visible.length>1?" · "+periodStart.date+" – "+periodEnd.date:" · broker P/L history unavailable"}</small></div><span className="portfolio-chart-count">{visible.length} / {points.length} snapshots</span></div></div>
  <div className="portfolio-chart-plot">
   <div className="portfolio-chart-labels"><span>{eur(min)}</span><span>{eur(max)}</span></div>
   <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Interactive portfolio equity history. Hover or click the chart to inspect the portfolio value at each date." onPointerMove={e=>chooseAt(e,false)} onPointerLeave={()=>setHoverIndex(null)} onClick={e=>chooseAt(e,true)} onKeyDown={e=>{if(e.key==="Escape")setPinnedIndex(null);if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();const next=Math.max(0,Math.min(visible.length-1,(activeIndex??visible.length-1)+(e.key==="ArrowLeft"?-1:1)));setPinnedIndex(next);}}} tabIndex={0} className="portfolio-chart-interactive">
    <defs><linearGradient id="portfolio-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#56b8f5" stopOpacity=".3"/><stop offset="100%" stopColor="#56b8f5" stopOpacity="0"/></linearGradient></defs>
    {[0,1,2,3].map(i=><line key={i} x1={pad} x2={w-pad} y1={pad+i*(h-pad*2)/3} y2={pad+i*(h-pad*2)/3} stroke="var(--line)" strokeDasharray="4 6"/> )}
    <path d={area} fill="url(#portfolio-fill)"/><path d={path} fill="none" stroke="#56b8f5" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
    {xy.map(([x,y],i)=><circle key={visible[i].date+"-"+i} cx={x} cy={y} r={activeIndex===i?7:3} fill="#56b8f5" stroke="var(--panel)" strokeWidth="2" opacity={activeIndex===null||activeIndex===i?1:.45}/>)}
    {activeX!==null&&<line x1={activeX} x2={activeX} y1={pad} y2={h-pad} stroke="#9acff1" strokeDasharray="4 5" strokeWidth="1.5"/>}
    <rect x={pad} y={pad} width={w-pad*2} height={h-pad*2} fill="transparent" pointerEvents="all"/>
   </svg>
   {active&&<div className="portfolio-chart-tooltip" style={{left:tooltipLeft+"%"}}><span>{active.date}</span><b>{eur(active.value)}</b><small>{typeof active.profitLoss === "number" && Number.isFinite(active.profitLoss)?"Trading 212 P/L: "+eur(active.profitLoss):"Equity value · broker P/L not recorded yet"}</small></div>}
  </div>
  <div className="portfolio-chart-dates"><span>{visible[0].date}</span><span>{visible[visible.length-1].date}</span></div>
  <div className="portfolio-chart-hint">{pinnedIndex!==null?"Point selected · click another point or press Esc to clear":"Hover over or click anywhere on the chart to inspect your total portfolio equity."}</div>
 </div>;
}
export default function Portfolio(){
 const [state,setState]=useState("Checking configuration…"),[positions,setPositions]=useState<Position[]>([]),[last,setLast]=useState("Never"),[error,setError]=useState(""),[retryAfter,setRetryAfter]=useState(0),[savedValue,setSavedValue]=useState(0),[legacyCost,setLegacyCost]=useState(0),[history,setHistory]=useState<Point[]>([]),[source,setSource]=useState("No portfolio snapshot"),[selectedHolding,setSelectedHolding]=useState<Position|null>(null);
 const loadCloud=useCallback(async()=>{
  const response=await fetch("/api/portfolio-data",{cache:"no-store"});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Cloud portfolio unavailable");
  const next=Array.isArray(data.positions)?data.positions:[];
  setPositions(next);
  setSavedValue(Number(data.totalValue)||next.reduce((sum:number,p:any)=>sum+(Number(p.currentValue)||0),0));
  setLegacyCost(Array.isArray(data.assets)?data.assets.reduce((sum:number,a:any)=>sum+(Number(a.totalCost)||0),0):0);
  setHistory(Array.isArray(data.history)?data.history:[]);
  setSource(data.source||"Neon cloud database");
  setLast(data.capturedAt?new Date(data.capturedAt).toLocaleString():"Imported cloud data");
  setState("Cloud connected · "+next.length+" positions");
 },[]);
 async function sync(){
  setState("Synchronising…");setError("");setRetryAfter(0);
  try{
   const response=await fetch("/api/trading212",{method:"POST"});
   const data=await response.json();
   if(!response.ok||data.error){setRetryAfter(Number(data.retryAfter)||0);throw new Error(data.error||"Trading 212 sync failed");}
   if(!data.configured)throw new Error(data.message||"Trading 212 API credentials are not configured.");
   const capturedAt=data.capturedAt||new Date().toISOString();
   const positions=Array.isArray(data.positions)?data.positions:[];
   const totalValue=Number(data.totalValue)||positions.reduce((sum:number,p:any)=>sum+(Number(p.currentValue)||0),0);
   const saved=await fetch("/api/portfolio-data",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({positions,capturedAt,totalValue,environment:data.environment,currency:data.currency||"EUR"})});
   const savedData=await saved.json();
   if(!saved.ok)throw new Error(savedData.error||"Snapshot could not be saved to Neon.");
   await loadCloud();
   setState("Cloud connected · "+savedData.positionCount+" positions saved");
  }catch(e:any){setState("Not connected");setError(e.message||"Trading 212 sync failed");}
 }
 useEffect(()=>{
  loadCloud().catch((e:any)=>{setState("Cloud unavailable");setError(e.message||"Portfolio could not be loaded from Neon.");});
  fetch("/api/trading212").then(r=>r.json()).then(d=>{if(!d.configured)setState(d.message||"API credentials not configured");else if(d.rateLimited){setState("Rate limit cooldown");setRetryAfter(Number(d.retryAfter)||0);}else if(d.connected)setState("Trading 212 API connected · cloud data loaded");else setState(current=>current.startsWith("Cloud connected")?current:"API configured · ready for manual sync");}).catch(()=>{});
 },[loadCloud]);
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
