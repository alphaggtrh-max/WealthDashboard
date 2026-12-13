"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";

type IconLibrary = Record<string, string>;
type Identity = { appLogos?: IconLibrary; activeAppLogoId?: string | null; appLogo?: string | null; canCustomize?: boolean };

const makeId = () => `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const toDataUrl = (value: string) => value.trim().startsWith("<svg")
  ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value.trim())}`
  : value.trim();

function applyIcon(value?: string | null) {
  const icon = value || "/icon.svg";
  const type = icon.includes("svg") ? "image/svg+xml" : icon.startsWith("data:image/png") ? "image/png" : "image/*";
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach(link => {
    link.href = icon;
    link.type = type;
  });
}

export default function AppIconSettings() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [logos, setLogos] = useState<IconLibrary>({});
  const [activeId, setActiveId] = useState("");
  const [canCustomize, setCanCustomize] = useState(false);
  const [urlOrSvg, setUrlOrSvg] = useState("");
  const [message, setMessage] = useState("Loading shared app icon…");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/app-identity", { cache: "no-store", credentials: "same-origin" })
      .then(async response => {
        const data = await response.json().catch(() => ({})) as Identity;
        if (!response.ok) throw new Error("Shared icon settings are currently unavailable.");
        if (cancelled) return;
        const library = data.appLogos && typeof data.appLogos === "object" ? data.appLogos : {};
        setLogos(library);
        setCanCustomize(data.canCustomize === true);
        const selected = data.activeAppLogoId && library[data.activeAppLogoId] ? data.activeAppLogoId : Object.keys(library)[0] || "";
        setActiveId(selected);
        applyIcon(selected ? library[selected] : data.appLogo);
        setMessage(data.canCustomize ? "Changes are saved to the shared server and apply to both apps." : "Sign in with the owner TradingGH account to change the shared icon.");
      })
      .catch(error => { if (!cancelled) setMessage(error instanceof Error ? error.message : "Could not load the shared icon."); });
    return () => { cancelled = true; };
  }, []);

  const save = async (next: IconLibrary, selectedId: string) => {
    setBusy(true);
    setMessage("Saving to shared server…");
    try {
      const response = await fetch("/api/app-identity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ appLogos: next, activeAppLogoId: selectedId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Server save failed.");
      const serverLogos = data.appLogos && typeof data.appLogos === "object" ? data.appLogos as IconLibrary : next;
      const serverActive = typeof data.activeAppLogoId === "string" && serverLogos[data.activeAppLogoId] ? data.activeAppLogoId : selectedId;
      setLogos(serverLogos);
      setActiveId(serverActive);
      applyIcon(serverLogos[serverActive]);
      setMessage("Saved permanently on the shared server. WealthDashboard and TradingGH now use this icon.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the icon.");
    } finally {
      setBusy(false);
    }
  };

  const addIcon = (value: string) => {
    if (!canCustomize) return setMessage("Sign in with the owner TradingGH account to change the shared icon.");
    const icon = toDataUrl(value);
    if (!icon) return setMessage("Choose an image file, enter a direct image URL, or paste SVG code.");
    if (icon.length > 400000) return setMessage("Please use an image smaller than 300 KB.");
    if (/^https?:\/\//i.test(icon)) {
      try { const parsed = new URL(icon); if (!["http:", "https:"].includes(parsed.protocol)) throw new Error(); }
      catch { return setMessage("Enter a valid HTTP or HTTPS image URL."); }
    } else if (!icon.startsWith("data:image/")) {
      return setMessage("Use an image file, direct image URL, or SVG markup.");
    }
    const id = makeId();
    const next = { ...logos, [id]: icon };
    void save(next, id);
    setUrlOrSvg("");
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") && !file.name.toLowerCase().endsWith(".svg")) return setMessage("Please choose an image or SVG file.");
    if (file.size > 300000) return setMessage("Please use an image smaller than 300 KB.");
    const reader = new FileReader();
    reader.onerror = () => setMessage("Could not read the selected image.");
    reader.onload = () => { if (typeof reader.result === "string") addIcon(reader.result); };
    reader.readAsDataURL(file);
  };

  return <article className="card">
    <div className="card-heading"><div><h2>Shared app icon</h2><p>One permanent icon for WealthDashboard and the Trading interface.</p></div><span className={canCustomize ? "connected-tag" : "disconnected-tag"}>{canCustomize ? "OWNER ACCESS" : "READ ONLY"}</span></div>
    <p className="muted small">Icons are stored in the TradingGH server-side Redis settings, not just in this browser. Closing the app, clearing browser data, or switching devices will not remove the selected icon.</p>
    <div style={{display:"flex",flexWrap:"wrap",gap:12,alignItems:"center",marginTop:16}}>
      {activeId && logos[activeId] ? <img src={logos[activeId]} alt="Current shared app icon" style={{width:64,height:64,objectFit:"contain",borderRadius:12,background:"#0b1220",padding:8}}/> : <div style={{width:64,height:64,borderRadius:12,background:"#0b1220",display:"grid",placeItems:"center",fontSize:24}}>◈</div>}
      <div><strong>Current icon</strong><p className="muted small">{activeId ? "Selected server-wide" : "Using the default app icon"}</p></div>
    </div>
    {Object.keys(logos).length > 0 && <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:10,marginTop:16}}>
      {Object.entries(logos).map(([id,logo],index)=><button key={id} type="button" disabled={!canCustomize || busy} onClick={()=>void save(logos,id)} aria-pressed={activeId===id} style={{border:activeId===id?"1px solid #d6a84b":"1px solid var(--border, #334155)",borderRadius:12,padding:12,background:activeId===id?"rgba(214,168,75,.12)":"transparent",color:"inherit",cursor:canCustomize?"pointer":"default",display:"grid",justifyItems:"center",gap:8}}>
        <img src={logo} alt={`Saved icon ${index+1}`} style={{width:44,height:44,objectFit:"contain"}}/><span className="small">{activeId===id?"Currently selected":"Select icon"}</span>
      </button>)}
    </div>}
    <div style={{display:"flex",flexWrap:"wrap",gap:10,marginTop:16}}>
      <button className="button" type="button" disabled={!canCustomize || busy} onClick={()=>inputRef.current?.click()}>Upload icon</button>
      <input ref={inputRef} type="file" accept="image/*,.svg" hidden onChange={onFile}/>
    </div>
    <label style={{display:"block",marginTop:14}}><span className="muted small">Image URL or SVG code</span>
      <textarea value={urlOrSvg} disabled={!canCustomize || busy} onChange={event=>setUrlOrSvg(event.target.value)} placeholder="https://…/icon.png or paste <svg>…</svg>" rows={3} style={{display:"block",width:"100%",marginTop:6,background:"var(--input, #0b1220)",color:"inherit",border:"1px solid var(--border, #334155)",borderRadius:10,padding:10}}/>
    </label>
    <button className="button" type="button" disabled={!canCustomize || busy} onClick={()=>addIcon(urlOrSvg)} style={{marginTop:10}}>Save as new shared icon</button>
    <p className="muted small" role="status" aria-live="polite" style={{marginTop:12}}>{message}</p>
  </article>;
}
