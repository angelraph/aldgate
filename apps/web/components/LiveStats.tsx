"use client";

// Stripe-style live numbers. When the Aldgate coordinator is reachable the
// numbers come from it and update every few seconds. Otherwise we show the last
// recorded testnet run and say so plainly.

import { useEffect, useRef, useState } from "react";
import { L } from "@/lib/lang";

export interface Stats {
  roundsSettled: number;
  sharesSettled: number;
  sharesRefunded: number;
  ledgerEvents: number;
  medianSettleSeconds: number;
}

import { TESTNET_API as API } from "@/lib/chain";

export function LiveStats({ recorded, dark = false }: { recorded: Stats & { recordedAt: string }; dark?: boolean }) {
  const [stats, setStats] = useState<Stats>(recorded);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!API) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`${API}/stats`, { cache: "no-store" });
        if (!r.ok) throw new Error();
        const s = (await r.json()) as Stats;
        if (!stop) {
          setStats(s);
          setLive(true);
        }
      } catch {
        if (!stop) setLive(false);
      }
    };
    // First fetch waits until the page has painted and the browser is idle, so
    // the live numbers never compete with the first screen. Polling pauses
    // while the tab is hidden.
    const idle = (cb: () => void) =>
      typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(cb, { timeout: 2000 }) : setTimeout(cb, 300);
    let id: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (stop || id || document.visibilityState !== "visible") return;
      tick();
      id = setInterval(tick, 5000);
    };
    const pause = () => {
      if (id) clearInterval(id);
      id = undefined;
    };
    const onVis = () => (document.visibilityState === "visible" ? start() : pause());
    idle(start);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop = true;
      pause();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const items = [
    { v: stats.roundsSettled, id: "Putaran lunas", en: "Rounds settled" },
    { v: stats.sharesSettled, id: "Setoran sampai ke penerima", en: "Shares delivered" },
    { v: stats.sharesRefunded, id: "Setoran dikembalikan utuh", en: "Shares refunded in full" },
    { v: stats.medianSettleSeconds, id: "Detik dari buka sampai lunas", en: "Seconds, open to settled", suffix: "s" },
  ];

  return (
    <div>
      <div className={`grid grid-cols-2 gap-px overflow-hidden rounded-3xl md:grid-cols-4 ${dark ? "bg-line-dark" : "bg-line"}`}>
        {items.map((it) => (
          <div key={it.en} className={`p-5 sm:p-7 ${dark ? "bg-ink-2" : "bg-white"}`}>
            <p className={`font-mono text-4xl font-bold tabular-nums sm:text-5xl ${dark ? "text-white" : ""}`}>
              <CountUp to={it.v} />
              {it.suffix ?? ""}
            </p>
            <p className={`mt-2 text-sm ${dark ? "text-muted-dark" : "text-muted"}`}>
              <L id={it.id} en={it.en} />
            </p>
          </div>
        ))}
      </div>
      <p className={`mt-3 flex items-center gap-2 text-xs ${dark ? "text-muted-dark" : "text-muted"}`}>
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${live ? "animate-pulse-dot bg-jade-bright" : "bg-brass"}`} />
        {live ? (
          <L id="Langsung dari node Aldgate di CKB testnet" en="Live from the Aldgate nodes on CKB testnet" />
        ) : (
          <L
            id={`Rekaman testnet terakhir, ${new Date(recorded.recordedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`}
            en={`Last recorded testnet run, ${new Date(recorded.recordedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`}
          />
        )}
      </p>
    </div>
  );
}

// The real number is in the HTML from the start (crawlers, link previews, slow
// phones and readers without JavaScript never see a zero). When the live
// figure changes, it rolls from the old value to the new one.
function CountUp({ to }: { to: number }) {
  const [v, setV] = useState(to);
  const shown = useRef(to);
  useEffect(() => {
    const from = shown.current;
    if (from === to) return;
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 700);
      const x = from + (to - from) * (1 - Math.pow(1 - k, 3));
      shown.current = x;
      setV(x);
      if (k < 1) raf = requestAnimationFrame(step);
      else shown.current = to;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <span>{Number.isInteger(to) ? Math.round(v) : v.toFixed(1)}</span>;
}
