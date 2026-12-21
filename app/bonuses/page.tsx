"use client";
import {useEffect,useMemo,useState} from "react";

type Entry={id:string;type:string;date:string;title:string;amount:number;category?:string;note?:string};
const LEDGER_KEY="wealth-notebook-v1";
const eur=(n:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR"}).format(n);
const isBonus=(x:Entry)=>x.type==="income"&&/bonus/i.test(x.title||"");
const isTradeCfd=(x:Entry)=>["income","expense","expenditure"].includes(String(x.type||"").toLowerCase())&&/\b(?:trade|trading|cfd|options?)\b/i.test([x.title,x.category,x.note].filter(Boolean).join(" "));
const signedAmount=(x:Entry)=>["expense","expenditure"].includes(String(x.type||"").toLowerCase())?-Math.abs(Number(x.amount||0)):Math.abs(Number(x.amount||0));
const inPeriod=(x:Entry,period:string)=>period==="all"||x.date?.startsWith(period);
const monthlyTotals=(items:Entry[],signed=false)=>{const grouped=new Map<string,number>();items.forEach(x=>{const key=(x.date||"").slice(0,7)||"Unknown date";grouped.set(key,(grouped.get(key)||0)+(signed?signedAmount(x):Number(x.amount||0)))});return [...grouped].sort((a,b)=>b[0].localeCompare(a[0]))};
const monthLabel=(month:string)=>month==="Unknown date"?"Unknown date":new Date(month+"-01T12:00:00").toLocaleDateString("en-GB",{month:"long",year:"numeric"});
function TransactionTable({items,total,empty,signed=false}:{items:Entry[];total:number;empty:string;signed?:boolean}){return items.length?<div className="table-scroll"><table><thead><tr><th>DATE</th><th>NAME</th><th>CATEGORY</th><th>TYPE</th><th>AMOUNT</th></tr></thead><tbody>{items.map(x=>{const amount=signed?signedAmount(x):Number(x.amount||0);return <tr key={x.id}><td>{x.date?new Date(x.date+"T12:00:00").toLocaleDateString("de-DE"):"—"}</td><td><b>{x.title}</b></td><td>{x.category||"—"}</td><td>{x.type}</td><td className={amount<0?"negative":"positive"}><b>{amount>0?"+":""}{eur(amount)}</b></td></tr>})}</tbody><tfoot><tr><th colSpan={4}>TOTAL {signed?"NET RESULT":""}</th><th className={total<0?"negative":"positive"}>{eur(total)}</th></tr></tfoot></table></div>:<div className="cashflow-empty">{empty}</div>}
function MonthlyBreakdown({items,empty,signed=false}:{items:Entry[];empty:string;signed?:boolean}){const months=useMemo(()=>monthlyTotals(items,signed),[items,signed]);return months.length?<div className="bonus-month-list">{months.map(([month,amount])=><div key={month}><span>{monthLabel(month)}</span><b className={amount<0?"negative":"positive"}>{eur(amount)}</b></div>)}</div>:<p className="muted small">{empty}</p>}
export default function Bonuses(){
 const [entries,setEntries]=useState<Entry[]>([]);
 const [period,setPeriod]=useState("all");
 const [error,setError]=useState("");
 useEffect(()=>{
  let cancelled=false;
  const loadLocal=()=>{
   try{
    const raw=localStorage.getItem(LEDGER_KEY);
    const parsed=raw?JSON.parse(raw):[];
    if(!Array.isArray(parsed))throw new Error("Local cash-flow data is invalid.");
    if(!cancelled){setEntries(parsed as Entry[]);setError("Lokaler Backup-Modus aktiv. Special Income wird aus den lokal gespeicherten Cashflow-Daten berechnet.");}
   }catch(reason){if(!cancelled)setError(reason instanceof Error?reason.message:"Could not load local cash-flow data.");}
  };
  if(localStorage.getItem("wealth-cashflow-local-import-v1")==="1"){loadLocal();return()=>{cancelled=true};}
  fetch("/api/cashflow-data",{cache:"no-store"}).then(async response=>{
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||"Cloud ledger unavailable");
   if(!cancelled)setEntries(Array.isArray(data.entries)?data.entries:[]);
  }).catch(reason=>{if(!cancelled){loadLocal();setError("Neon ist nicht erreichbar. Special Income nutzt die lokal gespeicherten Cashflow-Daten.");}});
  return()=>{cancelled=true};
 },[]);
 const bonuses=useMemo(()=>entries.filter(isBonus).filter(x=>inPeriod(x,period)).sort((a,b)=>(b.date||"").localeCompare(a.date||"")),[entries,period]);
 const tradeCfd=useMemo(()=>entries.filter(isTradeCfd).filter(x=>inPeriod(x,period)).sort((a,b)=>(b.date||"").localeCompare(a.date||"")),[entries,period]);
 const tradeIncome=tradeCfd.filter(x=>String(x.type).toLowerCase()==="income").reduce((s,x)=>s+Math.abs(Number(x.amount||0)),0);
 const tradeExpenses=tradeCfd.filter(x=>["expense","expenditure"].includes(String(x.type).toLowerCase())).reduce((s,x)=>s+Math.abs(Number(x.amount||0)),0);
 const bonusTotal=bonuses.reduce((sum,x)=>sum+Number(x.amount||0),0);
 const tradeCfdTotal=tradeIncome-tradeExpenses;
 const years=[...new Set(entries.filter(x=>isBonus(x)||isTradeCfd(x)).map(x=>x.date?.slice(0,4)).filter(Boolean))].sort().reverse();
 return <main className="bonus-page">
  <header className="page-header"><div><div className="eyebrow">PERSONAL FINANCE / EXTRA INCOME</div><h1>Special Income</h1><p className="muted">Bonus and trading results, automatically calculated from Cash Flow & Budget.</p></div><label className="month-picker">PERIOD<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">All time</option>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label></header>
  {error&&<div className="notice error-notice" role="alert">Cloud storage: {error}</div>}
  <section className="bonus-summary card"><div><span className="eyebrow">TOTAL BONUSES EARNED</span><strong>{eur(bonusTotal)}</strong><small>{period==="all"?"Across all recorded years":"Recorded in "+period}</small></div><div className="bonus-summary-count"><b>{bonuses.length}</b><span>bonus payments</span></div></section>
  <section className="card bonus-transactions"><div className="card-heading"><div><h2>Bonus income</h2><p>Income transactions whose name contains “Bonus”.</p></div><span className="bonus-count">{bonuses.length} entries</span></div>
   <TransactionTable items={bonuses} total={bonusTotal} empty={'No bonus income found. Add an income item in Cash Flow & Budget with “Bonus” in its name (for example, “Christmas Bonus”) and it will appear here automatically.'}/>
  </section>
  <section className="card bonus-monthly"><div className="card-heading"><div><h2>Bonuses by month</h2><p>Monthly totals for the selected period.</p></div></div><MonthlyBreakdown items={bonuses} empty="Monthly totals will appear once bonus income is recorded."/></section>
  <section className="bonus-summary card"><div><span className="eyebrow">TRADE / CFD / OPTIONS NET RESULT</span><strong className={tradeCfdTotal<0?"negative":""} style={tradeCfdTotal<0?{color:"#ef4444"}:undefined}>{eur(tradeCfdTotal)}</strong><small>Income minus trading-related expenditures</small></div><div className="bonus-summary-count"><b>{tradeCfd.length}</b><span>matching entries</span></div></section>
  <section className="card bonus-transactions"><div className="card-heading"><div><h2>Trade / CFD / Options activity</h2><p>Includes income and expenses where the name, category or note contains Trade, Trading, CFD or Options.</p></div><span className="bonus-count">{tradeCfd.length} entries</span></div>
   <div className="bonus-month-list"><div><span>Trading income</span><b className="positive">+{eur(tradeIncome)}</b></div><div><span>Trading expenditures / losses</span><b className="negative">−{eur(tradeExpenses)}</b></div></div>
   <TransactionTable items={tradeCfd} total={tradeCfdTotal} signed empty={'No matching trading activity found. Use “Trade”, “Trading”, “CFD” or “Options” in the transaction name, category or note.'}/>
  </section>
  <section className="card bonus-monthly"><div className="card-heading"><div><h2>Trading result by month</h2><p>Monthly net result: income less expenditures.</p></div></div><MonthlyBreakdown items={tradeCfd} signed empty="Monthly trading results will appear once matching income or expenditures are recorded."/></section>
 </main>;
}