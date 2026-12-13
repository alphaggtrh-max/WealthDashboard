"use client";
import {createElement,useEffect,useMemo,useRef,useState} from "react";

type JourneyEntry={id:string;date:string;title:string;amount:number;type:"income"|"expense";category?:string;note?:string};
function localToday(){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const get=(type:string)=>parts.find(x=>x.type===type)?.value||"";return get("year")+"-"+get("month")+"-"+get("day");}
type TradeJourneyElement=HTMLElement&{data?:{trades:Array<{date:string;asset:string;side:string;pnl:number;note:string}>;asOf?:string;startDate?:string};speed:number};
export default function IncomeTradeJourney({entries,startMonth}:{entries:JourneyEntry[];startMonth:string}){
 const host=useRef<TradeJourneyElement|null>(null);
 const [today,setToday]=useState(localToday);
 useEffect(()=>{const timer=window.setInterval(()=>setToday(localToday()),60000);return()=>window.clearInterval(timer)},[]);
 const trades=useMemo(()=>{const start=/^\d{4}-\d{2}$/.test(startMonth)?startMonth+"-01":"0000-00-00";return entries.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(String(x.date||"").slice(0,10))&&String(x.date).slice(0,10)>=start&&String(x.date).slice(0,10)<=today&&Number.isFinite(Number(x.amount))&&Number(x.amount)>0).map(x=>({
  date:String(x.date).slice(0,10),asset:String(x.title||x.category||"Cash flow").slice(0,64),
  side:x.type==="income"?"LONG":"SHORT",pnl:x.type==="income"?Number(x.amount):-Number(x.amount),
  note:x.note||x.category|| (x.type==="income"?"Income received":"Expenditure")
 })).sort((a,b)=>a.date.localeCompare(b.date))},[entries,startMonth,today]);
 useEffect(()=>{
  let cancelled=false;
  const init=async()=>{
   try{
    if(!customElements.get("trade-journey")){
     let script=document.querySelector<HTMLScriptElement>('script[data-trade-journey]');
     if(!script){script=document.createElement("script");script.src="/trade-journey.js";script.async=true;script.dataset.tradeJourney="true";document.head.appendChild(script);}
     if(!customElements.get("trade-journey"))await new Promise<void>((resolve,reject)=>{script!.addEventListener("load",()=>resolve(),{once:true});script!.addEventListener("error",()=>reject(new Error("Trade Journey animation failed to load.")),{once:true});});
     await customElements.whenDefined("trade-journey");
    }
    if(cancelled||!host.current)return;
    host.current.data={trades,asOf:today,startDate:/^\d{4}-\d{2}$/.test(startMonth)?startMonth+"-01":"0000-00-00"};
   }catch(error){console.error(error);}
  };
  void init();
  return()=>{cancelled=true};
 },[trades]);
 useEffect(()=>{
  const el=host.current;if(!el)return;
  el.setAttribute("autoplay","");el.setAttribute("loop","");el.setAttribute("speed","1");
  const apply=()=>{el.setAttribute("theme",document.documentElement.dataset.tradingghTheme==="retro"?"light":"dark")};
  apply();
  const observer=new MutationObserver(apply);observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-tradinggh-theme"]});
  return()=>observer.disconnect();
 },[]);
 return <section className="card income-journey-card"><div className="card-heading"><div><h2>Cash-flow journey</h2><p>The same animated Trade Journey timeline, using income as gains and expenditure as losses.</p></div><span className="cashflow-baseline-tag">{trades.length} ENTRIES</span></div>{createElement("trade-journey",{ref:host,style:{display:"block","--tj-pos":"var(--app-profit-color, #00e5a0)","--tj-neg":"var(--app-loss-color, #ff6f89)"} as React.CSSProperties})}</section>;
}
