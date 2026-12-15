"use client";

// The whole idea in one animation. Members lock their shares one by one. If the
// last one locks, the gate opens and everything settles to the recipient at
// once. If the window closes short, every share goes back at once. It loops
// between the two endings.

import { useEffect, useState } from "react";
import { L } from "@/lib/lang";

const N = 8;
type Phase = { kind: "filling"; locked: number; ending: "settle" | "refund" } | { kind: "settled" } | { kind: "refunded" };

export function CircleViz({ dark = false }: { dark?: boolean }) {
  const [phase, setPhase] = useState<Phase>({ kind: "filling", locked: 0, ending: "settle" });
  const [round, setRound] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setPhase((p) => {
        if (p.kind === "filling") {
          const target = p.ending === "settle" ? N : N - 1;
          if (p.locked < target) return { ...p, locked: p.locked + 1 };
          return p.ending === "settle" ? { kind: "settled" } : { kind: "refunded" };
        }
        setRound((r) => r + 1);
        return { kind: "filling", locked: 0, ending: p.kind === "settled" ? "refund" : "settle" };
      });
    }, phase.kind === "filling" ? (phase.locked === (phase.ending === "settle" ? N : N - 1) ? 1400 : 520) : 2600);
    return () => clearTimeout(t);
  }, [phase]);

  const locked = phase.kind === "filling" ? phase.locked : phase.kind === "settled" ? N : N - 1;
  const stroke = dark ? "rgba(255,255,255,0.14)" : "rgba(11,20,16,0.12)";
  const idle = dark ? "#2b3a33" : "#d9d3c4";

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[420px]" aria-hidden>
      <svg viewBox="0 0 200 200" className="h-full w-full">
        <circle cx="100" cy="100" r="74" fill="none" stroke={stroke} strokeDasharray="2 5" />
        {Array.from({ length: N }, (_, i) => {
          const a = (-90 + (i * 360) / N) * (Math.PI / 180);
          const x = 100 + 74 * Math.cos(a);
          const y = 100 + 74 * Math.sin(a);
          const isLocked = i < locked;
          const color =
            phase.kind === "refunded" ? (isLocked ? "#d64545" : idle) : phase.kind === "settled" ? "#d9a441" : isLocked ? "#16a383" : idle;
          return (
            <g key={`${round}-${i}`}>
              {phase.kind === "settled" && (
                <line x1={x} y1={y} x2="100" y2="100" stroke="#d9a441" strokeWidth="1.2" strokeDasharray="3 3" className="animate-rise" />
              )}
              <circle cx={x} cy={y} r={isLocked ? 9 : 7.5} fill={color} style={{ transition: "all 0.45s cubic-bezier(.2,.7,.2,1)" }} />
              {isLocked && phase.kind === "filling" && (
                <path d={`M${x - 3} ${y} l2 2.4 4.2 -4.8`} stroke="white" strokeWidth="1.6" fill="none" strokeLinecap="round" />
              )}
            </g>
          );
        })}
        <circle
          cx="100" cy="100" r={phase.kind === "settled" ? 34 : 26}
          fill={phase.kind === "settled" ? "#d9a441" : phase.kind === "refunded" ? "transparent" : dark ? "#121d18" : "white"}
          stroke={phase.kind === "refunded" ? "#d64545" : stroke}
          style={{ transition: "all 0.6s cubic-bezier(.2,.7,.2,1)" }}
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div>
          <p className={`font-mono text-3xl font-bold tabular-nums ${phase.kind === "settled" ? "text-ink" : dark ? "text-white" : "text-ink"}`}>
            {phase.kind === "refunded" ? "↺" : `${locked}/${N}`}
          </p>
          <p className={`eyebrow mt-1 ${phase.kind === "settled" ? "text-ink/70" : dark ? "text-white/60" : "text-muted"}`}>
            {phase.kind === "settled" ? <L id="Lunas bersama" en="Settled together" /> : phase.kind === "refunded" ? <span className="text-signal"><L id="Kembali bersama" en="Refunded together" /></span> : <L id="Terkunci" en="Locked" />}
          </p>
        </div>
      </div>
    </div>
  );
}
