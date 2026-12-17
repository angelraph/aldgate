"use client";

// The two minute judge test, in practice mode. You are one member of a five
// person arisan; the other four are bots. Every share gets a real random key
// and a real SHA-256 lock made in your browser, the same way a Fiber hold
// invoice works. When everyone has locked, the keys are revealed and your
// browser checks each one. If someone vanishes, the window closes and every
// lock is cancelled, yours included.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { L, useT } from "@/lib/lang";

type Status = "waiting" | "locked" | "settled" | "refunded";
type Member = { name: string; you?: boolean; bot?: boolean; status: Status; preimage: string; hash: string; checked?: boolean };

const SHARE = 100_000;
const WINDOW = 25;
const BOTS = ["Dewi", "Rina", "Tono", "Bu Sari"];

const hex = (b: Uint8Array) => "0x" + [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
async function newLock() {
  const pre = crypto.getRandomValues(new Uint8Array(32));
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", pre));
  return { preimage: hex(pre), hash: hex(h) };
}
async function check(preimage: string, hash: string) {
  const bytes = new Uint8Array(preimage.slice(2).match(/../g)!.map((x) => parseInt(x, 16)));
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))) === hash;
}
const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

export function TryRoom() {
  const t = useT();
  const [stage, setStage] = useState<"join" | "round" | "done">("join");
  const [name, setName] = useState("");
  const [vanish, setVanish] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [left, setLeft] = useState(WINDOW);
  const [outcome, setOutcome] = useState<"settled" | "refunded" | null>(null);
  const [log, setLog] = useState<{ at: number; id: string; en: string; tone: string }[]>([]);
  const [proofOpen, setProofOpen] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const start = useRef(0);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clear, []);

  const push = useCallback((id: string, en: string, tone = "text-white/70") => {
    setLog((l) => [{ at: (performance.now() - start.current) / 1000, id, en, tone }, ...l].slice(0, 12));
  }, []);

  const join = async () => {
    clear();
    const you = name.trim() || t("Kamu", "You");
    const all = await Promise.all([{ name: you, you: true }, ...BOTS.map((n) => ({ name: n, bot: true }))].map(async (m) => ({ ...m, status: "waiting" as Status, ...(await newLock()) })));
    // The recipient is Bu Sari this round; she does not pay herself.
    setMembers(all);
    setOutcome(null);
    setLeft(WINDOW);
    setLog([]);
    setProofOpen(false);
    start.current = performance.now();
    setStage("round");
    push("Putaran dibuka. Penerima: Bu Sari. Node-nya membuat 4 tagihan tertahan.", "Round opened. Recipient: Bu Sari. Her node issues 4 held invoices.", "text-brass");
    const payers = ["Dewi", "Rina", "Tono"];
    const skip = vanish ? payers[1 + Math.floor(Math.random() * 2)] : null;
    payers.forEach((n, i) => {
      if (n === skip) return;
      timers.current.push(
        setTimeout(() => {
          setMembers((ms) => ms.map((m) => (m.name === n && m.status === "waiting" ? { ...m, status: "locked" } : m)));
          push(`${n} membayar. Setorannya terkunci di jaringan.`, `${n} paid. Her share is locked in the network.`, "text-jade-glow");
        }, 1800 + i * 2200 + Math.random() * 900),
      );
    });
  };

  // Countdown and the outcome.
  useEffect(() => {
    if (stage !== "round") return;
    const payers = members.filter((m) => m.name !== "Bu Sari");
    const allLocked = payers.length > 0 && payers.every((m) => m.status === "locked");
    if (allLocked && !outcome) {
      const id = setTimeout(async () => {
        const verified = await Promise.all(members.map((m) => check(m.preimage, m.hash)));
        setMembers((ms) => ms.map((m, i) => (m.name === "Bu Sari" ? m : { ...m, status: "settled", checked: verified[i] })));
        setOutcome("settled");
        setStage("done");
        push("Semua terkunci. Kunci dibuka, 4 tagihan lunas bersama. Pot sampai ke Bu Sari.", "All locked. Keys revealed, 4 invoices settled together. Pot delivered to Bu Sari.", "text-brass");
      }, 900);
      return () => clearTimeout(id);
    }
    if (left <= 0 && !outcome) {
      setMembers((ms) => ms.map((m) => (m.status === "locked" ? { ...m, status: "refunded" } : m)));
      setOutcome("refunded");
      setStage("done");
      push("Waktu habis, belum lengkap. Semua kuncian dibatalkan, setiap uang kembali utuh.", "Time is up and the round is short. Every lock cancelled, all money back in full.", "text-signal");
      return;
    }
    const id = setTimeout(() => setLeft((x) => x - 1), 1000);
    return () => clearTimeout(id);
  }, [stage, members, left, outcome, push]);

  const pay = () => {
    setMembers((ms) => ms.map((m) => (m.you && m.status === "waiting" ? { ...m, status: "locked" } : m)));
    push("Kamu membayar. Uangmu terkunci untuk Bu Sari, belum sampai ke siapa pun.", "You paid. Your money is locked for Bu Sari, not delivered to anyone yet.", "text-jade-glow");
  };

  const you = members.find((m) => m.you);
  const payers = members.filter((m) => m.name !== "Bu Sari");
  const lockedN = payers.filter((m) => m.status === "locked" || m.status === "settled").length;

  if (stage === "join") {
    return (
      <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-[1.1fr_1fr]">
        <div className="card p-7 sm:p-9">
          <p className="eyebrow text-jade"><L id="Undangan arisan" en="Arisan invite" /></p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight">Arisan Juri RT 07</h2>
          <p className="mt-2 text-muted"><L id="5 anggota · Rp100.000 per putaran · penerima putaran ini: Bu Sari" en="5 members · Rp100,000 per round · this round's recipient: Bu Sari" /></p>
          <label className="mt-6 block text-sm font-semibold"><L id="Nama tampilanmu" en="Your display name" /></label>
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 20))} placeholder={t("mis. Ibu Juri", "e.g. Judge Ana")}
            className="mt-2 h-12 w-full rounded-2xl border border-line bg-paper px-4 outline-none focus:border-jade" />
          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4">
            <input type="checkbox" checked={vanish} onChange={(e) => setVanish(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--color-signal)]" />
            <span>
              <span className="font-semibold"><L id="Ada yang menghilang" en="Someone vanishes" /></span>
              <span className="block text-sm text-muted"><L id="Satu anggota tidak akan setor. Lihat apa yang terjadi pada uangmu." en="One member will never pay. Watch what happens to your money." /></span>
            </span>
          </label>
          <button onClick={join} className="btn btn-primary mt-6 w-full"><L id="Gabung dan mulai putaran" en="Join and start the round" /> →</button>
        </div>
        <div className="rounded-3xl bg-forest p-7 text-white sm:p-9">
          <p className="eyebrow text-brass"><L id="Yang akan kamu lihat" en="What you'll see" /></p>
          <ol className="mt-5 space-y-4 text-white/80">
            {[
              ["Empat anggota bot dan kamu. Bu Sari menerima pot putaran ini.", "Four bot members and you. Bu Sari receives this round's pot."],
              ["Setiap setoran dikunci dengan hash SHA-256 asli yang dibuat di perambanmu.", "Every share is locked with a real SHA-256 hash made in your browser."],
              ["Lengkap: kunci dibuka, perambanmu memeriksa setiap kunci, pot sampai.", "Complete: keys revealed, your browser checks each one, the pot lands."],
              ["Kurang: waktu habis, semua kuncian batal, uangmu kembali.", "Short: time runs out, every lock is cancelled, your money returns."],
            ].map(([id, en], i) => (
              <li key={i} className="flex gap-3"><span className="font-mono text-jade-glow">{i + 1}</span><L id={id!} en={en!} /></li>
            ))}
          </ol>
          <p className="mt-6 rounded-2xl bg-white/5 p-4 text-xs text-white/55">
            <L id="Arisan undangan ini adalah mode latihan dan berjalan di perambanmu saja. Ruang juri di atas memakai node Fiber sungguhan di CKB testnet, dan arisan sungguhan ada di halaman Bukti." en="This invite circle is practice mode and runs only in your browser. The judge room above uses real Fiber nodes on CKB testnet, and real circles are on the Proof page." />
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line p-5">
          <div>
            <p className="eyebrow text-muted">Arisan Juri RT 07 · <L id="Putaran 1" en="Round 1" /></p>
            <p className="mt-1 text-lg font-bold"><L id="Pot untuk Bu Sari" en="Pot for Bu Sari" /></p>
          </div>
          <div className="text-right">
            <p className={`font-mono text-2xl font-bold tabular-nums ${outcome === "refunded" ? "text-signal" : outcome === "settled" ? "text-[#8a6414]" : left <= 8 ? "text-signal" : ""}`}>
              {outcome ? (outcome === "settled" ? <L id="Lunas" en="Settled" /> : <L id="Kembali" en="Refunded" />) : `0:${String(left).padStart(2, "0")}`}
            </p>
            <p className="text-xs text-muted">{outcome ? "" : <L id="sampai ditutup" en="until close" />}</p>
          </div>
        </div>
        <div className="p-5">
          <div className="rounded-2xl bg-ink p-5 text-white">
            <p className="font-mono text-3xl font-bold tabular-nums">Rp{(outcome === "refunded" ? 0 : lockedN * SHARE).toLocaleString("id-ID")}</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
              <div className={`h-full rounded-full transition-all duration-700 ${outcome === "refunded" ? "bg-signal" : outcome === "settled" ? "bg-brass" : "bg-jade-glow"}`} style={{ width: `${outcome === "refunded" ? 100 : (lockedN / 4) * 100}%` }} />
            </div>
            <p className="mt-2 text-xs text-white/55">{lockedN}/4 <L id="setoran terkunci" en="shares locked" /></p>
          </div>
          <ul className="mt-4 space-y-2">
            {members.map((m) => (
              <li key={m.name} className={`flex items-center gap-3 rounded-2xl border px-4 py-3 transition ${m.you ? "border-jade" : "border-line"}`}>
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold text-white transition-colors duration-500 ${m.name === "Bu Sari" ? "bg-brass" : m.status === "settled" ? "bg-brass" : m.status === "refunded" ? "bg-signal" : m.status === "locked" ? "bg-jade" : "bg-ink/20"}`}>
                  {m.name.replace("Bu ", "").slice(0, 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{m.name} {m.you && <span className="text-xs font-normal text-jade">(<L id="kamu" en="you" />)</span>}{m.bot && m.name !== "Bu Sari" && <span className="text-xs font-normal text-muted"> · bot</span>}</p>
                  <p className="hash truncate text-[11px] text-muted">{m.name === "Bu Sari" ? <L id="penerima putaran ini" en="this round's recipient" /> : m.status === "waiting" ? <span><L id="belum setor" en="not paid" /><span className="animate-blink">_</span></span> : short(m.hash)}</p>
                </div>
                {m.you && m.status === "waiting" && !outcome ? (
                  <button onClick={pay} className="btn btn-primary h-9 px-4 text-sm"><L id="Bayar Rp100.000" en="Pay Rp100,000" /></button>
                ) : (
                  <span className="text-xs font-semibold">
                    {m.name === "Bu Sari" ? (outcome === "settled" ? <span className="text-[#8a6414]">+Rp400.000</span> : "") :
                      m.status === "settled" ? <span className="text-[#8a6414]"><L id="lunas" en="paid" /></span> :
                      m.status === "refunded" ? <span className="text-signal"><L id="kembali utuh" en="refunded" /></span> :
                      m.status === "locked" ? <span className="text-jade"><L id="terkunci" en="locked" /></span> :
                      outcome ? <span className="text-muted"><L id="tidak setor" en="never paid" /></span> : <span className="text-muted">·</span>}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {outcome && (
            <div className={`mt-4 animate-rise rounded-2xl p-4 text-sm ${outcome === "settled" ? "bg-brass-soft text-[#6b4d10]" : "bg-[#f8dcdc] text-signal"}`}>
              {outcome === "settled" ? (
                <L id="Semua lunas bersama. Bu Sari menerima Rp400.000 dari empat setoran, dalam satu langkah." en="Everyone settled together. Bu Sari received Rp400,000 from four shares, in one step." />
              ) : you?.status === "refunded" ? (
                <L id="Satu anggota menghilang. Setoranmu tidak pernah sampai ke siapa pun dan sudah kembali utuh, begitu juga setoran yang lain." en="One member vanished. Your share never reached anyone and is back in full, and so is everyone else's." />
              ) : (
                <L id="Putaran batal. Setiap setoran yang terkunci sudah kembali utuh." en="Round cancelled. Every locked share is back in full." />
              )}
            </div>
          )}
          {outcome && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={() => { setVanish((v) => !v); setStage("join"); }} className="btn btn-primary h-11 text-sm">
                {vanish ? <L id="Coba lagi, semua setor" en="Again, everyone pays" /> : <L id="Coba lagi, ada yang menghilang" en="Again, someone vanishes" />}
              </button>
              {outcome === "settled" && (
                <button onClick={() => setProofOpen((o) => !o)} className="btn btn-ghost h-11 text-sm"><L id="Lihat bukti" en="Show the proof" /></button>
              )}
            </div>
          )}
          {proofOpen && (
            <div className="mt-4 space-y-2 rounded-2xl bg-ink p-4 text-white">
              <p className="text-xs text-white/60"><L id="Setiap kunci yang dibuka, diperiksa perambanmu: sha256(kunci) harus sama dengan hash pembayaran." en="Every revealed key, checked by your browser: sha256(key) must equal the payment hash." /></p>
              {payers.map((m) => (
                <div key={m.name} className="hash rounded-xl bg-white/5 p-3 text-[11px] leading-relaxed">
                  <p className="text-white/80">{m.name}</p>
                  <p className="truncate text-white/45">key&nbsp; {m.preimage}</p>
                  <p className="truncate text-white/45">hash {m.hash}</p>
                  <p className={m.checked ? "text-jade-glow" : "text-signal"}>{m.checked ? "sha256(key) = hash ✓" : "✗"}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-3xl bg-forest p-6 text-white">
        <p className="eyebrow text-brass"><L id="Yang terjadi di jaringan" en="What the network is doing" /></p>
        <ul className="mt-4 space-y-3">
          {log.map((l, i) => (
            <li key={`${l.at}-${i}`} className="animate-rise border-l-2 border-white/10 pl-3">
              <p className="hash text-[11px] text-white/35">+{l.at.toFixed(1)}s</p>
              <p className={`text-sm ${l.tone}`}><L id={l.id} en={l.en} /></p>
            </li>
          ))}
        </ul>
        <Link href="/bukti" className="mt-6 inline-block text-sm text-white/60 underline-offset-4 hover:text-white hover:underline">
          <L id="Lihat arisan sungguhan di CKB testnet" en="See a real arisan on CKB testnet" /> →
        </Link>
      </div>
    </div>
  );
}
