"use client";
import {useEffect,useState} from "react";
type Position={ticker:string;name:string;quantity:number;currentPrice:number;currentValue:number;totalCost:number;unrealizedProfitLoss:number;currency:string};
type SavedSnapshot={positions:Position[];capturedAt:string;environment?:string;currency?:string};
const STORAGE_KEY="wealthdashboard-trading212-snapshot-v1";
export default function Portfolio(){
 const [state,setState]=useState("Checking configuration…"),[positions,setPositions]=useState<Position[]>([]),[last,setLast]=useState("Never"),[error,setError]=useState(""),[retryAfter,setRetryAfter]=useState(0);
 async function sync(){
  setState("Synchronising…");setError("");setRetryAfter(0);
  try{
   const r=await fetch("/api/trading212",{method:"POST"});const d=await r.json();
   if(!r.ok||d.error){setRetryAfter(Number(d.retryAfter)||0);throw Error(d.error||"Sync failed");}
   if(!d.configured)throw Error(d.message||"Trading 212 API credentials are not configured in Vercel.");
   const nextPositions=Array.isArray(d.positions)?d.positions:[];
   const capturedAt=d.capturedAt||new Date().toISOString();
   const snapshot:SavedSnapshot={positions:nextPositions,capturedAt,environment:d.environment,currency:d.currency};
   try{localStorage.setItem(STORAGE_KEY,JSON.stringify(snapshot));}catch{setError("Browser storage is full. The latest sync is visible but could not be saved locally.");}
   setPositions(nextPositions);setLast(new Date(capturedAt).toLocaleString());
   setState("Connected · "+nextPositions.length+" positions"+(d.cached?" · cached":""));
  }catch(e:any){setState("Not connected");setError(e.message||"Trading 212 sync failed");}
 }
 useEffect(()=>{
  // Restore the last successful snapshot whenever this page is mounted again.
  try{
   const raw=localStorage.getItem(STORAGE_KEY);
   if(raw){const saved=JSON.parse(raw) as SavedSnapshot;if(Array.isArray(saved.positions)){setPositions(saved.positions);if(saved.capturedAt)setLast(new Date(saved.capturedAt).toLocaleString());setState("Restored · "+saved.positions.length+" saved positions");}}
  }catch{setError("The locally saved portfolio snapshot could not be read.");}
  fetch("/api/trading212").then(r=>r.json()).then(d=>{
   if(!d.configured)setState(d.message||"API credentials not configured");
   else if(d.rateLimited){setState("Rate limit cooldown");setRetryAfter(Number(d.retryAfter)||0);}
   else if(d.connected)setState("Connected · cached snapshot available");
   else setState(current=>current.startsWith("Restored")?current:"API configured · ready for manual sync");
  }).catch(()=>setState(current=>current.startsWith("Restored")?current:"Connection unavailable"));
 },[]);
 const total=positions.reduce((a,p)=>a+p.currentValue,0),pnl=positions.reduce((a,p)=>a+p.unrealizedProfitLoss,0);
 return <><header className="page-header"><div><div className="eyebrow">PERSONAL WORKSPACE</div><h1>Portfolio</h1><p className="muted">Broker-connected holdings and account snapshots.</p></div><div className="header-actions"><span className="muted small">Last sync: {last}</span><button className="button button-primary" onClick={sync}>↻ Sync Trading 212</button></div></header><div className="notice"><b>Read-only connection.</b> Trading 212 credentials remain server-side. This connection can read your account and positions; it cannot place orders or move money. Your last successful snapshot is now saved in this browser and restored when you return to this page.</div>{error&&<div className="notice error-notice">{error}{retryAfter>0?" Please wait for the cooldown to expire before syncing again.":error.toLowerCase().includes("credentials")?" Check TRADING212_API_KEY and TRADING212_API_SECRET in Vercel.":""}</div>}
 <div className="stat-grid three"><article className="stat-card"><div className="stat-top">ACCOUNT VALUE</div><div className="stat-value">{total.toLocaleString("en-GB",{style:"currency",currency:"EUR"})}</div><div className="muted small">From latest saved API snapshot</div></article><article className="stat-card"><div className="stat-top">UNREALISED P/L</div><div className={"stat-value "+(pnl>=0?"positive":"negative")}>{pnl.toLocaleString("en-GB",{style:"currency",currency:"EUR"})}</div><div className="muted small">Open positions</div></article><article className="stat-card"><div className="stat-top">POSITIONS</div><div className="stat-value">{positions.length}</div><div className="muted small">{state}</div></article></div>
 <article className="card"><div className="card-heading"><div><h2>Open positions</h2><p>Latest account snapshot from Trading 212</p></div></div><div className="table-scroll"><table><thead><tr><th>INSTRUMENT</th><th>QUANTITY</th><th>PRICE</th><th>VALUE</th><th>COST BASIS</th><th>UNREALISED P/L</th></tr></thead><tbody>{positions.map((p,i)=><tr key={p.ticker+"-"+i}><td><b>{p.ticker}</b><small>{p.name}</small></td><td>{p.quantity}</td><td>{p.currentPrice.toFixed(2)} {p.currency}</td><td>{p.currentValue.toFixed(2)} {p.currency}</td><td>{p.totalCost.toFixed(2)} {p.currency}</td><td className={p.unrealizedProfitLoss>=0?"positive":"negative"}>{p.unrealizedProfitLoss.toFixed(2)} {p.currency}</td></tr>)}{!positions.length&&<tr><td colSpan={6} className="empty-cell">No saved positions yet. Use Sync Trading 212 to fetch your latest read-only account snapshot, or open the classic portfolio workspace for existing local CSV/import data.</td></tr>}</tbody></table></div><div className="card-footer"><a href="/portfolio.html">Open classic portfolio workspace ↗</a><span>Classic CSV imports and browser-stored portfolio history remain in that workspace.</span></div></article></>
}
