"use client";

// When the live server is off, the judge room is replayed from two real runs
// recorded on CKB testnet (docs/e2e-results-room-ckb.json). Timing is the real
// timing, compressed only where nothing happened.

import { useEffect, useRef, useState } from "react";
import { L } from "@/lib/lang";
import rec from "@/data/room-ckb.json";

type Run = { circleId: string; phase: string; secondsAfterPay: number; log: { at: string; text: string }[] };
const RUNS = rec as unknown as { normal: Run; vanish: Run };

export function RoomReplay() {
  const [which, setWhich] = useState<"normal" | "vanish" | null>(null);
  const [shown, setShown] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const play = (k: "normal" | "vanish") => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setWhich(k);
    setShown(0);
    const log = RUNS[k].log;
    // Real gaps between lines, but no single wait longer than 4 s.
    let at = 300;
    log.forEach((l, i) => {
      if (i > 0) at += Math.min(4000, new Date(l.at).getTime() - new Date(log[i - 1]!.at).getTime());
      timers.current.push(setTimeout(() => setShown(i + 1), at));
    });
  };

  const run = which ? RUNS[which] : null;
  const done = run && shown === run.log.length;

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow text-jade"><L id="Rekaman testnet asli" en="Real testnet recording" /></p>
          <p className="mt-1 font-bold"><L id="Ruang juri, diputar ulang dari CKB testnet" en="Judge room, replayed from CKB testnet" /></p>
          <p className="mt-1 text-sm text-muted"><L id="Server langsung sedang tidak menyala, jadi ini dua putaran sungguhan yang direkam pada 15 Des 2026. Setiap baris terjadi di node Fiber nyata." en="The live server is off right now, so these are two real rounds recorded on 15 Dec 2026. Every line happened on real Fiber nodes." /></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => play("normal")} className="btn btn-primary h-10 text-sm"><L id="Putar: semua bayar" en="Play: everyone pays" /></button>
          <button onClick={() => play("vanish")} className="btn h-10 bg-signal text-sm text-white hover:opacity-90"><L id="Putar: Budi menghilang" en="Play: Budi vanishes" /></button>
        </div>
      </div>
      {run && (
        <div className="grid gap-5 p-5 lg:grid-cols-[1fr_1.4fr]">
          <div className="space-y-2 text-sm">
            <p><L id="Arisan" en="Circle" />: <span className="hash">{run.circleId}</span></p>
            <p><L id="Anggota" en="Members" />: Citra (<L id="penerima" en="recipient" />), Ani, Budi, <L id="kursimu" en="your seat" /></p>
            {done && (
              <p className={`rounded-2xl p-3 font-semibold ${which === "normal" ? "bg-[#dff2ea] text-jade" : "bg-[#fdeeee] text-signal"}`}>
                {which === "normal"
                  ? <L id={`Lunas ${run.secondsAfterPay} detik setelah Bayar.`} en={`Settled ${run.secondsAfterPay} seconds after Pay.`} />
                  : <L id={`Semua uang kembali ${run.secondsAfterPay} detik setelah Bayar.`} en={`All money back ${run.secondsAfterPay} seconds after Pay.`} />}
              </p>
            )}
          </div>
          <div className="rounded-2xl bg-ink p-4 text-sm text-white/80">
            <ol className="space-y-1.5">
              {run.log.slice(0, shown).map((l, i) => (
                <li key={i}><span className="hash mr-2 text-white/40">{l.at.slice(11, 19)}</span>{l.text}</li>
              ))}
              {!done && <li className="animate-pulse text-white/40">…</li>}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
