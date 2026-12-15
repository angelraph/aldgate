"use client";

// A marquee of the real payment hashes from the testnet run. The server sends
// the rows once; the second copy that makes the loop seamless is added in the
// browser, so the page HTML carries each hash only one time.

import { useEffect, useState } from "react";

/** [kind, hash, time]: kind is l (locked), s (settled) or r (refunded). */
export type TickerRow = [kind: "l" | "s" | "r", hash: string, at: string];

const LABEL = { l: ["TERKUNCI", "#12b886"], s: ["LUNAS", "#d9a441"], r: ["KEMBALI", "#f08080"] } as const;

export function HashTicker({ rows, dark = true }: { rows: TickerRow[]; dark?: boolean }) {
  const [loop, setLoop] = useState(false);
  useEffect(() => setLoop(true), []);
  const row = (r: TickerRow, i: number, hidden?: boolean) => {
    const [l, c] = LABEL[r[0]];
    return (
      <span key={i} className="hash flex items-center gap-3 text-[12px]" aria-hidden={hidden || undefined}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
        <span style={{ color: c }} className="font-semibold">{l}</span>
        <span className={dark ? "text-white/55" : "text-muted"}>{r[1].slice(0, 18)}…{r[1].slice(-6)}</span>
        <span className={dark ? "text-white/45" : "text-muted"}>{r[2]} UTC</span>
      </span>
    );
  };
  return (
    <div className={`fade-mask-x overflow-hidden border-y py-3 ${dark ? "border-white/10" : "border-line"}`}>
      <div className={`flex w-max gap-10 whitespace-nowrap ${loop ? "animate-marquee" : ""}`}>
        {rows.map((r, i) => row(r, i))}
        {loop && rows.map((r, i) => row(r, rows.length + i, true))}
      </div>
    </div>
  );
}
