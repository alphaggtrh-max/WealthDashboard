"use client";
import { FormEvent, useEffect, useState } from "react";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  const [next, setNext] = useState("/");
  const [lockSeconds, setLockSeconds] = useState(0);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setSetup(q.get("setup") === "1");
    const target = q.get("next") || "/";
    setNext(target.startsWith("/") && !target.startsWith("//") ? target : "/");

    fetch("/api/auth/login", { cache: "no-store" })
      .then(async response => response.ok ? response.json() : null)
      .then(data => {
        if (data?.locked && Number(data.retryAfter) > 0) {
          setLockSeconds(Math.ceil(Number(data.retryAfter)));
          setError("Too many failed attempts. Password entry is temporarily locked.");
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockSeconds(current => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds > 0]);

  useEffect(() => {
    if (lockSeconds === 0 && error.startsWith("Too many failed attempts")) {
      setError("");
    }
  }, [lockSeconds, error]);

  function formatTime(seconds: number) {
    const minutes = Math.floor(seconds / 60);
    const remaining = seconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lockSeconds > 0) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password })
      });
      const data = await response.json();
      if (response.status === 429) {
        const seconds = Math.max(1, Number(data.retryAfter) || 900);
        setLockSeconds(seconds);
        setPassword("");
        setError("Too many failed attempts. Password entry is locked.");
        return;
      }
      if (!response.ok) throw new Error(data.error || "Unable to sign in.");
      window.location.assign(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  const locked = lockSeconds > 0;

  return (
    <main className="site-login-wrap">
      <section className="site-login-card">
        <div className="site-login-mark">W</div>
        <div className="site-login-eyebrow">PRIVATE FINANCIAL WORKSPACE</div>
        <h1>WealthDashboard</h1>
        <p>{setup ? "Password protection needs to be configured before the site can be accessed." : "Enter your password to access your private market terminal."}</p>
        {setup ? (
          <div className="site-login-setup">
            <b>One-time setup required</b>
            <span>Add <code>SITE_PASSWORD</code> and <code>SITE_AUTH_SECRET</code> as Production environment variables in Vercel, then redeploy.</span>
          </div>
        ) : (
          <form onSubmit={submit}>
            <label htmlFor="site-password">PASSWORD</label>
            <input
              id="site-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={event => setPassword(event.target.value)}
              placeholder={locked ? "Password entry temporarily locked" : "Enter access password"}
              required
              disabled={locked || busy}
            />
            <button type="submit" disabled={busy || locked || !password}>
              {locked ? `Locked · ${formatTime(lockSeconds)}` : busy ? "Checking…" : "Unlock workspace"}
            </button>
            {locked && (
              <div className="site-login-error" role="status">
                Too many login attempts. The password field is disabled for 15 minutes.
                <strong style={{ display: "block", marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
                  Try again in {formatTime(lockSeconds)}
                </strong>
              </div>
            )}
            {error && !locked && <div className="site-login-error" role="alert">{error}</div>}
          </form>
        )}
        <small>Protected access · Secure session expires after 7 days</small>
      </section>
    </main>
  );
}
