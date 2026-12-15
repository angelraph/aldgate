"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { L } from "@/lib/lang";
import { API, PUBKEY, STATUS_LABEL, saveNodeKey, savedNodeKey, sha256Hex, type Contribution } from "@/lib/app";

/** The member's Fiber node public key. Remembered in this browser. */
export function NodeKeyField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  useEffect(() => {
    if (!value) {
      const k = savedNodeKey();
      if (k) onChange(k);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ok = PUBKEY.test(value.trim());
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-sm font-semibold"><L id="Kunci publik node Fiber-mu" en="Your Fiber node's public key" /></span>
        {value && <span className={`text-xs font-semibold ${ok ? "text-jade" : "text-signal"}`}>{ok ? "✓" : <L id="66 karakter, diawali 02 atau 03" en="66 characters, starting 02 or 03" />}</span>}
      </div>
      <input value={value} onChange={(e) => { onChange(e.target.value.trim()); if (PUBKEY.test(e.target.value.trim())) saveNodeKey(e.target.value.trim()); }}
        placeholder="02…" spellCheck={false} className="hash h-12 w-full rounded-2xl border border-line bg-paper px-4 outline-none focus:border-jade" />
      <p className="mt-2 text-xs text-muted">
        <L id="Dari node_info di node Fiber-mu. Setoranmu hanya bisa dibayar ke node penerima, dan pot hanya bisa masuk ke node ini." en="From node_info on your Fiber node. Your shares can only pay the recipient's node, and your pot can only land on this one." />{" "}
        <Link href="/dompet" className="font-semibold text-jade underline"><L id="Belum punya node? Nyalakan satu di browser ini." en="No node yet? Start one in this browser." /></Link>
      </p>
    </div>
  );
}

export function Offline() {
  if (API) return null;
  return (
    <div className="rounded-2xl border border-brass/40 bg-[#fbf3e2] p-4 text-sm">
      <L id="Server testnet Aldgate belum terhubung ke situs ini, jadi layar ini belum bisa memuat data. Semua yang lain di situs ini bisa dicoba sekarang." en="The Aldgate testnet server is not connected to this site yet, so this screen cannot load data. Everything else on the site works now." />{" "}
      <Link href="/coba" className="font-semibold text-jade underline"><L id="Coba putaran latihan" en="Try a practice round" /></Link>
    </div>
  );
}

export function StatusPill({ s }: { s: string }) {
  const [id, en] = STATUS_LABEL[s] ?? [s, s];
  const tone = ["settled", "locked", "completed", "covered"].includes(s) ? "bg-[#dff2ea] text-jade"
    : ["cancelled", "cancelling", "refunded", "failed", "lapsed"].includes(s) ? "bg-[#fdeeee] text-signal"
    : ["ready", "settling", "active"].includes(s) ? "bg-[#fbf3e2] text-[#8a6416]" : "bg-paper text-muted";
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}><L id={id} en={en} /></span>;
}

/** Everything needed to check one share without trusting Aldgate. */
export function ProofDrawer({ c, payeeKey, onClose }: { c: Contribution; payeeKey: string; onClose: () => void }) {
  const [match, setMatch] = useState<boolean | null>(null);
  useEffect(() => {
    if (c.preimage && c.paymentHash) sha256Hex(c.preimage).then((h) => setMatch(h.toLowerCase() === c.paymentHash!.toLowerCase()));
  }, [c]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 sm:items-center" onClick={onClose}>
      <div className="max-h-[85vh] w-full max-w-lg overflow-auto rounded-t-3xl bg-white p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="font-bold"><L id="Bukti setoran" en="Share proof" /></p>
          <button onClick={onClose} className="text-muted" aria-label="close">✕</button>
        </div>
        <dl className="mt-4 space-y-4 text-sm">
          <Row k={["Status", "Status"]}><StatusPill s={c.status} /></Row>
          <Row k={["Hash pembayaran", "Payment hash"]}><span className="hash break-all">{c.paymentHash ?? "…"}</span></Row>
          <Row k={["Node penerima (payee)", "Recipient node (payee)"]}><span className="hash break-all">{payeeKey}</span>
            <p className="mt-1 text-xs text-muted"><L id="Koordinator menolak tagihan yang payee-nya bukan node ini, jadi uang tidak bisa dibelokkan." en="The coordinator rejects any invoice whose payee is not this node, so money cannot be redirected." /></p>
          </Row>
          <Row k={["Laporan dua sisi", "Two-sided report"]}>
            <span><L id="penyetor" en="payer" />: <b>{c.payerStatus ?? "-"}</b> · <L id="penerima" en="recipient" />: <b>{c.receiverStatus ?? "-"}</b></span>
          </Row>
          <Row k={["Kunci (preimage)", "Key (preimage)"]}>
            {c.preimage ? (
              <>
                <span className="hash break-all">{c.preimage}</span>
                <p className={`mt-1 text-xs font-semibold ${match ? "text-jade" : match === false ? "text-signal" : "text-muted"}`}>
                  {match === null ? "…" : match ? <L id="✓ sha256(kunci) sama dengan hash, dihitung di perambanmu" en="✓ sha256(key) equals the hash, computed in your browser" /> : <L id="✗ tidak cocok" en="✗ does not match" />}
                </p>
              </>
            ) : <span className="text-muted"><L id="Belum dibuka. Kunci hanya dilepas setelah semua setoran terkunci." en="Not opened yet. Keys are released only after every share is locked." /></span>}
          </Row>
        </dl>
      </div>
    </div>
  );
}

function Row({ k, children }: { k: [string, string]; children: React.ReactNode }) {
  return (
    <div>
      <dt className="eyebrow mb-1 text-muted"><L id={k[0]} en={k[1]} /></dt>
      <dd>{children}</dd>
    </div>
  );
}
