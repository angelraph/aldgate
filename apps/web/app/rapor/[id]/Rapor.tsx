"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { L } from "@/lib/lang";
import { API, api } from "@/lib/app";
import { Offline, StatusPill } from "@/components/app/Bits";

type Report = {
  nodePubkey: string; circles: number; sharesDue: number; onTime: number; missed: number; covered: number; forfeited: number;
  guaranteesKept: number; potsReceived: number; score: number | null;
  history: { circleId: string; circleName: string; status: string; displayName: string; joinedAt: string; onTime: number; missed: number; covered: number; ledgerHead: string | null; ledgerOk: boolean }[];
};

export function Rapor() {
  const { id } = useParams<{ id: string }>();
  const [r, setR] = useState<Report | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!API) return;
    api<Report>("GET", `/rapor/${encodeURIComponent(id)}`).then(setR).catch((e) => setErr((e as Error).message));
  }, [id]);

  const who = r?.history[0]?.displayName;
  const tone = r?.score === null || r?.score === undefined ? "text-white" : r.score >= 95 ? "text-jade-glow" : r.score >= 80 ? "text-brass" : "text-[#ff8a8a]";

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow text-jade"><L id="Rapor" en="Track record" /></p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">{who ?? <L id="Anggota" en="Member" />}</h1>
        <p className="hash mt-2 break-all text-xs text-muted">{id}</p>
      </div>
      <Offline />
      {err && <p className="text-signal">{err}</p>}
      {r && (
        <>
          <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
            <div className="rounded-3xl bg-forest p-6 text-white">
              <p className="eyebrow text-white/60"><L id="Tepat waktu" en="On time" /></p>
              <p className={`mt-3 font-mono text-6xl font-bold ${tone}`}>{r.score === null ? "?" : `${r.score}%`}</p>
              <p className="mt-2 text-sm text-white/70"><L id={`${r.onTime} dari ${r.sharesDue} setoran`} en={`${r.onTime} of ${r.sharesDue} shares`} /></p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Fact v={r.circles} id="arisan" en="circles" />
              <Fact v={r.potsReceived} id="pot diterima" en="pots received" />
              <Fact v={r.guaranteesKept} id="jaminan dijaga" en="guarantees kept" />
              <Fact v={r.missed} id="bolong" en="missed" bad={r.missed > 0} />
              <Fact v={r.covered} id="ditutup jaminan" en="covered by guarantee" bad={r.covered > 0} />
              <Fact v={r.forfeited} id="jaminan hangus" en="guarantees forfeited" bad={r.forfeited > 0} />
            </div>
          </div>
          <div className="card overflow-hidden">
            <p className="border-b border-line p-5 font-bold"><L id="Riwayat" en="History" /></p>
            <ul className="divide-y divide-line">
              {r.history.map((h) => (
                <li key={h.circleId} className="grid gap-1 p-5 text-sm sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <Link href={`/l/${h.circleId}`} className="font-semibold hover:underline">{h.circleName}</Link> <StatusPill s={h.status} />
                    <p className="text-muted"><L id={`${h.onTime} tepat waktu · ${h.missed} bolong · ${h.covered} ditutup jaminan`} en={`${h.onTime} on time · ${h.missed} missed · ${h.covered} covered`} /></p>
                  </div>
                  <p className={`hash text-xs ${h.ledgerOk ? "text-jade" : "text-signal"}`}>{h.ledgerOk ? "✓" : "✗"} {h.ledgerHead?.slice(0, 16)}…</p>
                </li>
              ))}
            </ul>
          </div>
          <button onClick={() => { navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="btn btn-ghost h-10 text-sm">
            {copied ? "✓" : <L id="Salin tautan rapor" en="Copy report link" />}
          </button>
          <p className="text-xs text-muted"><L id="Setiap angka dihitung dari catatan berantai arisannya. Tanda ✓ berarti rantai catatan itu utuh saat dihitung." en="Every number is computed from each circle's chained record. ✓ means that record's chain was intact when computed." /></p>
        </>
      )}
    </div>
  );
}

function Fact({ v, id, en, bad }: { v: number; id: string; en: string; bad?: boolean }) {
  return (
    <div className="card p-4">
      <p className={`font-mono text-2xl font-bold ${bad ? "text-signal" : ""}`}>{v}</p>
      <p className="mt-1 text-xs text-muted"><L id={id} en={en} /></p>
    </div>
  );
}
