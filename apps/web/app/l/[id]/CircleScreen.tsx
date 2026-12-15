"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { L, useT } from "@/lib/lang";
import { api, currentRound, formatAmount, latestRounds, useCircle, type Contribution } from "@/lib/app";
import { Offline, ProofDrawer, StatusPill } from "@/components/app/Bits";
import { checkChain, type LedgerEvent as VerifyEvent } from "@/lib/verify";
import { NodeGate } from "@/components/app/NodeGate";
import { useBrowserNode } from "@/lib/browserNode";
import { payShare, useAgents } from "@/lib/memberAgent";
import { PushToggle } from "@/components/app/PushToggle";

type Mine = {
  round: number; attempt: number; roundStatus?: string; isRecipient: boolean;
  contribution: null | { id: string; paymentHash: string | null; invoice: string | null; amountBase: string; status: string; closesAt: string | null; needsHash: boolean; canReveal: boolean };
} | null;

export function CircleScreen() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const { circle, events, error, session, reload } = useCircle(id);
  // While the browser node is on, the member agent works this circle: makes
  // keys, settles the pot for the recipient, reports payments.
  useAgents();
  const [proof, setProof] = useState<Contribution | null>(null);
  const [mine, setMine] = useState<Mine>(null);
  const [chainOk, setChainOk] = useState<boolean | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [sel, setSel] = useState<string | null>(null);

  useEffect(() => {
    const x = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(x);
  }, []);
  useEffect(() => {
    if (!session || !circle) return;
    api<Mine>("GET", "/round/mine", undefined, session.token).then(setMine).catch(() => setMine(null));
  }, [session, circle]);
  useEffect(() => {
    if (!events.length) return;
    checkChain(id, events as unknown as VerifyEvent[]).then((r) => setChainOk(r.ok)).catch(() => setChainOk(false));
  }, [id, events]);

  if (!circle) {
    return (
      <div className="space-y-4">
        <Offline />
        {error ? <p className="text-signal">{error}</p> : <p className="text-muted"><L id="Memuat arisan…" en="Loading circle…" /></p>}
      </div>
    );
  }

  const name = (mid: string) => circle.members.find((m) => m.id === mid)?.displayName ?? "?";
  const round = (sel ? circle.rounds.find((r) => r.id === sel) : undefined) ?? currentRound(circle);
  const rounds = latestRounds(circle.rounds);
  const recipient = round ? circle.members.find((m) => m.id === round.recipientId) : undefined;
  const locked = round?.contributions.filter((c) => ["locked", "settled", "covered"].includes(c.status)).length ?? 0;
  const left = round?.closesAt ? Math.max(0, new Date(round.closesAt).getTime() - now) : null;
  const clock = left === null ? "" : span(left, t);
  const closeAt = round?.closesAt ? when(round.closesAt, t) : "";
  const nextAt = circle.nextOpensAt ? new Date(circle.nextOpensAt).getTime() : null;
  const covered = round?.contributions.filter((c) => c.status === "covered") ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-jade"><L id="Arisan" en="Circle" /> · <span className="hash">{circle.id}</span></p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">{circle.name}</h1>
          <p className="mt-2 text-muted">
            {circle.members.length}/{circle.size} <L id="anggota" en="members" /> · {formatAmount(circle.shareBase, circle.asset)} <L id="per orang" en="each" /> · <StatusPill s={circle.status} />
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {session?.treasurer && <Link href={`/l/${circle.id}/bendahara`} className="btn btn-primary h-10 text-sm"><L id="Layar bendahara" en="Treasurer screen" /></Link>}
          <Link href="/saya" className="btn btn-ghost h-10 text-sm"><L id="Arisanku" en="My circles" /></Link>
        </div>
      </div>

      {round && (
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5">
              <div>
                <p className="font-bold"><L id={`Putaran ${round.number}`} en={`Round ${round.number}`} />{round.attempt > 1 && <span className="text-muted"> · <L id={`percobaan ${round.attempt}`} en={`attempt ${round.attempt}`} /></span>}</p>
                <p className="text-sm text-muted"><L id="Penerima" en="Recipient" />: <b className="text-ink">{recipient?.displayName}</b>{BigInt(round.discountBase) > 0n && <> · <L id="potongan lelang" en="lelang discount" /> {formatAmount(round.discountBase, circle.asset)}</>}</p>
              </div>
              <div className="text-right">
                <StatusPill s={round.status} />
                {clock && ["invoicing", "collecting", "ready"].includes(round.status) && (
                  <p className="mt-1 text-xs text-muted" title={closeAt}>
                    <L id={`tutup dalam ${clock}`} en={`closes in ${clock}`} />
                    <span className="block">{closeAt}</span>
                  </p>
                )}
                {round.status === "scheduled" && nextAt && (
                  <p className="mt-1 text-xs text-muted">
                    <L id={`dibuka otomatis dalam ${span(Math.max(0, nextAt - now), t)}`} en={`opens by itself in ${span(Math.max(0, nextAt - now), t)}`} />
                    <span className="block">{when(circle.nextOpensAt!, t)}</span>
                  </p>
                )}
              </div>
            </div>
            <div className="px-5 pt-4">
              <div className="h-2 overflow-hidden rounded-full bg-paper">
                <div className="h-full rounded-full bg-jade transition-all duration-700" style={{ width: `${round.contributions.length ? (locked / round.contributions.length) * 100 : 0}%` }} />
              </div>
              <p className="mt-2 text-sm text-muted">{locked}/{round.contributions.length} <L id="setoran terkunci" en="shares locked" /></p>
            </div>
            <ul className="divide-y divide-line p-2">
              {round.contributions.map((c) => (
                <li key={c.id}>
                  <button onClick={() => setProof(c)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-sm hover:bg-paper">
                    <span className="min-w-0 flex-1 truncate font-medium">{name(c.memberId)}{c.memberId === session?.memberId && <span className="text-muted"> (<L id="kamu" en="you" />)</span>}</span>
                    <span className="hash hidden text-muted sm:inline">{c.paymentHash ? c.paymentHash.slice(0, 12) + "…" : ""}</span>
                    <StatusPill s={c.status} />
                    <span className="text-muted" aria-hidden>›</span>
                  </button>
                </li>
              ))}
              {round.contributions.length === 0 && (
                <li className="px-3 py-4 text-sm text-muted">
                  {nextAt
                    ? <L id="Putaran ini dibuka sendiri sesuai jadwal. Bendahara juga bisa membukanya lebih awal." en="This round opens by itself on schedule. The treasurer can also open it early." />
                    : <L id="Putaran belum dibuka bendahara." en="The treasurer has not opened this round yet." />}
                </li>
              )}
            </ul>
            {covered.length > 0 && (
              <p className="border-t border-line px-5 py-4 text-sm">
                <span className="font-semibold text-signal"><L id="Ada yang tidak setor." en="Someone did not pay." /></span>{" "}
                <L id={`${covered.map((c) => name(c.memberId)).join(", ")} melewatkan putaran ini. Jaminan mereka yang sudah terkunci menutup setorannya, jadi penerima tetap dapat pot penuh. Ini tercatat di rapor mereka.`}
                  en={`${covered.map((c) => name(c.memberId)).join(", ")} skipped this round. Their locked guarantee covered the share, so the recipient still got the full pot. It shows on their report.`} />
              </p>
            )}
          </div>

          <div className="space-y-4">
            {session && <NodeGate compact />}
            {session && <PushToggle token={session.token} />}
            <MyShare mine={mine} asset={circle.asset} circleId={circle.id} session={!!session} onPaid={reload} />
            <div className="card p-5">
              <p className="eyebrow text-muted"><L id="Catatan berantai" en="Chained record" /></p>
              <p className="mt-2 text-sm">
                {chainOk === null ? "…" : chainOk ? <span className="font-semibold text-jade">✓ <L id={`${events.length} kejadian, hash cocok di perambanmu`} en={`${events.length} events, hashes match in your browser`} /></span> : <span className="font-semibold text-signal">✗ <L id="rantai putus" en="chain broken" /></span>}
              </p>
              <ol className="mt-3 max-h-56 space-y-1 overflow-auto text-xs">
                {[...events].reverse().slice(0, 40).map((e) => (
                  <li key={e.seq} className="flex gap-2"><span className="hash text-muted">#{e.seq}</span><span className="font-medium">{e.type}</span><span className="hash ml-auto text-muted">{e.at.slice(11, 19)}</span></li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}

      {!round && circle.status === "forming" && (
        <div className="card p-6"><p><L id={`Menunggu anggota: ${circle.members.length} dari ${circle.size}. Bendahara memulai arisan saat semua sudah bergabung.`} en={`Waiting for members: ${circle.members.length} of ${circle.size}. The treasurer starts the circle once everyone has joined.`} /></p></div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <p className="font-bold"><L id="Anggota" en="Members" /></p>
          <ul className="mt-3 divide-y divide-line text-sm">
            {circle.members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-2.5">
                <span className="flex-1 font-medium">{m.displayName}{m.isTreasurer && <span className="ml-2 rounded-full bg-paper px-2 py-0.5 text-xs text-muted"><L id="bendahara" en="treasurer" /></span>}</span>
                <span className="text-muted">{m.phone}</span>
                <Link href={`/rapor/${m.nodePubkey}`} className="text-xs font-semibold text-jade underline"><L id="rapor" en="report" /></Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-5">
          <p className="font-bold"><L id="Semua putaran" en="All rounds" /></p>
          <ul className="mt-3 divide-y divide-line text-sm">
            {rounds.map((r) => (
              <li key={r.id}>
                <button onClick={() => { setSel(r.id); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={`flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-paper ${round?.id === r.id ? "bg-paper" : ""}`}>
                  <span className="hash w-8 text-muted">#{r.number}</span>
                  <span className="flex-1">{name(r.recipientId)}</span>
                  <StatusPill s={r.status} />
                </button>
              </li>
            ))}
            {rounds.length === 0 && <li className="py-2.5 text-muted"><L id="Belum ada putaran." en="No rounds yet." /></li>}
          </ul>
          <p className="hash mt-3 break-all text-xs text-muted">{t("komitmen benih", "seed commitment")} {circle.seedCommitment}</p>
          <Link href="/verifikasi" className="mt-2 inline-block text-sm font-semibold text-jade underline"><L id="Periksa undian dan catatan" en="Check draws and record" /></Link>
        </div>
      </div>

      {proof && recipient && <ProofDrawer c={proof} payeeKey={circle.members.find((m) => m.id === round?.recipientId)?.nodePubkey ?? ""} onClose={() => setProof(null)} />}
    </div>
  );
}

function span(ms: number, t: (id: string, en: string) => string) {
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  if (d > 0) return t(`${d} hari ${h} jam`, `${d}d ${h}h`);
  if (h > 0) return t(`${h} jam ${m} menit`, `${h}h ${m}m`);
  return t(`${m} menit ${s} detik`, `${m}m ${s}s`);
}

function when(iso: string, t: (id: string, en: string) => string) {
  return new Date(iso).toLocaleString(t("id-ID", "en-GB"), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function MyShare({ mine, asset, circleId, session, onPaid }: { mine: Mine; asset: string; circleId: string; session: boolean; onPaid: () => void }) {
  const [copied, setCopied] = useState(false);
  const { phase } = useBrowserNode();
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState("");
  const payNow = async (contributionId: string) => {
    setPaying(true);
    setPayErr("");
    try {
      const r = await payShare(circleId, contributionId);
      if (r?.status === "Failed") setPayErr(r.failed_error ?? "Failed");
      onPaid();
    } catch (e) {
      setPayErr((e as Error).message);
    } finally {
      setPaying(false);
    }
  };
  if (!session) {
    return <div className="card p-5 text-sm text-muted"><L id="Kamu melihat arisan ini sebagai tamu. Anggota masuk lewat tautan undangan." en="You are viewing this circle as a guest. Members join through the invite link." /></div>;
  }
  if (!mine) return null;
  if (mine.isRecipient) {
    return (
      <div className="rounded-3xl bg-forest p-5 text-white">
        <p className="eyebrow text-brass"><L id="Giliranmu" en="Your turn" /></p>
        <p className="mt-2 text-lg font-bold"><L id="Pot putaran ini untukmu." en="This round's pot is yours." /></p>
        <p className="mt-1 text-sm text-white/70"><L id="Node-mu membuat tagihan tertahan untuk setiap penyetor dan melunasinya bersama saat semua terkunci." en="Your node issues a held invoice for each payer and settles them together once all are locked." /></p>
        <p className="mt-2 text-sm text-white/70">
          {phase === "running"
            ? <L id="Dompetmu menyala, jadi pot diterima otomatis begitu lengkap." en="Your wallet is on, so the pot is collected automatically once it is complete." />
            : <L id="Tidak perlu online terus. Setoran menunggu terkunci sampai 13 hari; buka dompetmu kapan saja dan pot langsung diterima." en="No need to stay online. Shares wait, locked, for up to 13 days; open your wallet any time and the pot is collected right away." />}
        </p>
      </div>
    );
  }
  const c = mine.contribution;
  if (!c) return null;
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <p className="font-bold"><L id="Setoranmu" en="Your share" /></p>
        <StatusPill s={c.status} />
      </div>
      <p className="mt-2 font-mono text-2xl font-bold">{formatAmount(c.amountBase, asset)}</p>
      {c.needsHash && <p className="mt-2 text-sm text-muted"><L id="Node-mu sedang membuat kunci setoran. Kuncinya tetap di node-mu sampai semua terkunci." en="Your node is making the key for your share. It stays on your node until everyone is locked." /></p>}
      {c.invoice && ["invoiced", "failed"].includes(c.status) && (
        <div className="mt-3">
          {phase === "running" ? (
            <button onClick={() => payNow(c.id)} disabled={paying} className="btn btn-primary w-full disabled:opacity-50">
              {paying ? <L id="Mengunci setoran…" en="Locking your share…" /> : <L id="Bayar dari dompet browser" en="Pay from browser wallet" />}
            </button>
          ) : (
            <p className="text-sm text-muted"><L id="Buka dompet Fiber-mu di atas untuk membayar dengan satu ketukan." en="Open your Fiber wallet above to pay with one tap." /></p>
          )}
          {payErr && <p className="mt-2 text-sm text-signal">{payErr}</p>}
          <details className="mt-3 text-xs text-muted">
            <summary className="cursor-pointer"><L id="Bayar dari node lain" en="Pay from another node" /></summary>
            <button onClick={() => { navigator.clipboard.writeText(c.invoice!); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
              className="hash mt-2 w-full truncate rounded-2xl bg-paper px-3 py-2 text-left hover:bg-mist" title={c.invoice}>
              {copied ? "✓ copied" : c.invoice}
            </button>
          </details>
        </div>
      )}
      {c.status === "locked" && <p className="mt-2 text-sm text-jade"><L id="Terkunci. Uangmu hanya bisa ke penerima, dan kembali kalau putaran batal." en="Locked. Your money can only reach the recipient, and comes back if the round fails." /></p>}
    </div>
  );
}
