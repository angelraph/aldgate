// Real recorded testnet runs, copied from docs/ by the build. Nothing here is
// invented: every hash and time below came out of scripts/e2e-round.ts and
// scripts/spike.ts against live fnn nodes on CKB testnet.

import e2e from "@/data/evidence-ckb.json";
import spike from "@/data/spike-ckb.json";

export type LedgerEvent = (typeof e2e.ledger.events)[number];

export const evidence = e2e;
export const spikeRun = spike;

export function rupiah(n: number) {
  return "Rp" + Math.round(n).toLocaleString("id-ID");
}

export function shortHash(h: string, n = 8) {
  const s = h.startsWith("0x") ? h : `0x${h}`;
  return `${s.slice(0, n + 2)}…${s.slice(-6)}`;
}

/** Seconds from a round opening to it settling, per settled round. */
export function settleSeconds(): number[] {
  const ev = e2e.ledger.events;
  const out: number[] = [];
  for (const e of ev) {
    if (e.type !== "round_settled") continue;
    const p = e.payload as { round: number; attempt: number };
    const open = [...ev].reverse().find(
      (x) => x.type === "round_opened" && (x.payload as { round: number }).round === p.round && x.seq < e.seq,
    );
    if (open) out.push((Date.parse(e.at) - Date.parse(open.at)) / 1000);
  }
  return out;
}

export function recordedStats() {
  const ev = e2e.ledger.events;
  const secs = settleSeconds().sort((a, b) => a - b);
  return {
    roundsSettled: ev.filter((e) => e.type === "round_settled").length,
    sharesSettled: ev.filter((e) => e.type === "share_settled").length,
    sharesRefunded: ev.filter((e) => e.type === "share_refunded").length,
    ledgerEvents: ev.length,
    medianSettleSeconds: secs.length ? secs[Math.floor(secs.length / 2)]! : 0,
    recordedAt: e2e.finishedAt,
  };
}

/** Most recent share events with their payment hashes, for the live-looking feed. */
export function recentShareEvents(limit = 8) {
  return e2e.ledger.events
    .filter((e) => ["share_locked", "share_settled", "share_refunded", "round_settled", "round_cancelled"].includes(e.type))
    .slice(-limit)
    .reverse();
}
