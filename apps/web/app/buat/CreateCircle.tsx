"use client";

// Start a circle. The form builds the whole plan live: pot, fee, the collection
// window that fits Fiber's 14 day hold limit, the round calendar and the
// WhatsApp invite. Creating it for real needs the Aldgate server and a
// member node; until that is connected the button says so plainly.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { L, useT } from "@/lib/lang";
import { API, PUBKEY, api, randomHex32, saveSession } from "@/lib/app";
import { NodeKeyField } from "@/components/app/Bits";
import { IDR_PER_TOKEN, MAINNET, SITE } from "@/lib/chain";
const rupiah = (n: number) => "Rp" + Math.round(n).toLocaleString("id-ID");
// Mainnet is real money, so amounts show in CKB and stay small.
const rp = (n: number) => (MAINNET ? `${(n / IDR_PER_TOKEN).toLocaleString("en-US", { maximumFractionDigits: 2 })} CKB` : rupiah(n));
const SHARE = MAINNET
  ? { min: IDR_PER_TOKEN, max: IDR_PER_TOKEN * 20, step: IDR_PER_TOKEN, start: IDR_PER_TOKEN * 2, size: 3 }
  : { min: 50_000, max: 5_000_000, step: 50_000, start: 500_000, size: 10 };

export function CreateCircle() {
  const t = useT();
  const router = useRouter();
  const [me, setMe] = useState("");
  const [phone, setPhone] = useState("");
  const [nodeKey, setNodeKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [name, setName] = useState("Arisan RT 05");
  const [share, setShare] = useState(SHARE.start);
  const [size, setSize] = useState(SHARE.size);
  const [order, setOrder] = useState<"kocok" | "fixed" | "lelang">("kocok");
  const [every, setEvery] = useState<"week" | "month">("month");
  const [windowDays, setWindowDays] = useState(7);
  // Set after mount so the static HTML and the browser agree (no hydration mismatch).
  const [first, setFirst] = useState("2027-01-10");
  useEffect(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    setFirst(d.toISOString().slice(0, 10));
  }, []);

  const maxWindow = every === "week" ? 6 : 12; // holds stay under 13 days (see hold.ts)
  const win = Math.min(windowDays, maxWindow);
  const pot = share * (size - 1);
  const fee = MAINNET ? 0 : 1000 * (size - 1);

  const rounds = useMemo(() => {
    const out: { n: number; open: Date; meet: Date }[] = [];
    const base = new Date(first + "T19:00:00");
    for (let i = 0; i < size; i++) {
      const meet = new Date(base);
      if (every === "week") meet.setDate(base.getDate() + 7 * i);
      else meet.setMonth(base.getMonth() + i);
      const open = new Date(meet);
      open.setDate(meet.getDate() - win);
      out.push({ n: i + 1, open, meet });
    }
    return out;
  }, [first, size, every, win]);

  const missing = !me.trim()
    ? t("Tulis namamu dulu.", "Type your name first.")
    : phone.replace(/\D/g, "").length < 8
      ? t("Tulis nomor HP-mu (minimal 8 angka). Dipakai untuk pengingat WhatsApp.", "Type your phone number (8 digits or more). It is used for WhatsApp reminders.")
      : !PUBKEY.test(nodeKey)
        ? t("Nyalakan dompet browser atau tempel kunci publik node Fiber-mu.", "Start your browser wallet or paste your Fiber node public key.")
        : "";
  const canCreate = !!API && !missing && !busy;
  const create = async () => {
    setErr("");
    setBusy(true);
    try {
      const r = await api<{ circleId: string; memberId: string; token: string }>("POST", "/circles", {
        name: name.trim(),
        shareIdr: String(share),
        size,
        orderMode: order,
        windowSeconds: win * 86400,
        keyMode: "payer",
        guarantee: order !== "lelang",
        feeIdr: MAINNET ? "0" : "1000",
        // Rounds then open by themselves, one window before each meeting.
        cadence: every,
        firstMeetAt: new Date(first + "T19:00:00").toISOString(),
        treasurer: { displayName: me.trim(), phone, nodePubkey: nodeKey.toLowerCase(), joinNonce: randomHex32() },
      });
      saveSession({ circleId: r.circleId, memberId: r.memberId, token: r.token, name: me.trim(), circleName: name.trim(), treasurer: true });
      router.push(`/l/${r.circleId}/bendahara`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const fmt = (d: Date) => d.toLocaleDateString(t("id-ID", "en-GB"), { day: "numeric", month: "short", year: "numeric" });
  const invite = t(
    `Yuk ikut *${name}* di Aldgate. ${size} orang, setor ${rp(share)} per ${every === "week" ? "minggu" : "bulan"}, kumpul pertama ${fmt(rounds[0]!.meet)}. Uangnya tidak dipegang siapa pun: setoran terkunci untuk penerima giliran, lunas bersama atau kembali bersama. Gabung di sini: ${SITE}/gabung/XXXX-XXXX`,
    `Join *${name}* on Aldgate. ${size} people, ${rp(share)} per ${every}, first meet-up ${fmt(rounds[0]!.meet)}. Nobody holds the money: each share is locked for whoever's turn it is, and settles together or refunds together. Join here: ${SITE}/gabung/XXXX-XXXX`,
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.05fr]">
      <div className="card space-y-6 p-6 sm:p-8">
        <Field id="Nama arisan" en="Circle name">
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} className="h-12 w-full rounded-2xl border border-line bg-paper px-4 outline-none focus:border-jade" />
        </Field>
        <Field id="Setoran per orang" en="Share per person" value={rp(share)}>
          <input type="range" min={SHARE.min} max={SHARE.max} step={SHARE.step} value={share} onChange={(e) => setShare(Number(e.target.value))} className="w-full accent-[var(--color-jade)]" />
        </Field>
        <Field id="Jumlah anggota" en="Members" value={String(size)}>
          <input type="range" min={3} max={30} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-full accent-[var(--color-jade)]" />
        </Field>
        <Field id="Urutan penerima" en="Who receives when">
          <Seg value={order} onChange={(v) => setOrder(v as typeof order)} options={[["kocok", "Kocok", "Draw"], ["fixed", "Tetap", "Fixed"], ["lelang", "Lelang", "Bidding"]]} />
          <p className="mt-2 text-xs text-muted">
            {order === "kocok" ? <L id="Diundi tiap putaran dari benih yang dikunci di awal. Bisa diperiksa siapa pun." en="Drawn each round from a seed locked at the start. Anyone can check it." /> :
              order === "fixed" ? <L id="Urutan sesuai daftar anggota." en="In the order members are listed." /> :
              <L id="Anggota menawar potongan untuk maju giliran. Tawaran terkunci, yang kalah kembali." en="Members bid a discount to go earlier. Bids are locked, losing bids refund." />}
          </p>
        </Field>
        <Field id="Kumpul setiap" en="Meets every">
          <Seg value={every} onChange={(v) => setEvery(v as typeof every)} options={[["week", "Minggu", "Week"], ["month", "Bulan", "Month"]]} />
        </Field>
        <Field id="Kumpul pertama" en="First meet-up">
          <input type="date" value={first} onChange={(e) => e.target.value && setFirst(e.target.value)} className="h-12 w-full rounded-2xl border border-line bg-paper px-4 outline-none focus:border-jade" />
        </Field>
        <Field id="Jendela setor sebelum kumpul" en="Collection window before meet-up" value={`${win} ${t("hari", "days")}`}>
          <input type="range" min={1} max={maxWindow} value={win} onChange={(e) => setWindowDays(Number(e.target.value))} className="w-full accent-[var(--color-jade)]" />
          <p className="mt-2 text-xs text-muted"><L id={`Paling lama ${maxWindow} hari, karena Fiber menahan pembayaran maksimal 14 hari.`} en={`At most ${maxWindow} days, because Fiber holds a payment for at most 14 days.`} /></p>
        </Field>
      </div>

      <div className="space-y-4">
        <div className="rounded-3xl bg-forest p-6 text-white sm:p-8">
          <p className="eyebrow text-brass"><L id="Rencana arisanmu" en="Your circle's plan" /></p>
          <p className="mt-3 text-2xl font-bold">{name || "…"}</p>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <Stat v={rp(pot)} id="pot per putaran" en="pot per round" />
            <Stat v={rp(fee)} id="biaya Aldgate" en="Aldgate fee" />
            <Stat v={MAINNET ? "0 CKB" : "Rp0"} id="dipegang bendahara" en="held by treasurer" />
          </div>
          <div className="mt-6 max-h-56 overflow-auto rounded-2xl bg-white/5">
            {rounds.map((r) => (
              <div key={r.n} className="flex items-center justify-between border-b border-white/5 px-4 py-2.5 text-sm last:border-0">
                <span className="font-mono text-white/50">#{r.n}</span>
                <span className="text-white/60"><L id="setor" en="pay" /> {fmt(r.open)}</span>
                <span className="font-semibold">{fmt(r.meet)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card p-6">
          <p className="eyebrow text-muted"><L id="Pesan undangan WhatsApp" en="WhatsApp invite message" /></p>
          <div className="mt-3 rounded-2xl rounded-tr-sm bg-[#d9fdd3] p-4 text-sm leading-relaxed">{invite}</div>
          <div className="mt-5 space-y-4 border-t border-line pt-5">
            <p className="font-semibold"><L id="Kamu, sebagai bendahara" en="You, as treasurer" /></p>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={me} onChange={(e) => setMe(e.target.value.slice(0, 40))} placeholder={t("Namamu", "Your name")} aria-label={t("Namamu", "Your name")} className="h-12 rounded-2xl border border-line bg-paper px-4 outline-none focus:border-jade" />
              <input value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 24))} placeholder="0812…" inputMode="tel" aria-label={t("Nomor HP", "Phone")} className="h-12 rounded-2xl border border-line bg-paper px-4 outline-none focus:border-jade" />
            </div>
            <NodeKeyField value={nodeKey} onChange={setNodeKey} />
          </div>
          {err && <p className="mt-3 text-sm text-signal">{err}</p>}
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button disabled={!canCreate} onClick={create} className="btn btn-primary flex-1 disabled:cursor-not-allowed disabled:opacity-50">
              {MAINNET ? <L id="Buat di CKB mainnet" en="Create on CKB mainnet" /> : <L id="Buat di CKB testnet" en="Create on CKB testnet" />}
            </button>
            <Link href="/coba" className="btn btn-ghost flex-1"><L id="Coba putaran latihan" en="Try a practice round" /></Link>
          </div>
          {API && missing && !err && <p className="mt-3 text-sm text-muted">{missing}</p>}
          {!API && (
            <p className="mt-3 text-xs text-muted">
              <L id="Server Aldgate tidak terjangkau saat ini. Sementara itu, coba putaran latihan." en="The Aldgate server cannot be reached right now. Meanwhile, try a practice round." />
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ id, en, value, children }: { id: string; en: string; value?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-sm font-semibold"><L id={id} en={en} /></span>
        {value && <span className="font-mono text-lg font-bold tabular-nums">{value}</span>}
      </div>
      {children}
    </div>
  );
}

function Seg({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[][] }) {
  return (
    <div className="flex rounded-full bg-paper p-1">
      {options.map(([v, id, en]) => (
        <button type="button" key={v} onClick={() => onChange(v!)} aria-pressed={value === v}
          className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${value === v ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
          <L id={id!} en={en!} />
        </button>
      ))}
    </div>
  );
}

function Stat({ v, id, en }: { v: string; id: string; en: string }) {
  return (
    <div className="rounded-2xl bg-white/5 p-3">
      <p className="font-mono text-base font-bold sm:text-lg">{v}</p>
      <p className="mt-1 text-[11px] text-white/55"><L id={id} en={en} /></p>
    </div>
  );
}
