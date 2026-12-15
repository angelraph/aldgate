"use client";

// The product as the illustration (Stripe and Linear both do this). A phone
// showing the real Aldgate round screen, replaying the recorded testnet arisan:
// real member names, real payment hashes, real outcome of each attempt. It
// tilts back in 3D and settles flat as you scroll it into view.

import { useEffect, useRef, useState } from "react";
import type { Replay } from "@/lib/evidence";
import { L } from "@/lib/lang";

function shortHash(h: string, n = 8) {
  const s = h.startsWith("0x") ? h : `0x${h}`;
  return `${s.slice(0, n + 2)}…${s.slice(-6)}`;
}

const ROUND_IDR = 82500;
const cap = (r?: string) => (r ? r.charAt(0).toUpperCase() + r.slice(1) : "");

export function LiveRound({ replay }: { replay: Replay }) {
  const { steps } = replay;
  const names = { get: (id: string): string | undefined => replay.names[id] };
  const [si, setSi] = useState(0);
  const [tick, setTick] = useState(0);
  const step = steps[si]!;
  const cancelled = step.step.includes("cancel");
  const recipient = cap(step.recipient);
  const payers = step.contributions;
  // Timeline per step: tick 0 idle, then one payer per tick tries to lock,
  // then the outcome. A payer whose recorded status is "lapsed" never locks.
  const n = payers.length;
  const done = tick > n + 1;
  useEffect(() => {
    const t = setTimeout(() => {
      if (tick > n + 4) {
        setTick(0);
        setSi((s) => (s + 1) % steps.length);
      } else setTick((x) => x + 1);
    }, tick === 0 ? 900 : 1000);
    return () => clearTimeout(t);
  }, [tick, n, steps.length]);

  // Tilt settles with scroll. Written straight to the element's style once per
  // frame, so scrolling never re-renders the phone.
  const ref = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const apply = () => {
      const el = ref.current, p = phone.current;
      if (!el || !p) return;
      const r = el.getBoundingClientRect();
      const k = Math.max(0, Math.min(1, (r.top - window.innerHeight * 0.15) / (window.innerHeight * 0.7)));
      p.style.transform = `rotateX(${k * 22}deg) rotateZ(${-k * 6}deg) translateY(${k * 30}px) scale(${1 - k * 0.06})`;
    };
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      window.removeEventListener("scroll", on);
      cancelAnimationFrame(raf);
    };
  }, []);

  const roundLabel = step.step.replace(/round(\d)_.*/, "$1");
  const missing = payers.find((c) => c.status === "lapsed");
  const statusOf = (i: number): "wait" | "locked" | "settled" | "refunded" => {
    const real = payers[i]!.status;
    if (real === "lapsed") return "wait";
    if (done) return cancelled ? "refunded" : "settled";
    return i < tick ? "locked" : "wait";
  };
  const lockedNow = payers.filter((_, i) => { const x = statusOf(i); return x === "locked" || x === "settled"; }).length;

  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[340px]" style={{ perspective: "1400px" }}>
      <div
        ref={phone}
        className="relative rounded-[2.6rem] border border-white/10 bg-[#050d09] p-2.5 shadow-[0_40px_120px_-20px_rgba(3,186,137,0.35)]"
        style={{
          transform: "rotateX(22deg) rotateZ(-6deg) translateY(30px) scale(0.94)",
          transition: "transform .15s linear",
          transformOrigin: "center bottom",
        }}
      >
        <div className="overflow-hidden rounded-[2.1rem] bg-paper text-ink">
          {/* status bar */}
          <div className="flex items-center justify-between px-6 pb-1 pt-3 text-[11px] font-semibold">
            <span>09.41</span>
            <span className="h-5 w-20 rounded-full bg-ink" />
            <span>5G</span>
          </div>
          <div className="px-5 pb-5 pt-2">
            <p className="eyebrow text-muted">Arisan Demo RT 05</p>
            <div className="mt-1 flex items-end justify-between">
              <p className="text-xl font-bold tracking-tight">
                <L id={`Putaran ${roundLabel}`} en={`Round ${roundLabel}`} />
              </p>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cancelled && done ? "bg-[#f8dcdc] text-signal" : done ? "bg-brass-soft text-[#765510]" : "bg-jade-soft text-[#0a6352]"}`}>
                {cancelled && done ? <L id="Batal, kembali" en="Refunded" /> : done ? <L id="Lunas" en="Settled" /> : <L id="Mengumpulkan" en="Collecting" />}
              </span>
            </div>

            <div className="mt-4 rounded-2xl bg-ink p-4 text-white">
              <p className="text-xs text-white/60"><L id={`Pot untuk ${recipient}`} en={`Pot for ${recipient}`} /></p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
                Rp{(ROUND_IDR * (cancelled && done ? 0 : lockedNow)).toLocaleString("id-ID")}
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${cancelled && done ? "bg-signal" : done ? "bg-brass" : "bg-jade-glow"}`}
                  style={{ width: `${(done && !cancelled ? 1 : lockedNow / n) * 100}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-white/50">{lockedNow}/{n} <L id="setoran terkunci" en="shares locked" /></p>
            </div>

            <ul className="mt-4 space-y-2">
              {payers.map((c, i) => {
                const s = statusOf(i);
                return (
                  <li key={c.paymentHash} className="flex items-center gap-3 rounded-xl border border-line bg-white px-3 py-2.5">
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold text-white transition-colors duration-500 ${s === "settled" ? "bg-brass" : s === "refunded" ? "bg-signal" : s === "locked" ? "bg-jade" : "bg-ink/20"}`}>
                      {(names.get(c.memberId) ?? "?").slice(0, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{names.get(c.memberId) ?? c.memberId}</p>
                      <p className="hash truncate text-[10px] text-muted">
                        {s === "wait" ? (
                          <span><L id="menunggu" en="waiting" /><span className="animate-blink">_</span></span>
                        ) : (
                          shortHash(c.paymentHash, 10)
                        )}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold">
                      {s === "settled" ? <span className="text-[#8a6414]"><L id="lunas" en="paid" /></span> : s === "refunded" ? <span className="text-signal"><L id="kembali" en="back" /></span> : s === "locked" ? <span className="text-jade"><L id="terkunci" en="locked" /></span> : <span className="text-muted">·</span>}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className={`mt-4 rounded-xl px-3 py-2.5 text-center text-xs font-semibold transition-all duration-500 ${done ? "opacity-100" : "opacity-0"} ${cancelled ? "bg-[#f8dcdc] text-signal" : "bg-brass-soft text-[#765510]"}`}>
              {cancelled ? (
                <L id={`${names.get(missing?.memberId ?? "") ?? "Satu anggota"} tidak setor. Semua kuncian dibatalkan, uang kembali utuh.`} en={`${names.get(missing?.memberId ?? "") ?? "One member"} didn't pay. Every lock cancelled, money returned in full.`} />
              ) : (
                <L id={`Pot sampai ke ${recipient}. Semua lunas bersama.`} en={`Pot delivered to ${recipient}. Everyone settled together.`} />
              )}
            </div>
          </div>
        </div>
      </div>
      <p className="mt-5 text-center text-xs text-white/50">
        <L id="Putar ulang dari arisan sungguhan di CKB testnet, hash asli" en="Replay of a real arisan on CKB testnet, real hashes" />
      </p>
    </div>
  );
}
