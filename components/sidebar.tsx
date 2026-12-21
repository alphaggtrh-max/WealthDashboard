"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {useEffect,useRef,useState} from "react";

const groups=[
 {label:"MARKETS",items:[["Overview","/","◫"],["Watchlist","/watchlist","⌕"],["Research","/research","⌗"],["News & Macro","/news","◉"]]},
 {label:"MY WORKSPACE",items:[["Portfolio","/portfolio","▤"],["Trading","/trading","↗"],["Cash Flow & Budget","/income","€"],["Special Income","/bonuses","＋"],["Travel Planner","/trips","✈"],["Calculator","/calculator","∑"],["Connections","/settings","⚙"]]}
] as const;
type Account={email:string;username:string;avatarUrl:string|null};
const PROFILE_LOCAL_KEY="wealthdashboard-profile-local-v1";
export default function Sidebar(){
 const path=usePathname();
 const [theme,setTheme]=useState<"dark"|"light">("dark");
 const [account,setAccount]=useState<Account|null>(null);
 const [sharedAppLogo,setSharedAppLogo]=useState<string|null>(null);
 const [logoOpen,setLogoOpen]=useState(false);
 const [profileOpen,setProfileOpen]=useState(false);
 const [saving,setSaving]=useState(false);
 const [profileError,setProfileError]=useState("");
 const fileRef=useRef<HTMLInputElement>(null);
 useEffect(()=>{
  const saved=localStorage.getItem("wealth-terminal-theme"),next=saved==="light"?"light":"dark";
  setTheme(next);document.documentElement.dataset.theme=next;
  try{
   const local=localStorage.getItem(PROFILE_LOCAL_KEY);
   if(local){const data=JSON.parse(local);setAccount({email:data.email||"",username:data.username||"My account",avatarUrl:data.avatarUrl||null});}
  }catch{}
  fetch("/api/account/profile",{cache:"no-store"}).then(async r=>r.ok?r.json():null).then(data=>{
   if(!data)return;
   setAccount(old=>{const merged={email:data.email||old?.email||"",username:data.username||old?.username||"My account",avatarUrl:old?.avatarUrl||data.avatarUrl||null};try{localStorage.setItem(PROFILE_LOCAL_KEY,JSON.stringify(merged));}catch{}return merged;});
  }).catch(()=>{});
  const loadSharedLogo=()=>fetch("/api/app-identity",{cache:"no-store"}).then(async r=>r.ok?r.json():null).then(data=>{if(!data)return;const logos=data.appLogos&&typeof data.appLogos==="object"?data.appLogos:{};const selected=data.activeAppLogoId&&logos[data.activeAppLogoId]?logos[data.activeAppLogoId]:data.appLogo;if(typeof selected==="string"&&selected)setSharedAppLogo(selected);}).catch(()=>{});
  void loadSharedLogo();
  const logoPoll=window.setInterval(()=>{void loadSharedLogo()},10000);
  const onKeyDown=(event:KeyboardEvent)=>{if(event.key==="Escape")setLogoOpen(false)};
  window.addEventListener("keydown",onKeyDown);
  return ()=>{window.clearInterval(logoPoll);window.removeEventListener("keydown",onKeyDown)};
 },[]);
 async function logout(){await fetch("/api/auth/logout",{method:"POST"});window.location.assign("/login");}
 function toggleTheme(){const next=theme==="dark"?"light":"dark";setTheme(next);document.documentElement.dataset.theme=next;localStorage.setItem("wealth-terminal-theme",next);}
 async function uploadAvatar(file?:File){
  if(!file)return;
  if(!file.type.startsWith("image/")){setProfileError("Choose an image file.");return;}
  if(file.size>280000){setProfileError("Please use an image smaller than 280 KB.");return;}
  setSaving(true);setProfileError("");
  try{
   const dataUrl=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Image could not be read."));reader.readAsDataURL(file)});
   const next={email:account?.email||"",username:account?.username||"My account",avatarUrl:dataUrl};
   try{localStorage.setItem(PROFILE_LOCAL_KEY,JSON.stringify(next));}
   catch{throw new Error("The browser's local storage is full. Remove some stored site data and try again.");}
   setAccount(old=>old?{...old,avatarUrl:dataUrl}:old);
   try{
    const response=await fetch("/api/account/profile",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({avatarUrl:dataUrl})});
    const data=await response.json().catch(()=>({}));
    if(response.ok){
     const synced={...next,avatarUrl:data.avatarUrl||dataUrl};
     try{localStorage.setItem(PROFILE_LOCAL_KEY,JSON.stringify(synced));}catch{}
     setAccount(old=>old?{...old,avatarUrl:synced.avatarUrl}:old);
    }else{
     setProfileError("Bild lokal gespeichert. Cloud-Synchronisierung derzeit nicht verfügbar.");
    }
   }catch{
    setProfileError("Bild lokal gespeichert. Cloud-Synchronisierung derzeit nicht verfügbar.");
   }
  }catch(error){setProfileError(error instanceof Error?error.message:"Upload failed.");}
  finally{setSaving(false);if(fileRef.current)fileRef.current.value="";}
 }
 const initials=(account?.username||account?.email||"W").slice(0,1).toUpperCase();
 return <aside className="sidebar">
  <div className="brand"><button type="button" className="brand-mark-button" onClick={()=>setLogoOpen(true)} aria-label="Enlarge app logo" title="Click to enlarge logo"><span className="brand-mark">{account?.avatarUrl?<img src={account.avatarUrl} alt="Profile picture" style={{width:"100%",height:"100%",objectFit:"cover",padding:0,borderRadius:"inherit"}}/>:sharedAppLogo?<img src={sharedAppLogo} alt="" style={{width:"100%",height:"100%",objectFit:"contain",padding:3}}/>:"W"}</span></button><Link href="/" className="brand-name">WEALTH<span className="gold">TERMINAL</span><small>PERSONAL MARKET INTELLIGENCE</small></Link></div>
  <button type="button" className="wd-account-card" onClick={()=>setProfileOpen(true)} aria-label="Open shared account profile">
   {account?.avatarUrl?<img src={account.avatarUrl} alt="Profile" className="wd-account-avatar"/>:<span className="wd-account-avatar wd-account-initial">{initials}</span>}
   <span className="wd-account-copy"><b>{account?.username||"My account"}</b><small>{account?.email||"TradingGH account"}</small></span><span className="wd-account-open">↗</span>
  </button>
  <div className="side-status"><i/> SYSTEM ONLINE <span>·</span> PRIVATE WORKSPACE</div>
  <nav>{groups.map(g=><div className="nav-group" key={g.label}><div className="nav-label">{g.label}</div>{g.items.map(([label,href,icon])=><Link key={href} href={href} className={(path===href||(href==="/portfolio"&&path.startsWith("/portfolio"))||(href==="/research"&&path==="/research")||(href==="/news"&&path==="/news")||(href==="/settings"&&path==="/settings"))?"nav-link active":"nav-link"}><span className="nav-icon">{icon}</span>{label}</Link>)}</div>)}</nav>
  <div className="sidebar-bottom">
   <button type="button" className="theme-toggle" onClick={toggleTheme}><span className="theme-toggle-icon">{theme==="dark"?"☼":"☾"}</span><span>{theme==="dark"?"Light appearance":"Dark appearance"}</span><span className="theme-toggle-state">{theme==="dark"?"OFF":"ON"}</span></button>
   <div className="connection-card"><div className="connection-title">DATA CONNECTIONS</div><div><i className="status-dot"/> EODHD / Finnhub</div><div><i className="status-dot"/> Trading 212 API</div><Link href="/settings">Manage connections →</Link></div>
   <button type="button" className="sidebar-logout" onClick={logout}>↪ Sign out</button><div className="sidebar-foot">WEALTH TERMINAL <span>v2.0</span></div>
  </div>
  {logoOpen&&<div className="wd-logo-backdrop" role="presentation" onClick={()=>setLogoOpen(false)}><section className="wd-logo-preview" role="dialog" aria-modal="true" aria-label="Enlarged app logo" onClick={e=>e.stopPropagation()}><button className="wd-profile-close" type="button" onClick={()=>setLogoOpen(false)} aria-label="Close">×</button>{account?.avatarUrl?<img src={account.avatarUrl} alt="Profile picture enlarged" style={{width:"100%",height:"100%",objectFit:"contain",borderRadius:"16px"}}/>:sharedAppLogo?<img src={sharedAppLogo} alt="Shared app logo enlarged"/>:<span className="wd-logo-fallback">W</span>}</section></div>}
  {profileOpen&&<div className="wd-profile-backdrop" role="presentation" onClick={()=>setProfileOpen(false)}>
   <section className="wd-profile-modal" role="dialog" aria-modal="true" aria-label="Shared account profile" onClick={e=>e.stopPropagation()}>
    <button className="wd-profile-close" type="button" onClick={()=>setProfileOpen(false)} aria-label="Close">×</button>
    <button type="button" className="wd-profile-large-avatar" onClick={()=>fileRef.current?.click()} title="Change profile picture">
     {account?.avatarUrl?<img src={account.avatarUrl} alt="Enlarged profile"/>:<span>{initials}</span>}
    </button>
    <h2>{account?.username||"My account"}</h2><p>{account?.email}</p>
    <button className="button button-primary wd-profile-upload" type="button" onClick={()=>fileRef.current?.click()} disabled={saving}>{saving?"Saving…":"Change profile picture"}</button>
    <input ref={fileRef} type="file" accept="image/*" hidden onChange={e=>void uploadAvatar(e.target.files?.[0])}/>
    {profileError&&<div className="site-login-error" role="alert">{profileError}</div>}
    <small>Profile shared with TradingGH. Click the picture to enlarge it.</small>
   </section>
  </div>}
 </aside>;
}
