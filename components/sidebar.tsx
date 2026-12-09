"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
const groups=[{label:"MARKETS",items:[["Overview","/","◫"],["Watchlist","/watchlist","⌕"],["Research","/research","⌗"],["News & Macro","/news","◉"]]},{label:"MY WORKSPACE",items:[["Portfolio","/portfolio","▤"],["Cash Flow & Budget","/income","€"],["Travel Planner","/trips","✈"],["Calculator","/calculator","∑"],["Connections","/settings","⚙"]]}];
export default function Sidebar(){
 const path=usePathname();
 const [theme,setTheme]=useState<"dark"|"light">("dark");
 useEffect(()=>{const saved=localStorage.getItem("wealth-terminal-theme");const next=saved==="light"?"light":"dark";setTheme(next);document.documentElement.dataset.theme=next;},[]);
 async function logout(){await fetch("/api/auth/logout",{method:"POST"});window.location.assign("/login");}
 function toggleTheme(){const next=theme==="dark"?"light":"dark";setTheme(next);document.documentElement.dataset.theme=next;localStorage.setItem("wealth-terminal-theme",next);}
 return <aside className="sidebar"><Link href="/" className="brand"><span className="brand-mark">W</span><span>WEALTH<span className="gold">TERMINAL</span><small>PERSONAL MARKET INTELLIGENCE</small></span></Link><div className="side-status"><i/> SYSTEM ONLINE <span>·</span> PRIVATE WORKSPACE</div><nav>{groups.map(g=><div className="nav-group" key={g.label}><div className="nav-label">{g.label}</div>{g.items.map(([label,href,icon])=><Link key={href} href={href} className={(path===href || (href==="/portfolio"&&path.startsWith("/portfolio")) || (href==="/research"&&path==="/research") || (href==="/news"&&path==="/news") || (href==="/settings"&&path==="/settings"))?"nav-link active":"nav-link"}><span className="nav-icon">{icon}</span>{label}</Link>)}</div>)}</nav><div className="sidebar-bottom"><button type="button" className="theme-toggle" onClick={toggleTheme}><span className="theme-toggle-icon">{theme==="dark"?"☼":"☾"}</span><span>{theme==="dark"?"Light appearance":"Dark appearance"}</span><span className="theme-toggle-state">{theme==="dark"?"OFF":"ON"}</span></button><div className="connection-card"><div className="connection-title">DATA CONNECTIONS</div><div><i className="status-dot"/> EODHD / Finnhub</div><div><i className="status-dot"/> Trading 212 API</div><Link href="/settings">Manage connections →</Link></div><button type="button" className="sidebar-logout" onClick={logout}>↪ Sign out</button><div className="sidebar-foot">WEALTH TERMINAL <span>v2.0</span></div></div></aside>
}
