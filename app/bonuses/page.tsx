"use client";
import {useEffect,useMemo,useState} from "react";

type Entry={id:string;type:string;date:string;title:string;amount:number;category?:string;note?:string};
const eur=(n:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(n);
const isBonus=(x:Entry)=>x.type==="income"&&/bonus/i.test(x.title||"");
const isTradeCfd=(x:Entry)=>x.type==="income"&&/\b(?:trade|cfd)\b/i.test([x.title,x.category,x.note].filter(Boolean).join(" "));
const inPeriod=(x:Entry,period:string)=>period==="all"||x.date?.startsWith(period);
const monthlyTotals=(items:Entry[])=>{const grouped=new Map<string,number>();items.forEach(x=>{const key=(x.date||"").slice(0,7)||"Unknown date";grouped.set(key,(grouped.get(key)||0)+Number(x.amount||0))});return [...grouped].sort((a,b)=>b[0].localeCompare(a[0]))};
const monthLabel=(month:string)=>month==="Unknown date"?"Unknown date":new Date(month+"-01T12:00:00").toLocaleDateString("en-GB",{month:"long",year:"numeric"});
function TransactionTable({items,total,empty}:{items:Entry[];total:number;empty:string}){return items.length?<div className="table-scroll"><table><thead><tr><th>DATE</th><th>NAME</th><th>CATEGORY</th><th>AMOUNT</th></tr></thead><tbody>{items.map(x=><tr key={x.id}><td>{x.date?new Date(x.date+"T12:00:00").toLocaleDateString("de-DE"):"—"}</td><td><b>{x.title}</b></td><td>{x.category||"—"}</td><td className="positive"><b>+{eur(Number(x.amount||0))}</b></td></tr>)}</tbody><tfoot><tr><th colSpan={3}>TOTAL</th><th className="positive">{eur(total)}</th></tr></tfoot></table></div>:<div className="cashflow-empty">{empty}</div>}
function MonthlyBreakdown({items,empty}:{items:Entry[];empty:string}){const months=useMemo(()=>monthlyTotals(items),[items]);return months.length?<div className="bonus-month-list">{months.map(([month,amount])=><div key={month}><span>{monthLabel(month)}</span><b>{eur(amount)}</b></div>)}</div>:<p className="muted small">{empty}</p>}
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
 const bonuses=useMemo(()=>entries.filter(isBonus).filter(x=>inPeriod(x,period)).sort((a,b)=>(b.date||"").localeCompare(a.date||"")),[entries,period]);
 const tradeCfd=useMemo(()=>entries.filter(isTradeCfd).filter(x=>inPeriod(x,period)).sort((a,b)=>(b.date||"").localeCompare(a.date||"")),[entries,period]);
 const bonusTotal=bonuses.reduce((sum,x)=>sum+Number(x.amount||0),0);
 const tradeCfdTotal=tradeCfd.reduce((sum,x)=>sum+Number(x.amount||0),0);
 const years=[...new Set(entries.filter(x=>isBonus(x)||isTradeCfd(x)).map(x=>x.date?.slice(0,4)).filter(Boolean))].sort().reverse();
 return <main className="bonus-page">
  <header className="page-header"><div><div className="eyebrow">PERSONAL FINANCE / EXTRA INCOME</div><h1>Bonus Tracker</h1><p className="muted">Two independent income metrics, automatically calculated from Cash Flow & Budget.</p></div><label className="month-picker">PERIOD<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">All time</option>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label></header>
  {error&&<div className="notice error-notice" role="alert">Cloud storage: {error}</div>}
  <section className="bonus-summary card"><div><span className="eyebrow">TOTAL BONUSES EARNED</span><strong>{eur(bonusTotal)}</strong><small>{period==="all"?"Across all recorded years":"Recorded in "+period}</small></div><div className="bonus-summary-count"><b>{bonuses.length}</b><span>bonus payments</span></div></section>
  <section className="card bonus-transactions"><div className="card-heading"><div><h2>Bonus income</h2><p>Income transactions whose name contains “Bonus”.</p></div><span className="bonus-count">{bonuses.length} entries</span></div>
   <TransactionTable items={bonuses} total={bonusTotal} empty={'No bonus income found. Add an income item in Cash Flow & Budget with “Bonus” in its name (for example, “Christmas Bonus”) and it will appear here automatically.'}/>
  </section>
  <section className="card bonus-monthly"><div className="card-heading"><div><h2>Bonuses by month</h2><p>Monthly totals for the selected period.</p></div></div><MonthlyBreakdown items={bonuses} empty="Monthly totals will appear once bonus income is recorded."/></section>
  <section className="bonus-summary card"><div><span className="eyebrow">TOTAL TRADE / CFD INCOME</span><strong>{eur(tradeCfdTotal)}</strong><small>{period==="all"?"Across all recorded years":"Recorded in "+period}</small></div><div className="bonus-summary-count"><b>{tradeCfd.length}</b><span>trade / CFD payments</span></div></section>
  <section className="card bonus-transactions"><div className="card-heading"><div><h2>Trade / CFD income</h2><p>Separate metric: income whose name, category or note contains “trade” or “CFD”.</p></div><span className="bonus-count">{tradeCfd.length} entries</span></div>
   <TransactionTable items={tradeCfd} total={tradeCfdTotal} empty={'No trade / CFD income found. Add an income item containing “Trade” or “CFD” in its name, category or note.'}/>
  </section>
  <section className="card bonus-monthly"><div className="card-heading"><div><h2>Trade / CFD income by month</h2><p>Monthly totals for the selected period.</p></div></div><MonthlyBreakdown items={tradeCfd} empty="Monthly trade / CFD totals will appear once matching income is recorded."/></section>
 </main>;
}
