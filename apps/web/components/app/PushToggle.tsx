"use client";

import { useEffect, useState } from "react";
import { L } from "@/lib/lang";
import { enablePush, pushState, syncPush, type PushState } from "@/lib/push";

/** "Turn on alerts" card for a member. Shown on the circle page. */
export function PushToggle({ token }: { token: string }) {
  const [s, setS] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    pushState().then((x) => {
      setS(x);
      if (x === "on") syncPush(token).catch(() => undefined);
    }).catch(() => setS("unsupported"));
  }, [token]);

  if (s === null || s === "on") {
    return s === "on"
      ? <p className="text-xs text-jade">✓ <L id="Notifikasi menyala di perangkat ini." en="Alerts are on for this device." /></p>
      : null;
  }

  const ios = typeof navigator !== "undefined" && /iPhone|iPad/.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches;

  return (
    <div className="card p-5 text-sm">
      <p className="font-bold"><L id="Jangan sampai lupa setor" en="Never miss a payment" /></p>
      <p className="mt-1 text-muted">
        <L id="Aldgate memberi tahu saat waktunya setor, saat pot kamu terkumpul, dan saat putaran lunas atau kembali."
          en="Aldgate tells you when it is time to pay, when your pot is ready, and when a round pays out or refunds." />
      </p>
      {s === "unsupported" && (
        <p className="mt-2 text-muted">
          {ios
            ? <L id="Di iPhone, tekan Bagikan lalu Tambah ke Layar Utama, lalu buka Aldgate dari ikonnya." en="On iPhone, tap Share then Add to Home Screen, and open Aldgate from its icon." />
            : <L id="Browser ini tidak mendukung notifikasi. Pengingat tetap datang lewat WhatsApp dari bendahara." en="This browser does not support alerts. Reminders still come over WhatsApp from the treasurer." />}
        </p>
      )}
      {s === "denied" && (
        <p className="mt-2 text-muted"><L id="Notifikasi diblokir. Izinkan lewat ikon gembok di bilah alamat." en="Alerts are blocked. Allow them from the lock icon in the address bar." /></p>
      )}
      {s === "waiting" && (
        <p className="mt-2 text-muted"><L id="Browser belum menjawab. Cari ikon lonceng di bilah alamat, pilih Izinkan, lalu tekan tombol ini lagi." en="The browser has not answered yet. Look for the bell icon in the address bar, choose Allow, then press this button again." /></p>
      )}
      {(s === "off" || s === "waiting") && (
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErr("");
            try { setS(await enablePush()); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
          }}
          className="btn btn-primary mt-3 h-10 text-sm disabled:opacity-50"
        >
          {busy ? <L id="Menyalakan…" en="Turning on…" /> : <L id="Nyalakan notifikasi" en="Turn on alerts" />}
        </button>
      )}
      {err && <p className="mt-2 text-signal">{err}</p>}
    </div>
  );
}
