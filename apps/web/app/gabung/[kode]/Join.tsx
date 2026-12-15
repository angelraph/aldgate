"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { L, useT } from "@/lib/lang";
import { API, PUBKEY, api, formatAmount, randomHex32, saveSession, sessionFor } from "@/lib/app";
import { NodeKeyField, Offline } from "@/components/app/Bits";

type Invite = { id: string; name: string; status: string; shareIdr: string; shareBase: string; size: number; joined: number; orderMode: string; keyMode: string; guarantee: boolean; windowSeconds: number; treasurer: string; asset?: string };

const rp = (n: string) => "Rp" + Number(n).toLocaleString("id-ID");

export function Join() {
  const t = useT();
  const router = useRouter();
  const { kode } = useParams<{ kode: string }>();
  const [inv, setInv] = useState<Invite | null>(null);
  const [err, setErr] = useState("");
  const [me, setMe] = useState("");
  const [phone, setPhone] = useState("");
  const [nodeKey, setNodeKey] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!API) return;
    api<Invite>("GET", `/invites/${encodeURIComponent(kode)}`).then((i) => {
      if (sessionFor(i.id)) router.replace(`/l/${i.id}`);
      setInv(i);
    }).catch((e) => setErr((e as Error).message));
  }, [kode, router]);

  const join = async () => {
    setErr("");
    setBusy(true);
    try {
      const r = await api<{ circleId: string; memberId: string; token: string }>("POST", `/invites/${encodeURIComponent(kode)}/join`, {
        displayName: me.trim(), phone, nodePubkey: nodeKey.toLowerCase(), joinNonce: randomHex32(),
      });
      saveSession({ circleId: r.circleId, memberId: r.memberId, token: r.token, name: me.trim(), circleName: inv!.name, treasurer: false });
      router.push(`/l/${r.circleId}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const order = inv?.orderMode === "kocok" ? t("diundi (kocok)", "drawn (kocok)") : inv?.orderMode === "lelang" ? t("lelang, tawaran tertutup", "bidding, sealed bids") : t("urutan tetap", "fixed order");
  const ok = me.trim() && phone.replace(/\D/g, "").length >= 8 && PUBKEY.test(nodeKey) && !busy && inv?.status === "forming";

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow text-jade"><L id="Undangan arisan" en="Arisan invite" /> · <span className="hash">{kode}</span></p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">{inv?.name ?? <L id="Memuat…" en="Loading…" />}</h1>
        {inv && <p className="mt-3 text-muted"><L id={`Dibuat oleh ${inv.treasurer}. ${inv.joined} dari ${inv.size} orang sudah bergabung.`} en={`Started by ${inv.treasurer}. ${inv.joined} of ${inv.size} people have joined.`} /></p>}
      </div>
      <Offline />
      {inv && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact v={rp(inv.shareIdr)} id="setoran" en="share" sub={formatAmount(inv.shareBase, inv.asset ?? "CKB")} />
          <Fact v={rp(String(Number(inv.shareIdr) * (inv.size - 1)))} id="pot per putaran" en="pot per round" />
          <Fact v={order} id="urutan" en="order" />
          <Fact v={inv.guarantee ? t("ya", "yes") : t("tidak", "no")} id="jaminan bergulir" en="rolling guarantee" />
        </div>
      )}
      {inv && inv.status !== "forming" && <p className="rounded-2xl bg-[#fdeeee] p-4 text-sm text-signal"><L id="Arisan ini sudah dimulai, tidak bisa bergabung lagi." en="This circle has already started and cannot take new members." /></p>}
      {inv && inv.status === "forming" && (
        <div className="card space-y-4 p-6">
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={me} onChange={(e) => setMe(e.target.value.slice(0, 40))} placeholder={t("Namamu", "Your name")} aria-label={t("Namamu", "Your name")} className="h-12 rounded-2xl border border-line bg-paper px-4 outline-none focus:border-jade" />
            <input value={phone} onChange={(e) => setPhone(e.target.value.slice(0, 24))} placeholder="0812…" inputMode="tel" aria-label={t("Nomor HP", "Phone")} className="h-12 rounded-2xl border border-line bg-paper px-4 outline-none focus:border-jade" />
          </div>
          <NodeKeyField value={nodeKey} onChange={setNodeKey} />
          <button disabled={!ok} onClick={join} className="btn btn-primary h-12 w-full disabled:cursor-not-allowed disabled:opacity-50"><L id="Gabung" en="Join" /></button>
          <p className="text-xs text-muted"><L id="Nomor HP disimpan sebagai hash dan hanya ditampilkan tersamar ke anggota lain." en="Your phone number is stored as a hash and shown masked to other members." /></p>
        </div>
      )}
      {err && <p className="text-sm text-signal">{err}</p>}
    </div>
  );
}

function Fact({ v, id, en, sub }: { v: string; id: string; en: string; sub?: string }) {
  return (
    <div className="card p-4">
      <p className="font-mono text-base font-bold">{v}</p>
      {sub && <p className="hash text-xs text-muted">{sub}</p>}
      <p className="mt-1 text-xs text-muted"><L id={id} en={en} /></p>
    </div>
  );
}
