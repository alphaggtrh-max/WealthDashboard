"use client";
import {useEffect} from "react";
import {usePathname} from "next/navigation";
import Sidebar from "@/components/sidebar";

function applyProfitLossColors(value:any){
 if(!value||typeof value!=="object")return;
 const root=document.documentElement;
 const valid=(v:unknown)=>typeof v==="string"&&/^#[0-9a-fA-F]{6}$/.test(v)?v:null;
 const scope=value.scope==="app"||value.scope==="calendar"?value.scope:"all";
 const defaults={profit:"#22c55e",loss:"#ef4444",calendarProfit:"#22c55e",calendarLoss:"#ef4444"};
 const profit=valid(value.profit)||defaults.profit,loss=valid(value.loss)||defaults.loss,calendarProfit=valid(value.calendarProfit)||defaults.calendarProfit,calendarLoss=valid(value.calendarLoss)||defaults.calendarLoss;
 root.style.setProperty("--app-profit-color",scope==="calendar"?defaults.profit:profit);
 root.style.setProperty("--app-loss-color",scope==="calendar"?defaults.loss:loss);
 root.style.setProperty("--calendar-profit-color",scope==="app"?defaults.calendarProfit:calendarProfit);
 root.style.setProperty("--calendar-loss-color",scope==="app"?defaults.calendarLoss:calendarLoss);
 root.style.setProperty("--app-profit-text-color",profit);
 root.style.setProperty("--app-loss-text-color",loss);
 root.style.setProperty("--calendar-profit-text-color",calendarProfit);
 root.style.setProperty("--calendar-loss-text-color",calendarLoss);
 root.dataset.profitLossColorScope=scope;
 root.dataset.sharedProfitLossColors="true";
}

function applySharedAppIcon(identity:any){
 const library=identity?.appLogos&&typeof identity.appLogos==="object"?identity.appLogos:{};
 const selected=identity?.activeAppLogoId&&library[identity.activeAppLogoId]?library[identity.activeAppLogoId]:identity?.appLogo;
 if(typeof selected!=="string"||!selected)return;
 const src=/^https?:\\/\\//i.test(selected)?`${selected}${selected.includes("?")?"&":"?"}wealthIcon=${Date.now()}`:selected;
 const type=selected.includes("svg")?"image/svg+xml":selected.startsWith("data:image/png")?"image/png":"image/*";
 document.querySelectorAll<HTMLLinkElement>('link[rel="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]').forEach(link=>{link.href=src;link.type=type;});
}

export default function AppShell({children}:{children:React.ReactNode}){
 const pathname=usePathname();
 useEffect(()=>{
  if(pathname==="/login")return;
  let cancelled=false;
  const syncAppearance=async()=>{
   try{
    const [themeResponse,accountResponse,iconResponse]=await Promise.all([
     fetch("/api/tradinggh-theme",{cache:"no-store",credentials:"same-origin"}),
     fetch("/api/account/profile",{cache:"no-store",credentials:"same-origin"}),
     fetch("/api/app-identity",{cache:"no-store",credentials:"same-origin"})
    ]);
    if(cancelled)return;
    if(iconResponse.ok){const identity=await iconResponse.json();if(!cancelled)applySharedAppIcon(identity);}
    if(themeResponse.ok){const theme=await themeResponse.json();document.documentElement.dataset.tradingghTheme=theme.theme==="retro"?"retro":"modern";}
    if(accountResponse.ok){const account=await accountResponse.json();if(!cancelled){if(account.colorSettingsAvailable)applyProfitLossColors(account.profitLossColors);else console.warn("TradingGH custom colours unavailable; settings status:",account.colorSettingsStatus);}}
   }catch(error){console.error("Shared TradingGH appearance sync failed",error);}
  };
  void syncAppearance();
  const timer=window.setInterval(()=>{void syncAppearance()},10000);
  return()=>{cancelled=true;window.clearInterval(timer)};
 },[pathname]);
 if(pathname==="/login")return <>{children}</>;
 return <div className="app-shell"><Sidebar/><main className="main-content">{children}</main></div>;
}
