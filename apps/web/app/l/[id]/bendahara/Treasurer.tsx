"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { L, useT } from "@/lib/lang";
import { api, currentRound, formatAmount, useCircle } from "@/lib/app";
import { Offline, StatusPill } from "@/components/app/Bits";

const SITE = "https://aldgate-five.vercel.app";

export function Treasurer() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const { circle, error, session, reload } = useCircle(id);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  const [nudged, setNudged] = useState<Record<string, "sent" | "recent" | "none">>({});

  if (!circle) return <div className="space-y-4"><Offline />{error ? <p className="text-signal">{error}</p> : <p className="text-muted">…</p>}</div>;
  if (!session?.treasurer) {
    return (
      <div className="card p-6">
        <p className="font-semibold"><L id="Layar ini hanya untuk bendahara arisan ini, di perangkat yang membuatnya." en="This screen is only for this circle's treasurer, on the device that created it." /></p>
        <Link href={`/l/${id}`} className="mt-3 inline-block font-semibold text-jade underline"><L id="Lihat arisan" en="View the circle" /></Link>
      </div>
    );
  }

  const act = async (label: string, path: string) => {
    setErr("");
    setBusy(label);
    try {
      await api("POST", path, undefined, session.token);
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const copy = (k: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(k);
    setTimeout(() => setCopied(""), 1500);
  };

  const round = currentRound(circle);
  const name = (mid: string) => circle.members.find((m) => m.id === mid)?.displayName ?? "?";
  const link = circle.inviteCode ? `${SITE}/gabung/${circle.inviteCode}` : "";
  const invite = t(
    `Yuk ikut *${circle.name}* di Aldgate. ${circle.size} orang, setor ${formatAmount(circle.shareBase, circle.asset)} per putaran. Uangnya tidak dipegang siapa pun, termasuk saya: setoran terkunci untuk penerima giliran, lunas bersama atau kembali bersama. Gabung: ${link}`,
    `Join *${circle.name}* on Aldgate. ${circle.size} people, ${formatAmount(circle.shareBase, circle.asset)} per round. Nobody holds the money, me included: each share is locked for whoever's turn it is, and settles together or refunds together. Join: ${link}`,
  );
  const unpaid = round?.contributions.filter((c) => ["awaiting_hash", "awaiting_invoice", "invoiced", "paying", "failed"].includes(c.status)) ?? [];
  const closes = round?.closesAt ? new Date(round.closesAt).toLocaleString(t("id-ID", "en-GB"), { weekday: "long", hour: "2-digit", minute: "2-digit" }) : "";
  const reminder = (n: string) => t(
    `Halo ${n}, tinggal setoranmu untuk putaran ${round?.number} *${circle.name}*. Jendela setor tutup ${closes}. Kalau belum lengkap, semua setoran kembali otomatis, jadi tidak ada yang rugi. Terima kasih!`,
    `Hi ${n}, only your share is left for round ${round?.number} of *${circle.name}*. The window closes ${closes}. If it is not complete, every share comes back automatically, so nobody loses. Thanks!`,
  );
  const wa = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
  // "Ingatkan" sends a push to the member's phone (if they turned alerts on)
  // and opens WhatsApp with the reminder text, so it always reaches them.
  const remind = async (memberId: string) => {
    const r = await api<{ sent: boolean; hasDevice: boolean; reason?: string }>("POST", `/push/remind/${memberId}`, undefined, session.token).catch(() => null);
    setNudged((x) => ({ ...x, [memberId]: r?.hasDevice ? (r.sent ? "sent" : "recent") : "none" }));
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow text-jade"><L id="Bendahara" en="Treasurer" /> · <span className="hash">{circle.id}</span></p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight">{circle.name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p className="text-muted"><L id="Kamu mengatur jadwal. Uangnya tidak pernah lewat kamu." en="You run the schedule. The money never passes through you." /></p>
          <StatusPill s={circle.status} />
        </div>
      </div>

      {circle.status === "forming" && (
        <div className="card space-y-4 p-6">
          <p className="font-bold"><L id={`Undang anggota (${circle.members.length}/${circle.size})`} en={`Invite members (${circle.members.length}/${circle.size})`} /></p>
          <div className="rounded-2xl rounded-tr-sm bg-[#d9fdd3] p-4 text-sm leading-relaxed">{invite}</div>
          <div className="flex flex-wrap gap-2">
            <a href={wa(invite)} target="_blank" rel="noreferrer" className="btn btn-primary h-10 text-sm"><L id="Kirim lewat WhatsApp" en="Send on WhatsApp" /></a>
            <button onClick={() => copy("link", link)} className="btn btn-ghost h-10 text-sm">{copied === "link" ? "✓" : <L id="Salin tautan" en="Copy link" />}</button>
            <span className="hash self-center text-muted">{circle.inviteCode}</span>
          </div>
          <button disabled={circle.members.length < circle.size || !!busy} onClick={() => act("start", "/circle/start")} className="btn btn-primary h-12 w-full disabled:opacity-50">
            {busy === "start" ? "…" : <L id={circle.orderMode === "kocok" ? "Mulai arisan dan kocok putaran pertama" : "Mulai arisan"} en={circle.orderMode === "kocok" ? "Start the circle and draw round one" : "Start the circle"} />}
          </button>
        </div>
      )}

      {circle.bidding && (
        <div className="card space-y-3 p-6">
          <p className="font-bold"><L id={`Lelang putaran ${circle.bidding.round}`} en={`Bidding for round ${circle.bidding.round}`} /></p>
          <p className="text-sm text-muted"><L id={`${circle.bidding.bids.length} tawaran tertutup masuk. Potongan paling besar ${formatAmount(circle.bidding.maxDiscountBase, circle.asset)}.`} en={`${circle.bidding.bids.length} sealed bids in. Largest allowed discount ${formatAmount(circle.bidding.maxDiscountBase, circle.asset)}.`} /></p>
          <div className="flex flex-wrap gap-2">
            {circle.bidding.phase === "commit" && <button disabled={!!busy} onClick={() => act("close", "/bids/close")} className="btn btn-primary h-10 text-sm"><L id="Tutup tawaran, minta dibuka" en="Close bids, ask for reveals" /></button>}
            {circle.bidding.phase === "reveal" && <button disabled={!!busy} onClick={() => act("finish", "/bids/finish")} className="btn btn-primary h-10 text-sm"><L id="Tetapkan pemenang" en="Decide the winner" /></button>}
          </div>
        </div>
      )}

      {round && (
        <div className="card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold"><L id={`Putaran ${round.number}: ${name(round.recipientId)}`} en={`Round ${round.number}: ${name(round.recipientId)}`} /></p>
            <StatusPill s={round.status} />
          </div>
          {round.status === "scheduled" && (
            <>
              {circle.nextOpensAt && (
                <p className="text-sm text-muted">
                  <L id={`Sesuai jadwal, putaran ini dibuka sendiri ${new Date(circle.nextOpensAt).toLocaleString("id-ID", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Anggota diberi tahu lewat notifikasi. Kamu juga bisa membukanya sekarang.`}
                    en={`On schedule, this round opens by itself on ${new Date(circle.nextOpensAt).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Members get an alert. You can also open it now.`} />
                </p>
              )}
              <button disabled={!!busy} onClick={() => act("open", "/round/open")} className="btn btn-primary h-12 w-full"><L id={circle.nextOpensAt ? "Buka sekarang" : "Buka jendela setor"} en={circle.nextOpensAt ? "Open now" : "Open the collection window"} /></button>
            </>
          )}
          {["invoicing", "collecting"].includes(round.status) && (
            <>
              <p className="text-sm text-muted"><L id={`Tutup ${closes}. Kalau belum lengkap saat itu, semua setoran kembali sendiri.`} en={`Closes ${closes}. If it is not complete by then, every share returns on its own.`} /></p>
              {unpaid.length > 0 && (
                <ul className="divide-y divide-line rounded-2xl border border-line text-sm">
                  {unpaid.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                      <span className="flex-1 font-medium">{name(c.memberId)}</span>
                      <StatusPill s={c.status} />
                      {nudged[c.memberId] === "sent" && <span className="text-xs text-jade"><L id="notifikasi terkirim" en="alert sent" /></span>}
                      {nudged[c.memberId] === "recent" && <span className="text-xs text-muted"><L id="baru diingatkan" en="reminded recently" /></span>}
                      <a href={wa(reminder(name(c.memberId)))} onClick={() => void remind(c.memberId)} target="_blank" rel="noreferrer" className="text-xs font-semibold text-jade underline"><L id="Ingatkan" en="Remind" /></a>
                    </li>
                  ))}
                </ul>
              )}
              <button disabled={!!busy} onClick={() => { if (confirm(t("Batalkan putaran? Semua setoran yang terkunci kembali ke penyetornya.", "Cancel the round? Every locked share returns to its payer."))) act("cancel", "/round/cancel"); }}
                className="btn btn-ghost h-10 text-sm text-signal"><L id="Batalkan putaran, kembalikan semua" en="Cancel the round, refund everyone" /></button>
            </>
          )}
        </div>
      )}

      {err && <p className="text-sm text-signal">{err}</p>}
      <Link href={`/l/${circle.id}`} className="inline-block font-semibold text-jade underline"><L id="Lihat arisan seperti anggota" en="See the circle as members do" /></Link>
    </div>
  );
}
