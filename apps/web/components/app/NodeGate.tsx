"use client";

// Unlock this browser's Fiber node from any screen. Shows a one-line status
// when the node is already running.

import { useEffect, useState } from "react";
import Link from "next/link";
import { L, useLang } from "@/lib/lang";
import { WALLET_ID, loadSdk, startNode, useBrowserNode } from "@/lib/browserNode";

export function NodeGate({ compact = false }: { compact?: boolean }) {
  const { lang } = useLang();
  const { phase, info, error } = useBrowserNode();
  const [support, setSupport] = useState<{ passkey: boolean; configured: boolean; isolated: boolean } | null>(null);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.crossOriginIsolated) { setSupport({ passkey: false, configured: false, isolated: false }); return; }
    // Show the card at once; the passkey check can be slow or never answer in
    // some browsers, so it only refines the default after the fact.
    const pw = localStorage.getItem("aldgate:wallet-mode") === "password";
    setUsePassword(pw);
    setSupport({ passkey: true, configured: false, isolated: true });
    const timeout = new Promise<null>((r) => setTimeout(() => r(null), 3000));
    loadSdk().then(async (m) => {
      const s = await Promise.race([m.PasskeyCredentialProvider.getSupportStatus(), timeout]);
      if (!s) return;
      const configured = new m.PasskeyCredentialProvider(WALLET_ID).isConfigured();
      setUsePassword(pw || !s.supported);
      setSupport({ passkey: s.supported, configured, isolated: true });
    }).catch(() => setUsePassword(true));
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
    return <p className="card p-4 text-sm text-muted"><L id="Muat ulang halaman ini sekali untuk menyalakan node di browser." en="Reload this page once to run the node in your browser." /></p>;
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
