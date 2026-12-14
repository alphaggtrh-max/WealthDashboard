"use client";
import { useEffect, useRef, useState } from "react";
type Settings={appName:string;appLogo:string|null;appLogos:Record<string,string>;activeAppLogoId:string|null;passwordConfigured:boolean};
const makeId=()=>`logo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;
const normalize=(value:string)=>{
 const trimmed=value.replace(/^\uFEFF/,"").trim();
 const svgStart=trimmed.search(/<(?:\?xml|svg)\b/i);
 if(svgStart>=0&&/<svg\b/i.test(trimmed.slice(svgStart))){
  const markup=trimmed.slice(svgStart);
  if(/<script\b|<foreignObject\b|\son[a-z]+\s*=|javascript:|<\!ENTITY/i.test(markup))throw new Error("SVG contains active or external content. Please use a static SVG logo.");
  return \`data:image/svg+xml;charset=utf-8,\${encodeURIComponent(markup)}\`;
 }
 return trimmed;
};
 const trimmed=value.replace(/^\\uFEFF/,"").trim();
 const svgStart=trimmed.search(/<(?:\\?xml|svg)\\b/i);
 if(svgStart>=0&&/<svg\\b/i.test(trimmed.slice(svgStart))){
  const markup=trimmed.slice(svgStart);
  if(/<script\\b|<foreignObject\\b|\\son[a-z]+\\s*=|javascript:|<\\!ENTITY/i.test(markup))throw new Error("SVG contains active or external content. Please use a static SVG logo.");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
 }
 return trimmed;
};
export default function AppIconSettings(){
 const fileRef=useRef<HTMLInputElement>(null);
 const [data,setData]=useState<Settings>({appName:"WEALTH TERMINAL",appLogo:null,appLogos:{},activeAppLogoId:null,passwordConfigured:false});
 const [svg,setSvg]=useState("");const [name,setName]=useState("WEALTH TERMINAL");
 const [currentPassword,setCurrentPassword]=useState("");const [newPassword,setNewPassword]=useState("");const [confirmPassword,setConfirmPassword]=useState("");
 const [message,setMessage]=useState("Loading your workspace settings…");const [busy,setBusy]=useState(false);
 const apply=(logo:string|null)=>{if(!logo)return;document.querySelectorAll<HTMLLinkElement>('link[rel="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]').forEach(x=>{x.href=logo;x.type=logo.includes("svg")?"image/svg+xml":"image/*"})};
 const load=async()=>{const r=await fetch("/api/workspace-settings",{cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Settings could not be loaded.");setData(d);setName(d.appName||"WEALTH TERMINAL");apply(d.appLogo)};
 useEffect(()=>{load().then(()=>setMessage("Settings are stored in your WealthDashboard database.")).catch(e=>setMessage(e.message))},[]);
 const save=async(patch:Record<string,unknown>,success="Saved to your WealthDashboard database.")=>{setBusy(true);setMessage("Saving…");try{const r=await fetch("/api/workspace-settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Save failed.");setData(old=>({...old,...d,...patch}));if(typeof d.appLogo==="string")apply(d.appLogo);setMessage(success)}catch(e){setMessage(e instanceof Error?e.message:"Save failed.")}finally{setBusy(false)}};
 const addLogo=(raw:string)=>{let value:string;try{value=normalize(raw)}catch(e){setMessage(e instanceof Error?e.message:"Invalid SVG.");return}if(!/^(data:image\\/(?:png|jpeg|webp|gif|svg\\+xml);|https?:\\/\\/)/i.test(value)){setMessage("Choose PNG, JPG, WEBP, GIF or SVG, enter an image URL, or paste complete SVG markup.");return}if(value.length>400000){setMessage("Please use a logo smaller than 300 KB.");return}const id=makeId();const logos={...data.appLogos,[id]:value};void save({appLogos:logos,activeAppLogoId:id,appLogo:value})};
 const upload=(file?:File)=>{if(!file)return;if(!file.type.startsWith("image/")&&!file.name.toLowerCase().endsWith(".svg")){setMessage("Please choose an image or SVG file.");return}if(file.size>300000){setMessage("Please use a file smaller than 300 KB.");return}const reader=new FileReader();reader.onload=()=>{if(typeof reader.result==="string")addLogo(reader.result)};reader.onerror=()=>setMessage("Could not read the file.");reader.readAsDataURL(file)};
 const changePassword=()=>{if(newPassword.length<10){setMessage("Use at least 10 characters for the new password.");return}if(newPassword!==confirmPassword){setMessage("The new passwords do not match.");return}void save({currentPassword,newPassword},"Password changed. Use the new password next time you sign in.");setCurrentPassword("");setNewPassword("");setConfirmPassword("")};
 return <article className="card">
  <div className="card-heading"><div><h2>WealthDashboard identity & security</h2><p>Manage this workspace independently of TradingGH.</p></div><span className="connected-tag">NEON DATABASE</span></div>
  <p className="muted small">Your password, app name and logo are saved directly in WealthDashboard. TradingGH being offline will not block these settings.</p>
  <h3 style={{marginTop:20}}>Workspace logo</h3>
  <div style={{display:"flex",alignItems:"center",gap:14,marginTop:10}}>{data.appLogo?<img src={data.appLogo} alt="Current logo" style={{width:68,height:68,objectFit:"contain",background:"#101722",borderRadius:12,padding:8}}/>:<div style={{width:68,height:68,display:"grid",placeItems:"center",background:"#101722",borderRadius:12}}>W</div>}<div><b>{name}</b><p className="muted small">PNG, JPG, WEBP, GIF or SVG</p></div></div>
  <label style={{display:"block",marginTop:14}}><span className="muted small">Workspace name</span><input value={name} maxLength={80} onChange={e=>setName(e.target.value)} style={{display:"block",width:"100%",marginTop:6,padding:10,borderRadius:8}}/></label>
  <button className="button" type="button" disabled={busy} onClick={()=>void save({appName:name},"Workspace name saved.")} style={{marginTop:8}}>Save name</button>
  <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:12}}><button className="button" type="button" disabled={busy} onClick={()=>fileRef.current?.click()}>Upload image / SVG</button><input ref={fileRef} hidden type="file" accept="image/*,.svg" onChange={e=>{upload(e.target.files?.[0]);e.currentTarget.value=""}}/></div>
  <label style={{display:"block",marginTop:12}}><span className="muted small">Or paste SVG markup / image URL</span><textarea rows={4} value={svg} onChange={e=>setSvg(e.target.value)} placeholder="<svg …>…</svg> or https://…" style={{display:"block",width:"100%",marginTop:6,padding:10,borderRadius:8}}/></label>
  <button className="button" type="button" disabled={busy||!svg.trim()} onClick={()=>{addLogo(svg);setSvg("")}} style={{marginTop:8}}>Save logo</button>
  {Object.entries(data.appLogos||{}).length>0&&<div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:14}}>{Object.entries(data.appLogos).map(([id,logo])=><button key={id} type="button" disabled={busy} onClick={()=>void save({activeAppLogoId:id,appLogo:logo},"Logo selected.")} style={{padding:8,borderRadius:10,border:data.activeAppLogoId===id?"2px solid #d6a84b":"1px solid #475569",background:"transparent"}}><img src={logo} alt="Saved logo" style={{width:48,height:48,objectFit:"contain"}}/></button>)}</div>}
  <hr style={{margin:"24px 0",borderColor:"var(--border,#334155)"}}/>
  <h3>Workspace password</h3><p className="muted small">Set a new password here. It is stored as a salted password hash in Neon, not as plain text.</p>
  <label style={{display:"block",marginTop:10}}><span className="muted small">Current password</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} style={{display:"block",width:"100%",marginTop:5,padding:10,borderRadius:8}}/></label>
  <label style={{display:"block",marginTop:10}}><span className="muted small">New password (at least 10 characters)</span><input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} style={{display:"block",width:"100%",marginTop:5,padding:10,borderRadius:8}}/></label>
  <label style={{display:"block",marginTop:10}}><span className="muted small">Confirm new password</span><input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} style={{display:"block",width:"100%",marginTop:5,padding:10,borderRadius:8}}/></label>
  <button className="button" type="button" disabled={busy||!currentPassword||!newPassword||!confirmPassword} onClick={changePassword} style={{marginTop:12}}>Change workspace password</button>
  <p className="muted small" role="status" aria-live="polite" style={{marginTop:14}}>{message}</p>
 </article>
}
