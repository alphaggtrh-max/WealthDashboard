"use client";
import {useEffect} from "react";
import {usePathname} from "next/navigation";
import Sidebar from "@/components/sidebar";

function applyProfitLossColors(value:any){
 if(!value||typeof value!=="object")return;
 const root=document.documentElement;
 const valid=(v:unknown)=>typeof v==="string"&&/^#[0-9a-fA-F]{6}$/.test(v)?v:null;
 const scope=value.scope==="app"||value.scope==="calendar"?value.scope:"all";
 const profit=valid(value.profit),loss=valid(value.loss),calendarProfit=valid(value.calendarProfit),calendarLoss=valid(value.calendarLoss);
 if(scope!=="calendar"&&profit)root.style.setProperty("--app-profit-color",profit);
 if(scope!=="calendar"&&loss)root.style.setProperty("--app-loss-color",loss);
 if(scope!=="app"&&calendarProfit)root.style.setProperty("--calendar-profit-color",calendarProfit);
 if(scope!=="app"&&calendarLoss)root.style.setProperty("--calendar-loss-color",calendarLoss);
 root.dataset.profitLossColorScope=scope;
 if(scope==="calendar")delete root.dataset.sharedProfitLossColors;else root.dataset.sharedProfitLossColors="true";
}
export default function AppShell({children}:{children:React.ReactNode}){
 const pathname=usePathname();
 useEffect(()=>{
  if(pathname==="/login")return;
  let cancelled=false;
  const syncAppearance=async()=>{
   try{
    const [themeResponse,accountResponse]=await Promise.all([
     fetch("/api/tradinggh-theme",{cache:"no-store",credentials:"same-origin"}),
     fetch("/api/account/profile",{cache:"no-store",credentials:"same-origin"})
    ]);
    if(cancelled)return;
    if(themeResponse.ok){const theme=await themeResponse.json();document.documentElement.dataset.tradingghTheme=theme.theme==="retro"?"retro":"modern";}
    if(accountResponse.ok){const account=await accountResponse.json();if(!cancelled)applyProfitLossColors(account.profitLossColors);}
   }catch(error){console.error("Shared TradingGH appearance sync failed",error);}
  };
  void syncAppearance();
  const timer=window.setInterval(()=>{void syncAppearance()},10000);
  return()=>{cancelled=true;window.clearInterval(timer)};
 },[pathname]);
 if(pathname==="/login")return <>{children}</>;
 return <div className="app-shell"><Sidebar/><main className="main-content">{children}</main></div>;
}
