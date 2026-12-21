"use client";
import {useEffect,useMemo,useState} from "react";
import LegacyDataTransfer from "../../components/LegacyDataTransfer";
import IncomeTradeJourney from "../../components/IncomeTradeJourney";

type Entry={id:string;type:"income"|"expense";date:string;title:string;amount:number;category:string;note?:string;source?:string;sourceKey?:string};
type ExpenseTemplate={id:string;name:string;amount:number;category:string};
type ExtraTemplate={id:string;name:string;amount:number;month?:string;spent?:{name:string;category:string;amount:number}[]};
type Budget={income:number;savings:number;leisure:number;other:number;expenses:ExpenseTemplate[];incomes:ExtraTemplate[];assets:any[]};
const LEDGER="wealth-notebook-v1",BUDGET="wealth-budget-v1",START="wealth-cashflow-start-month-v1",SKIPPED="wealth-cashflow-skipped-baselines-v1";
const eur=(n:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR",maximumFractionDigits:2}).format(n);
const currentMonth=()=>new Date().toISOString().slice(0,7);
const shift=(month:string,offset:number)=>{const [y,m]=month.split("-").map(Number);const d=new Date(Date.UTC(y,m-1+offset,1));return d.toISOString().slice(0,7)};
const label=(m:string)=>new Date(m+"-01T12:00:00").toLocaleDateString("en-GB",{month:"long",year:"numeric"});
const monthLabel=(m:string)=>new Date(m+"-01T12:00:00").toLocaleDateString("en-GB",{month:"short",year:"2-digit"});
const blankBudget:Budget={income:0,savings:0,leisure:0,other:0,expenses:[],incomes:[],assets:[]};
function monthRange(start:string,end:string){const result:string[]=[];let m=start;for(let i=0;i<120&&m<=end;i++,m=shift(m,1))result.push(m);return result}
function seedMonthRows(rows:Entry[],budget:Budget,start:string,month:string,skipped:Set<string>){
 const result=[...rows],existing=new Set(rows.map(x=>x.sourceKey).filter(Boolean));
 const incomeKey="budget-income:"+month;
 if(budget.income>0&&!existing.has(incomeKey)&&!skipped.has(incomeKey))result.push({id:"cashflow-"+incomeKey,source:"budget",sourceKey:incomeKey,type:"income",date:month+"-01",title:"Regular income",amount:Number(budget.income),category:"Salary",note:"Monthly baseline · editable for this month"});
 for(const x of budget.expenses||[]){const key="budget-expense:"+x.id+":"+month;if(Number(x.amount)>0&&!existing.has(key)&&!skipped.has(key))result.push({id:"cashflow-"+key,source:"budget",sourceKey:key,type:"expense",date:month+"-01",title:x.name,amount:Number(x.amount),category:x.category||"Fixed costs",note:"Recurring baseline · editable for this month"});}
 return result;
}
export default function Income(){
 const [rows,setRows]=useState<Entry[]>([]),[budget,setBudget]=useState<Budget>(blankBudget),[month,setMonth]=useState(currentMonth()),[startMonth,setStartMonth]=useState(currentMonth()),[ready,setReady]=useState(false),[localOnly,setLocalOnly]=useState(false),[skippedBaselines,setSkippedBaselines]=useState<string[]>([]),[cloudError,setCloudError]=useState("");
 const [editTarget,setEditTarget]=useState<Entry|null>(null),[type,setType]=useState<"income"|"expense">("expense"),[date,setDate]=useState(currentMonth()+"-"+new Date().toISOString().slice(8,10)),[title,setTitle]=useState(""),[amount,setAmount]=useState(""),[category,setCategory]=useState(""),[note,setNote]=useState("");
 const [period,setPeriod]=useState("6"),[showForm,setShowForm]=useState(false);
 const persistRows=(next:Entry[])=>{setRows(next)};
 useEffect(()=>{
  let cancelled=false;
  (async()=>{
   try{
    if(localStorage.getItem("wealth-cashflow-local-import-v1")==="1"){
     const localRows=JSON.parse(localStorage.getItem(LEDGER)||"[]");
     const localBudget=JSON.parse(localStorage.getItem(BUDGET)||"{}");
     const localStart=localStorage.getItem(START)||"2026-10";
     const localSkipped=JSON.parse(localStorage.getItem(SKIPPED)||"[]");
     if(!Array.isArray(localRows))throw new Error("Invalid local notebook");
     const b:Budget={...blankBudget,...(localBudget&&typeof localBudget==="object"?localBudget:{}),expenses:Array.isArray(localBudget?.expenses)?localBudget.expenses:[],incomes:Array.isArray(localBudget?.incomes)?localBudget.incomes:[],assets:Array.isArray(localBudget?.assets)?localBudget.assets:[]};
     setRows(localRows as Entry[]);setBudget(b);setStartMonth(localStart);setSkippedBaselines(Array.isArray(localSkipped)?localSkipped.map(String):[]);
     setLocalOnly(true);setCloudError("Lokaler Backup-Modus aktiv. Deine importierten Daten und Änderungen werden auf diesem Gerät gespeichert.");
     setReady(true);return;
    }
    const response=await fetch("/api/cashflow-data",{cache:"no-store"});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||"Cloud cashflow data unavailable");
    let ledger=Array.isArray(data.entries)?data.entries as Entry[]:[];
    const incomingBudget=data.budget||{};
    const b:Budget={...blankBudget,...incomingBudget,expenses:Array.isArray(incomingBudget.expenses)?incomingBudget.expenses:[],incomes:Array.isArray(incomingBudget.incomes)?incomingBudget.incomes:[],assets:Array.isArray(incomingBudget.assets)?incomingBudget.assets:[]};
    const baselineDates=ledger.filter(x=>x.source==="budget"&&x.date).map(x=>x.date.slice(0,7)).sort();
    const realDates=ledger.filter(x=>x.source!=="budget"&&x.date).map(x=>x.date.slice(0,7)).sort();
    const legacyExtraDates=(b.incomes||[]).map(x=>x.month||"").filter(Boolean).sort();
    const storedStart=String(data.startMonth||currentMonth());
    const first=["2026-10",storedStart,...baselineDates,...realDates,...legacyExtraDates].filter(Boolean).sort()[0];
    const skipped=Array.isArray(data.skippedBaselines)?data.skippedBaselines.map(String):[];
    for(const m of monthRange(first,currentMonth()))ledger=seedMonthRows(ledger,b,first,m,new Set(skipped));
    for(const x of b.incomes||[]){
     if(!x.month||Number(x.amount)<=0)continue;
     const key="extra-income:"+x.id;
     if(!ledger.some(r=>r.sourceKey===key||r.id==="legacy-extra-"+x.id))ledger.push({id:"legacy-extra-"+x.id,source:"legacy-extra",sourceKey:key,type:"income",date:x.month+"-01",title:x.name,amount:Number(x.amount),category:"Additional income",note:"Migrated from the previous monthly budget"});
     (Array.isArray(x.spent)?x.spent:[]).forEach((spent,i)=>{const spentKey="extra-spent:"+x.id+":"+i;if(Number(spent.amount)>0&&!ledger.some(r=>r.sourceKey===spentKey))ledger.push({id:"legacy-"+spentKey,source:"legacy-extra",sourceKey:spentKey,type:"expense",date:x.month+"-01",title:spent.name||"Allocated expense",amount:Number(spent.amount),category:spent.category||"Other",note:"Migrated from the previous income allocation"});});
    }
    if(cancelled)return;
    setRows(ledger);setBudget(b);setStartMonth(first);setSkippedBaselines(skipped);setCloudError("");setReady(true);
   }catch(error){
    if(!cancelled){
     try{
      const localRows=JSON.parse(localStorage.getItem(LEDGER)||"[]");
      const localBudget=JSON.parse(localStorage.getItem(BUDGET)||"{}");
      const localStart=localStorage.getItem(START)||"2026-10";
      const localSkipped=JSON.parse(localStorage.getItem(SKIPPED)||"[]");
      if(!Array.isArray(localRows))throw new Error("Invalid local notebook");
      const b:Budget={...blankBudget,...(localBudget&&typeof localBudget==="object"?localBudget:{}),expenses:Array.isArray(localBudget?.expenses)?localBudget.expenses:[],incomes:Array.isArray(localBudget?.incomes)?localBudget.incomes:[],assets:Array.isArray(localBudget?.assets)?localBudget.assets:[]};
      setRows(localRows as Entry[]);setBudget(b);setStartMonth(localStart);setSkippedBaselines(Array.isArray(localSkipped)?localSkipped.map(String):[]);
      setCloudError("Neon ist nicht erreichbar. Lokales Backup wird angezeigt; Änderungen werden lokal gespeichert.");
      setReady(true);
     }catch{
      setCloudError(error instanceof Error?error.message:"Cloud data could not be loaded.");
     }
    }
   }
  })();
  return()=>{cancelled=true};
 },[]);
 useEffect(()=>{if(!ready)return;const next=seedMonthRows(rows,budget,startMonth,month,new Set(skippedBaselines));if(next.length!==rows.length)setRows(next)},[month,ready,rows,budget,startMonth,skippedBaselines]);
 useEffect(()=>{if(!ready)return;try{localStorage.setItem(LEDGER,JSON.stringify(rows));localStorage.setItem(BUDGET,JSON.stringify(budget));localStorage.setItem(START,startMonth);localStorage.setItem(SKIPPED,JSON.stringify(skippedBaselines));}catch(error){setCloudError("Lokaler Speicher ist voll oder nicht verfügbar.");}},[rows,budget,startMonth,skippedBaselines,ready]);
 useEffect(()=>{if(!ready||localOnly)return;const controller=new AbortController();const timer=window.setTimeout(()=>{fetch("/api/cashflow-data",{method:"PUT",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({entries:rows,budget,startMonth,skippedBaselines}),signal:controller.signal}).then(async response=>{if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||"Cloud save failed");}setCloudError("");}).catch(error=>{if(error.name!=="AbortError")setCloudError(error instanceof Error?error.message:"Cloud save failed");});},350);return()=>{window.clearTimeout(timer);controller.abort();};},[rows,budget,startMonth,skippedBaselines,ready]);
 const monthRows=useMemo(()=>rows.filter(x=>x.date.startsWith(month)).sort((a,b)=>a.date.localeCompare(b.date)),[rows,month]);
 const income=monthRows.filter(x=>x.type==="income").reduce((s,x)=>s+Number(x.amount||0),0),expense=monthRows.filter(x=>x.type==="expense").reduce((s,x)=>s+Number(x.amount||0),0),net=income-expense;
 const analytics=useMemo(()=>{
  const now=currentMonth(),months=period==="all"?monthRange(startMonth,now):monthRange(shift(now,-(Number(period)-1)),now);
  const totals=months.map(m=>{const xs=rows.filter(x=>x.date.startsWith(m));return {month:m,income:xs.filter(x=>x.type==="income").reduce((s,x)=>s+Number(x.amount||0),0),expense:xs.filter(x=>x.type==="expense").reduce((s,x)=>s+Number(x.amount||0),0)}}).filter(x=>x.month>=startMonth);
  const categories=new Map<string,number>();rows.filter(x=>x.type==="expense"&&x.date.slice(0,7)>= (totals[0]?.month||startMonth)&&x.date.slice(0,7)<=now).forEach(x=>categories.set(x.category||"Uncategorised",(categories.get(x.category||"Uncategorised")||0)+Number(x.amount||0)));
  const totalIncome=totals.reduce((s,x)=>s+x.income,0),totalExpense=totals.reduce((s,x)=>s+x.expense,0);
  return {months:totals,totalIncome,totalExpense,net:totalIncome-totalExpense,categories:[...categories].sort((a,b)=>b[1]-a[1]).slice(0,7)};
 },[rows,period,startMonth]);
 const maxMonthly=Math.max(1,...analytics.months.flatMap(x=>[x.income,x.expense])),maxCategory=Math.max(1,...analytics.categories.map(x=>x[1]));
 function resetForm(){setEditTarget(null);setTitle("");setAmount("");setCategory("");setNote("");setType("expense");setDate(month+"-"+new Date().toISOString().slice(8,10));}
 async function save(e:React.FormEvent){
  e.preventDefault();
  const n=Number(amount);
  if(!title.trim()||!Number.isFinite(n)||n<=0)return;
  const targetIndex=editTarget?rows.indexOf(editTarget):-1;
  if(editTarget&&targetIndex<0){setCloudError("This transaction changed while it was being edited. Please reopen it.");return;}
  const existing=targetIndex>=0?rows[targetIndex]:null;
  const item:Entry={
   id:existing?.id||crypto.randomUUID(),type,date,title:title.trim(),amount:n,
   category:category.trim()||"Uncategorised",note:note.trim(),
   ...(existing?.source?{source:existing.source,sourceKey:existing.sourceKey}:{}),
  };
  if(existing?.sourceKey?.startsWith("tradinggh-cfd:")){
   try{
    const response=await fetch("/api/cfd-trades",{method:"PUT",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(item)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||"TradingGH CFD trade could not be updated.");
   }catch(error){setCloudError(error instanceof Error?error.message:"TradingGH CFD trade could not be updated.");return;}
  }
  const next=existing?rows.map((row,index)=>index===targetIndex?item:row):[...rows,item];
  persistRows(next);setCloudError("");resetForm();setShowForm(false);
 }
 function edit(x:Entry){setEditTarget(x);setType(x.type);setDate(x.date);setTitle(x.title);setAmount(String(x.amount));setCategory(x.category||"");setNote(x.note||"");setShowForm(true);window.scrollTo({top:0,behavior:"smooth"});}
 async function remove(x:Entry){
  const targetIndex=rows.indexOf(x);
  if(targetIndex<0)return;
  if(x.sourceKey?.startsWith("tradinggh-cfd:")){
   try{
    const response=await fetch("/api/cfd-trades",{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({sourceKey:x.sourceKey})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||"TradingGH CFD trade could not be deleted.");
   }catch(error){setCloudError(error instanceof Error?error.message:"TradingGH CFD trade could not be deleted.");return;}
  }
  if(x.source==="budget"&&x.sourceKey)setSkippedBaselines(previous=>previous.includes(x.sourceKey!)?previous:[...previous,x.sourceKey!]);
  persistRows(rows.filter((_,index)=>index!==targetIndex));
  if(editTarget===x)resetForm();
  setCloudError("");
 }
 function addMonthItem(){resetForm();setShowForm(true);}
 const recurringCount=monthRows.filter(x=>x.source==="budget").length;
 return <><header className="page-header"><div><div className="eyebrow">PERSONAL FINANCE / CASH FLOW</div><h1>Cash flow & budget</h1><p className="muted">One monthly ledger for income, expenditure, recurring streams and budget analysis.</p></div><div className="cashflow-header-actions"><label className="month-picker">MONTH<select aria-label="Select cash-flow month" value={month} onChange={e=>setMonth(e.target.value)}>{monthRange(startMonth,shift(currentMonth(),12)).map(m=><option key={m} value={m}>{label(m)}</option>)}</select></label><button className="button button-primary" onClick={addMonthItem}>＋ Add item</button><LegacyDataTransfer/></div></header>
 {cloudError&&<div className="notice error-notice" role="alert">Cloud storage: {cloudError}</div>}<section className="cashflow-month-heading"><div><span>SELECTED MONTH</span><h2>{label(month)}</h2><small>Tracking since {label(startMonth)} · {recurringCount} recurring baseline items</small></div><div className="cashflow-month-net"><span>MONTHLY NET</span><b className={net>=0?"positive":"negative"}>{eur(net)}</b></div></section>
 <section className="income-kpis cashflow-kpis"><div><span>INCOME</span><strong className="positive">{eur(income)}</strong><small>{monthRows.filter(x=>x.type==="income").length} streams</small></div><div><span>EXPENDITURE</span><strong className="negative">{eur(expense)}</strong><small>{monthRows.filter(x=>x.type==="expense").length} items</small></div><div><span>NET CASH FLOW</span><strong className={net>=0?"positive":"negative"}>{eur(net)}</strong><small>{income?(net/income*100).toFixed(1)+"% savings rate":"No income recorded"}</small></div><div><span>MONTHLY BUDGET TARGET</span><strong>{eur(budget.savings+budget.leisure+budget.other)}</strong><small>Savings, leisure & reserves</small></div></section>
 <div className="cashflow-main-grid">{showForm&&<section className="card cashflow-editor"><div className="card-heading"><div><h2>{editTarget?"Edit monthly item":"Add monthly item"}</h2><p>Changes apply to this transaction only, not other months.</p></div><button className="text-button" onClick={()=>{resetForm();setShowForm(false)}}>Close ×</button></div><form onSubmit={save} className="cashflow-form"><label>Type<select value={type} onChange={e=>setType(e.target.value as "income"|"expense")}><option value="income">Income</option><option value="expense">Expense</option></select></label><label>Date<input type="date" required min={month+"-01"} max={shift(month,1)+"-01"} value={date} onChange={e=>setDate(e.target.value)}/></label><label>Stream / item<input required maxLength={90} value={title} onChange={e=>setTitle(e.target.value)} placeholder={type==="income"?"Salary, freelance, bonus…":"Rent, groceries, insurance…"}/></label><label>Amount (€)<input required type="number" min=".01" step=".01" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Category<input maxLength={50} value={category} onChange={e=>setCategory(e.target.value)} placeholder={type==="income"?"Salary, side business…":"Housing, food, transport…"}/></label><label>Note<input maxLength={250} value={note} onChange={e=>setNote(e.target.value)} placeholder="Optional"/></label><div className="form-actions"><button className="button button-primary" type="submit">{editTarget?"Save changes":"Add to month"}</button><button className="button" type="button" onClick={()=>{resetForm();setShowForm(false)}}>Cancel</button></div></form></section>}
 <section className="card cashflow-ledger"><div className="card-heading"><div><h2>Monthly transactions</h2><p>Every stream can be edited or removed independently for {label(month)}.</p></div><button className="button" onClick={addMonthItem}>＋ Add item</button></div><div className="table-scroll"><table><thead><tr><th>DATE</th><th>STREAM / ITEM</th><th>CATEGORY</th><th>TYPE</th><th>AMOUNT</th><th>ACTIONS</th></tr></thead><tbody>{monthRows.map((x,index)=><tr key={x.id+"-"+index}><td>{new Date(x.date+"T12:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short"})}</td><td><b>{x.title}</b>{x.source==="budget"&&<small className="cashflow-baseline-tag">RECURRING BASELINE</small>}</td><td>{x.category}</td><td><span className={x.type==="income"?"positive":"negative"}>{x.type==="income"?"Income":"Expense"}</span></td><td className={x.type==="income"?"positive":"negative"}><b>{x.type==="expense"?"−":"+"}{eur(x.amount)}</b></td><td><div className="cashflow-actions"><button className="text-button" onClick={()=>edit(x)}>Edit</button><button className="text-button danger" onClick={()=>remove(x)}>Delete</button></div></td></tr>)}</tbody></table>{!monthRows.length&&<div className="cashflow-empty">No income or expenses recorded for this month yet. Add your first item to start tracking this month.</div>}</div><div className="card-footer"><span>Recurring baselines are generated only from your app start month onward. Editing or deleting one month never changes another month.</span><span>{monthRows.length} items</span></div></section></div>
 <section className="card income-analytics cashflow-analytics"><div className="card-heading"><div><h2>Cash-flow analytics</h2><p>Actual monthly ledger totals · no backfilled recurring amounts before app start</p></div><label className="analytics-period">ANALYSIS PERIOD<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="3">Last 3 months</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option><option value="24">Last 2 years</option><option value="all">Since app start</option></select></label></div>
 <div className="income-kpis"><div><span>TOTAL INCOME</span><strong className="positive">{eur(analytics.totalIncome)}</strong></div><div><span>TOTAL EXPENDITURE</span><strong className="negative">{eur(analytics.totalExpense)}</strong></div><div><span>NET CASH FLOW</span><strong className={analytics.net>=0?"positive":"negative"}>{eur(analytics.net)}</strong></div><div><span>SAVINGS RATE</span><strong>{analytics.totalIncome?(analytics.net/analytics.totalIncome*100).toFixed(1)+"%":"—"}</strong></div></div>
 <div className="income-analytics-grid"><div><h3>Monthly income vs expenditure</h3><div className="income-month-bars">{analytics.months.map(x=><div className="income-month-row cashflow-chart-row" key={x.month}><button onClick={()=>setMonth(x.month)} title={"Edit "+label(x.month)}>{monthLabel(x.month)}</button><div className="income-month-track"><i className="income-bar" style={{width:(x.income/maxMonthly*100)+"%"}}/><i className="expense-bar" style={{width:(x.expense/maxMonthly*100)+"%"}}/></div><b className={x.income-x.expense>=0?"positive":"negative"}>{eur(x.income-x.expense)}</b></div>)}</div><div className="income-chart-legend"><span><i className="income-bar"/>Income</span><span><i className="expense-bar"/>Expenditure</span></div></div><div><h3>Expenditure by category</h3>{analytics.categories.length?<div className="income-category-list">{analytics.categories.map(([name,value])=><div key={name}><div><span>{name}</span><b>{eur(value)}</b></div><i><em style={{width:(value/maxCategory*100)+"%"}}/></i></div>)}</div>:<p className="muted small">No expense categories recorded in this period.</p>}</div></div></section>
 <IncomeTradeJourney entries={rows} startMonth={startMonth}/>
 <section className="card cashflow-budget"><div className="card-heading"><div><h2>Budget templates & targets</h2><p>These are defaults for new months. Each generated month's actual entries can be changed independently.</p></div></div><div className="cashflow-budget-grid"><label>Regular monthly income (€)<input type="number" min="0" step=".01" value={budget.income||""} onChange={e=>{const b={...budget,income:Number(e.target.value)};setBudget(b)}}/></label><label>Savings & investments target (€)<input type="number" min="0" step=".01" value={budget.savings||""} onChange={e=>{const b={...budget,savings:Number(e.target.value)};setBudget(b)}}/></label><label>Leisure target (€)<input type="number" min="0" step=".01" value={budget.leisure||""} onChange={e=>{const b={...budget,leisure:Number(e.target.value)};setBudget(b)}}/></label><label>Other / reserves (€)<input type="number" min="0" step=".01" value={budget.other||""} onChange={e=>{const b={...budget,other:Number(e.target.value)};setBudget(b)}}/></label></div><div className="cashflow-template-list">{budget.expenses.map(x=><div key={x.id}><span>{x.name} <small>{x.category}</small></span><b>{eur(x.amount)} / month</b></div>)}</div><p className="income-analytics-note">Changing a template affects future months only. To change an existing month, edit its individual transaction above. Your notebook and budget records are saved in your Neon cloud database.</p></section>
 </>;
}
