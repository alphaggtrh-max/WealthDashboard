"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const TRADINGGH_URL = "https://trading-bot-personal-ten.vercel.app/";
const TRADINGGH_ORIGIN = "https://trading-bot-personal-ten.vercel.app";

export default function TradingWorkspacePage() {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const ssoRequestRef = useRef(false);
  const [ssoStatus, setSsoStatus] = useState("Connecting your TradingGH account…");

  const syncEmbeddedSession = useCallback(async () => {
    if (ssoRequestRef.current) return;
    ssoRequestRef.current = true;
    const frame = frameRef.current;
    if (!frame?.contentWindow) {
      ssoRequestRef.current = false;
      return;
    }

    setSsoStatus("Authorizing your existing TradingGH account…");
    try {
      const response = await fetch("/api/tradinggh-sso", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Single sign-on failed.");
      frame.contentWindow.postMessage({
        type: "WEALTHDASHBOARD_TRADINGGH_SSO",
        session: data,
      }, TRADINGGH_ORIGIN);
      // Wait for TradingGH to verify the JWT and acknowledge it before showing
      // the embedded account as connected.
    } catch (error) {
      ssoRequestRef.current = false;
      setSsoStatus(error instanceof Error ? error.message : "TradingGH sign-in could not be completed.");
    }
  }, []);

  useEffect(() => {
    const receiveMessage = (event: MessageEvent) => {
      if (
        event.origin !== TRADINGGH_ORIGIN ||
        event.source !== frameRef.current?.contentWindow
      ) return;

      if (event.data?.type === "TRADINGGH_SSO_READY") {
        void syncEmbeddedSession();
      } else if (event.data?.type === "TRADINGGH_SSO_AUTHENTICATED") {
        ssoRequestRef.current = false;
        setSsoStatus("Connected to your TradingGH account.");
      }
    };
    window.addEventListener("message", receiveMessage);
    return () => window.removeEventListener("message", receiveMessage);
  }, [syncEmbeddedSession]);

  return (
    <section className="trading-workspace">
      <header className="page-header">
        <div>
          <div className="eyebrow">CFD JOURNAL · PERFORMANCE & REVIEW</div>
          <h1>Trading Workspace</h1>
          <p className="muted">Your TradingGH journal, integrated with the standalone interface and shared cloud database.</p>
        </div>
        <div className="header-actions">
          <a className="button" href={TRADINGGH_URL} target="_blank" rel="noopener noreferrer">
            Open standalone ↗
          </a>
        </div>
      </header>

      <div className="trading-workspace-note">
        <span className="trading-workspace-note-dot" />
        {ssoStatus} Trade history and imported special income are stored in the TradingGH cloud database, not browser storage.
      </div>

      <div className="trading-workspace-frame">
        <iframe
          ref={frameRef}
          title="TradingGH CFD trading journal"
          src={TRADINGGH_URL}
          onLoad={() => setSsoStatus("TradingGH loaded. Waiting for secure account authorization…")}
          allow="clipboard-read; clipboard-write; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>

      <style jsx>{`
        .trading-workspace { min-width: 0; }
        .trading-workspace .page-header { align-items: center; }
        .trading-workspace-note {
          display: flex;
          align-items: center;
          gap: 9px;
          color: #9aabba;
          font-size: 11px;
          line-height: 1.5;
          margin: -7px 0 14px;
          padding: 10px 12px;
          border: 1px solid #263746;
          border-radius: 8px;
          background: rgba(17, 29, 41, .72);
        }
        .trading-workspace-note-dot {
          flex: 0 0 7px;
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #49d5a2;
          box-shadow: 0 0 10px rgba(73, 213, 162, .45);
        }
        .trading-workspace-frame {
          width: 100%;
          height: calc(100vh - 190px);
          min-height: 720px;
          overflow: hidden;
          border: 1px solid #263746;
          border-radius: 12px;
          background: #080e15;
          box-shadow: 0 18px 48px rgba(0, 0, 0, .22);
        }
        .trading-workspace-frame iframe {
          display: block;
          width: 100%;
          height: 100%;
          border: 0;
          background: #080e15;
        }
        @media (max-width: 700px) {
          .trading-workspace .page-header { align-items: flex-start; flex-direction: column; }
          .trading-workspace-frame { height: calc(100vh - 230px); min-height: 650px; }
        }
      `}</style>
    </section>
  );
}
