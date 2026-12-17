"use client";

// Unlock this browser's Fiber node from any screen. Shows a one-line status
// when the node is already running.

import { useEffect, useState } from "react";
import Link from "next/link";
import { L, useLang } from "@/lib/lang";
import { startNode, useBrowserNode } from "@/lib/browserNode";

export function NodeGate({ compact = false }: { compact?: boolean }) {
  const { lang } = useLang();
  const { phase, info, error } = useBrowserNode();
  const [support, setSupport] = useState<{ passkey: boolean; configured: boolean; isolated: boolean } | null>(null);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.crossOriginIsolated) { setSupport({ passkey: false, configured: false, isolated: false }); return; }
    // Decide from the browser alone. The Fiber SDK is a 16 MB file (WASM
    // inlined); it loads only when the member presses start, never on page open.
    const mode = localStorage.getItem("aldgate:wallet-mode");
    const passkey = typeof window.PublicKeyCredential === "function" && window.isSecureContext && !/^\d+\.\d+\.\d+\.\d+$/.test(location.hostname);
    setUsePassword(mode === "password" || !passkey);
    setSupport({ passkey, configured: mode === "passkey" && !!localStorage.getItem("aldgate:node"), isolated: true });
  }, []);

  if (phase === "running" && info) {
    return (
      <div className={`flex items-center gap-2 text-sm ${compact ? "" : "card p-4"}`}>
        <span className="h-2.5 w-2.5 animate-pulse-dot rounded-full bg-jade" />
        <span className="font-semibold"><L id="Node Fiber-mu menyala" en="Your Fiber node is on" /></span>
        <span className="hash truncate text-muted">{info.pubkey.slice(0, 10)}…</span>
        <Link href="/dompet" className="ml-auto text-xs font-semibold text-jade underline"><L id="Dompet" en="Wallet" /></Link>
      </div>
    );
  }
  if (!support) return null;
  if (!support.isolated) {
    return <IsolationReload />;
  }

  const go = async () => {
    localStorage.setItem("aldgate:wallet-mode", usePassword ? "password" : "passkey");
    await startNode({ usePassword, password, lang }).catch(() => undefined);
  };

  return (
    <div className="card p-5">
      <p className="font-bold"><L id="Buka dompet Fiber-mu" en="Open your Fiber wallet" /></p>
      <p className="mt-1 text-sm text-muted">
        <L id="Setoran dibayar dari node di browser ini, dan pot diterima di sini juga. Aldgate tidak pernah memegang uangmu."
          en="Shares are paid from the node in this browser, and the pot is received here too. Aldgate never holds your money." />
      </p>
      {usePassword && (
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password"
          onKeyDown={(e) => { if (e.key === "Enter" && phase !== "starting") go(); }}
          placeholder={lang === "en" ? "Wallet password" : "Kata sandi dompet"}
          className="mt-3 h-11 w-full rounded-2xl border border-line bg-paper px-4 text-sm outline-none focus:border-jade" />
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button onClick={go} disabled={phase === "starting"} className="btn btn-primary h-10 text-sm disabled:opacity-50">
          {phase === "starting" ? <L id="Menyalakan…" en="Starting…" /> : support.configured && !usePassword ? <L id="Buka dengan passkey" en="Unlock with passkey" /> : <L id="Nyalakan node" en="Start the node" />}
        </button>
        {support.passkey && (
          <button onClick={() => setUsePassword((v) => !v)} className="text-xs font-semibold text-jade underline">
            {usePassword ? <L id="Pakai passkey" en="Use a passkey" /> : <L id="Pakai kata sandi" en="Use a password" />}
          </button>
        )}
      </div>
      {phase === "starting" && <p className="mt-2 text-xs text-muted"><L id="Pertama kali butuh 10 sampai 30 detik." en="The first start takes 10 to 30 seconds." /></p>}
      {error && <p className="mt-2 text-sm text-signal">{error}</p>}
    </div>
  );
}

// The browser node needs cross-origin isolation, which the headers only give on
// a full page load. Arriving through a client-side link skips them, so reload
// once by ourselves (guarded, so a browser that never isolates is not looped).
function IsolationReload() {
  const [tried, setTried] = useState(false);
  useEffect(() => {
    const key = "aldgate:isolation-reload:" + location.pathname;
    if (sessionStorage.getItem(key)) { setTried(true); return; }
    sessionStorage.setItem(key, "1");
    location.reload();
  }, []);
  return (
    <p className="card p-4 text-sm text-muted">
      {tried
        ? <L id="Browser ini belum bisa menjalankan node. Muat ulang halaman, atau coba Chrome terbaru." en="This browser could not run the node yet. Reload the page, or try a recent Chrome." />
        : <L id="Menyiapkan node di browser…" en="Getting the node ready in your browser…" />}
    </p>
  );
}
