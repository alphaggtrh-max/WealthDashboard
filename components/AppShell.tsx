"use client";
import {useEffect} from "react";
import {usePathname} from "next/navigation";
import Sidebar from "@/components/sidebar";

export default function AppShell({children}:{children:React.ReactNode}){
 const pathname=usePathname();

 useEffect(()=>{
  if(pathname==="/login") return;
  let cancelled=false;
  const syncTheme=async()=>{
   try{
    const response=await fetch("/api/tradinggh-theme",{cache:"no-store",credentials:"same-origin"});
    if(!response.ok) return;
    const data=await response.json();
    if(cancelled) return;
    document.documentElement.dataset.tradingghTheme=data.theme==="retro"?"retro":"modern";
   }catch(error){
    console.error("TradingGH appearance sync failed",error);
   }
  };
  void syncTheme();
  const timer=window.setInterval(()=>{void syncTheme()},10000);
  return ()=>{cancelled=true;window.clearInterval(timer)};
 },[pathname]);

 if(pathname==="/login")return <>{children}</>;
 return <div className="app-shell"><Sidebar/><main className="main-content">{children}</main></div>;
}
