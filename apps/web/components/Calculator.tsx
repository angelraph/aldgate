"use client";

import Link from "next/link";
import { useState } from "react";
import { L } from "@/lib/lang";
import { rupiah } from "@/lib/evidence";

const FEE_PER_MEMBER = 1000; // Rp per member per round, paid as its own Fiber payment

export function Calculator() {
  const [share, setShare] = useState(500_000);
  const [members, setMembers] = useState(10);
  const pot = share * (members - 1);
  const fee = FEE_PER_MEMBER * (members - 1);
  const treasurerHolds = share * members;

  return (
    <div className="card overflow-hidden text-ink shadow-[0_40px_100px_-30px_rgba(3,186,137,0.45)]">
      <div className="bg-jade px-6 pb-5 pt-6 text-white">
        <p className="display text-2xl sm:text-3xl">
          <L id="Hitung arisanmu" en="Run your numbers" />
        </p>
        <p className="mt-1 text-sm text-white/80">
          <L id="Geser, angkanya ikut berubah." en="Move the sliders, the numbers follow." />
        </p>
      </div>
      <div className="space-y-5 p-6">
        <Slider
          label={<L id="Setoran per orang" en="Share per person" />}
          value={rupiah(share)}
          min={50_000} max={5_000_000} step={50_000} v={share} onChange={setShare}
        />
        <Slider
          label={<L id="Jumlah anggota" en="Members" />}
          value={`${members} ${""}`}
          min={3} max={30} step={1} v={members} onChange={setMembers}
        />
        <div className="rounded-2xl bg-paper p-4">
          <Row k={<L id="Yang kamu terima saat giliranmu" en="What you receive on your turn" />} v={rupiah(pot)} strong />
          <Row k={<L id="Biaya Aldgate per putaran" en="Aldgate fee per round" />} v={rupiah(fee)} />
          <Row k={<L id="Dana yang dipegang bendahara" en="Money the treasurer holds" />} v="Rp0" accent />
          <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            <L
              id={<>Arisan biasa: bendahara memegang sampai <b className="text-signal">{rupiah(treasurerHolds)}</b> tiap putaran. Di Aldgate setoran terkunci untuk penerima, bukan untuk siapa pun di tengah.</>}
              en={<>A normal arisan: the treasurer holds up to <b className="text-signal">{rupiah(treasurerHolds)}</b> every round. On Aldgate each share is locked for the recipient, never for anyone in between.</>}
            />
          </p>
        </div>
        <Link href="/buat" className="btn btn-primary w-full">
          <L id="Buat arisan ini" en="Start this circle" /> →
        </Link>
      </div>
    </div>
  );
}

function Slider(props: { label: React.ReactNode; value: string; min: number; max: number; step: number; v: number; onChange: (n: number) => void }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-sm text-muted">
        {props.label}
        <span className="font-mono text-xl font-semibold tabular-nums text-ink">{props.value}</span>
      </span>
      <input
        type="range" min={props.min} max={props.max} step={props.step} value={props.v}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="mt-3 w-full accent-[var(--color-jade)]"
      />
    </label>
  );
}

function Row({ k, v, strong, accent }: { k: React.ReactNode; v: string; strong?: boolean; accent?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="text-sm text-muted">{k}</span>
      <span className={`font-mono tabular-nums ${strong ? "text-2xl font-bold" : "font-semibold"} ${accent ? "text-jade" : ""}`}>{v}</span>
    </div>
  );
}
