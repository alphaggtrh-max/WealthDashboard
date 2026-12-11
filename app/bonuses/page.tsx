"use client";
import {useEffect,useMemo,useState} from "react";

type Entry={id:string;type:string;date:string;title:string;amount:number;category?:string;note?:string};
const eur=(n:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(n);
export default function Bonuses(){
 const [entries,setEntries]=useState<Entry[]>([]);
 const [period,setPeriod]=useState("all");
 const [error,setError]=useState("");
 useEffect(()=>{
  let cancelled=false;
  fetch("/api/cashflow-data",{cache:"no-store"}).then(async response=>{
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||"Cloud ledger unavailable");
   if(!cancelled)setEntries(Array.isArray(data.entries)?data.entries:[]);
  }).catch(reason=>{if(!cancelled)setError(reason instanceof Error?reason.message:"Could not load cloud ledger.");});
  return()=>{cancelled=true};
 },[]);
 const bonuses=useMemo(()=>entries.filter(x=>x.type==="income"&&/bonus/i.test(x.title||"")).filter(x=>period==="all"||x.date?.startsWith(period)).sort((a,b)=>(b.date||"").localeCompare(a.date||"")),[entries,period]);
 const total=bonuses.reduce((sum,x)=>sum+Number(x.amount||0),0);
 const months=useMemo(()=>{const grouped=new Map<string,number>();bonuses.forEach(x=>{const key=(x.date||"").slice(0,7)||"Unknown date";grouped.set(key,(grouped.get(key)||0)+Number(x.amount||0))});return [...grouped].sort((a,b)=>b[0].localeCompare(a[0]))},[bonuses]);
 const years=[...new Set(entries.filter(x=>x.type==="income"&&/bonus/i.test(x.title||"")).map(x=>x.date?.slice(0,4)).filter(Boolean))].sort().reverse();
 return <main className="bonus-page">
  <header className="page-header"><div><div className="eyebrow">PERSONAL FINANCE / EXTRA INCOME</div><h1>Bonus Tracker</h1><p className="muted">Automatically totals every income transaction whose name contains “Bonus”.</p></div><label className="month-picker">PERIOD<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">All time</option>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label></header>
  {error&&<div className="notice error-notice" role="alert">Cloud storage: {error}</div>}
  <section className="bonus-summary card"><div><span className="eyebrow">TOTAL BONUSES EARNED</span><strong>{eur(total)}</strong><small>{period==="all"?"Across all recorded years": "Recorded in "+period}</small></div><div className="bonus-summary-count"><b>{bonuses.length}</b><span>bonus payments</span></div></section>
  <section className="card bonus-transactions"><div className="card-heading"><div><h2>Bonus income</h2><p>Matched automatically from your Cash Flow & Budget ledger.</p></div><span className="bonus-count">{bonuses.length} entries</span></div>
   {bonuses.length?<div className="table-scroll"><table><thead><tr><th>DATE</th><th>NAME</th><th>CATEGORY</th><th>AMOUNT</th></tr></thead><tbody>{bonuses.map(x=><tr key={x.id}><td>{x.date?new Date(x.date+"T12:00:00").toLocaleDateString("de-DE"):"—"}</td><td><b>{x.title}</b></td><td>{x.category||"—"}</td><td className="positive"><b>+{eur(Number(x.amount||0))}</b></td></tr>)}</tbody><tfoot><tr><th colSpan={3}>TOTAL</th><th className="positive">{eur(total)}</th></tr></tfoot></table></div>:<div className="cashflow-empty">No bonus income found. Add an income item in Cash Flow & Budget with “Bonus” in its name (for example, “Christmas Bonus”) and it will appear here automatically.</div>}
  </section>
  <section className="card bonus-monthly"><div className="card-heading"><div><h2>Bonuses by month</h2><p>Monthly totals for the selected period.</p></div></div>{months.length?<div className="bonus-month-list">{months.map(([month,amount])=><div key={month}><span>{month==="Unknown date"?"Unknown date":new Date(month+"-01T12:00:00").toLocaleDateString("en-GB",{month:"long",year:"numeric"})}</span><b>{eur(amount)}</b></div>)}</div>:<p className="muted small">Monthly totals will appear once bonus income is recorded.</p>}</section>
 </main>;
}
