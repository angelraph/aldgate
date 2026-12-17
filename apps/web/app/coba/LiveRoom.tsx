"use client";

// The judge room on real testnet. Three bot members run real Fiber nodes on
// the Aldgate server; your seat pays from a labelled demo wallet. Every status
// below comes from the coordinator, which reads the nodes.

import { useEffect, useRef, useState } from "react";
import { L } from "@/lib/lang";
import { RoomReplay } from "./RoomReplay";

import { TESTNET_API as API } from "@/lib/chain";

type Contribution = { memberId: string; status: string; paymentHash: string | null; amountBase: string };
type Round = { number: number; attempt: number; status: string; recipientId: string; contributions: Contribution[] };
type Room = {
  id: string;
  circleId: string;
  vanish: boolean;
  phase: string;
  youPaid: boolean;
  log: { at: string; text: string; en?: string }[];
  circle: { members: { id: string; displayName: string }[]; rounds: Round[] };
};

const PHASE: Record<string, [string, string, string]> = {
  starting: ["Menyiapkan", "Starting", "bg-ink"],
  waiting_you: ["Giliranmu membayar", "Your turn to pay", "bg-brass"],
  collecting: ["Menunggu semua terkunci", "Waiting for every lock", "bg-ink"],
  settling: ["Kunci dibuka", "Keys released", "bg-jade"],
  settled: ["Lunas", "Settled", "bg-jade"],
  refunding: ["Dikembalikan", "Refunding", "bg-signal"],
  refunded: ["Semua kembali", "All refunded", "bg-signal"],
  failed: ["Gagal", "Failed", "bg-signal"],
};

const STATUS: Record<string, [string, string]> = {
  awaiting_hash: ["menyiapkan kunci", "making a key"],
  awaiting_invoice: ["menunggu tagihan", "waiting for invoice"],
  invoiced: ["belum bayar", "not paid"],
  paying: ["mengirim", "sending"],
  locked: ["terkunci", "locked"],
  settled: ["lunas", "settled"],
  refunded: ["kembali", "refunded"],
  cancelled: ["kembali", "refunded"],
  failed: ["gagal", "failed"],
};

export function LiveRoom() {
  const [room, setRoom] = useState<Room | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  const [online, setOnline] = useState<boolean | null>(API ? null : false);
  useEffect(() => () => { if (poll.current) clearInterval(poll.current); }, []);
  // The server may be off (it is not always running); fall back to the recording.
  useEffect(() => {
    if (!API) return;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    fetch(`${API}/health`, { signal: ctl.signal, cache: "no-store" }).then((r) => setOnline(r.ok)).catch(() => setOnline(false)).finally(() => clearTimeout(t));
    return () => ctl.abort();
  }, []);

  const follow = (id: string) => {
    if (poll.current) clearInterval(poll.current);
    poll.current = setInterval(async () => {
      try {
        const r = await fetch(`${API}/demo/rooms/${id}`, { cache: "no-store" });
        if (r.ok) setRoom(await r.json());
      } catch { /* keep polling */ }
    }, 1500);
  };

  const start = async (vanish: boolean) => {
    setErr("");
    setBusy(true);
    try {
      const r = await fetch(`${API}/demo/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vanish }) });
      const j = await r.json();
      const got: Room | undefined = r.ok ? j : j.room;
      if (!got) throw new Error(j.message ?? String(r.status));
      if (!r.ok) setErr("Ruang lain sedang berjalan, kamu menontonnya. / Another room is running, you are watching it.");
      setRoom(got);
      follow(got.id);
    } catch (e) {
      setErr(`Tidak bisa memulai / Could not start (${(e as Error).message})`);
    } finally {
      setBusy(false);
    }
  };

  const pay = async () => {
    if (!room) return;
    setBusy(true);
    await fetch(`${API}/demo/rooms/${room.id}/pay`, { method: "POST" }).catch(() => undefined);
    setBusy(false);
  };

  if (!API || online === false) return <RoomReplay />;
  if (online === null) return null;

  const r1 = room?.circle.rounds.find((x) => x.number === 1 && x.attempt === 1);
  const name = (id: string) => room?.circle.members.find((m) => m.id === id)?.displayName ?? "?";
  const phase = room ? PHASE[room.phase] ?? PHASE.starting! : null;
  const done = room && ["settled", "refunded", "failed"].includes(room.phase);

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow text-jade"><L id="Testnet asli" en="Real testnet" /></p>
          <p className="mt-1 font-bold"><L id="Ruang juri: node Fiber sungguhan" en="Judge room: real Fiber nodes" /></p>
          <p className="mt-1 text-sm text-muted"><L id="Citra, Ani dan Budi adalah bot dengan node sendiri. Kursimu membayar dari dompet demo Aldgate." en="Citra, Ani and Budi are bots with their own nodes. Your seat pays from Aldgate's demo wallet." /></p>
        </div>
        {(!room || done) && (
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => start(false)} className="btn btn-primary h-10 text-sm"><L id="Mulai putaran" en="Start a round" /></button>
            <button disabled={busy} onClick={() => start(true)} className="btn h-10 bg-signal text-sm text-white hover:opacity-90"><L id="Mulai, Budi menghilang" en="Start, Budi vanishes" /></button>
          </div>
        )}
      </div>
      {err && <p className="px-5 pt-4 text-sm text-signal">{err}</p>}
      {room && (
        <div className="grid gap-5 p-5 lg:grid-cols-[1fr_1fr]">
          <div>
            <div className="flex items-center justify-between">
              <span className={`rounded-full px-3 py-1 text-sm font-semibold text-white ${phase![2]}`}><L id={phase![0]} en={phase![1]} /></span>
              <span className="hash text-muted">{room.circleId}</span>
            </div>
            <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
              {r1?.contributions.map((c) => {
                const s = STATUS[c.status] ?? [c.status, c.status];
                return (
                  <li key={c.memberId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span className="font-medium">{name(c.memberId)}</span>
                    <span className="hash min-w-0 flex-1 truncate text-right text-muted">{c.paymentHash ? `${c.paymentHash.slice(0, 12)}…` : ""}</span>
                    <span className={c.status === "locked" || c.status === "settled" ? "text-jade" : ["refunded", "cancelled", "failed"].includes(c.status) ? "text-signal" : "text-muted"}><L id={s[0]} en={s[1]} /></span>
                  </li>
                );
              })}
            </ul>
            {r1 && <p className="mt-3 text-sm text-muted"><L id={`Penerima: ${name(r1.recipientId)}`} en={`Recipient: ${name(r1.recipientId)}`} /></p>}
            {room.phase === "waiting_you" && !room.youPaid && (
              <button disabled={busy} onClick={pay} className="btn btn-primary mt-4 h-12 w-full text-base"><L id="Bayar setoranku" en="Pay my share" /></button>
            )}
            {done && <a href={`/l/${room.circleId}`} className="mt-4 inline-block text-sm font-semibold text-jade underline"><L id="Buka arisan ini: setiap setoran, kunci, dan catatannya" en="Open this circle: every share, key and record" /></a>}
          </div>
          <div className="rounded-2xl bg-ink p-4 text-sm text-white/80">
            <p className="eyebrow mb-2 text-white/50"><L id="Yang terjadi" en="What happened" /></p>
            <ol className="space-y-1.5">
              {room.log.map((l, i) => (
                <li key={i}><span className="hash mr-2 text-white/40">{l.at.slice(11, 19)}</span><L id={l.text} en={l.en ?? l.text} /></li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
