"use client";
import { FormEvent, useEffect, useState } from "react";

export default function LoginPage() {
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [setup,setSetup]=useState(false);
  const [next,setNext]=useState("/");
  useEffect(()=>{const q=new URLSearchParams(window.location.search);setSetup(q.get("setup")==="1");const target=q.get("next")||"/";setNext(target.startsWith("/")&&!target.startsWith("//")?target:"/");},[]);
  async function submit(event:FormEvent){
    event.preventDefault();setBusy(true);setError("");
    try{
      const response=await fetch("/api/auth/shared-login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Unable to sign in.");
      window.location.assign(next);
    }catch(caught){setError(caught instanceof Error?caught.message:"Unable to sign in.");}
    finally{setBusy(false);}
  }
  return <main className="site-login-wrap"><section className="site-login-card">
    <div className="site-login-mark">W</div><div className="site-login-eyebrow">PRIVATE FINANCIAL WORKSPACE</div>
    <h1>WealthDashboard</h1><p>Sign in with the same account you use for TradingGH. Your profile and preferences are shared between both apps.</p>
    {setup?<div className="site-login-setup"><b>Authentication needs configuration</b><span>Add <code>SITE_AUTH_SECRET</code> to the WealthDashboard Production environment in Vercel, then redeploy.</span></div>:
    <form onSubmit={submit}>
      <label htmlFor="account-email">EMAIL</label><input id="account-email" type="email" autoComplete="username" autoFocus required value={email} onChange={e=>setEmail(e.target.value)} placeholder="TradingGH email" disabled={busy}/>
      <label htmlFor="account-password">PASSWORD</label><input id="account-password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="TradingGH password" disabled={busy}/>
      <button type="submit" disabled={busy||!email||!password}>{busy?"Signing in…":"Sign in"}</button>
      {error&&<div className="site-login-error" role="alert">{error}</div>}
    </form>}
    <small>One account · Shared profile · Secure sign-in</small>
  </section></main>;
}
