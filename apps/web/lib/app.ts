"use client";

// Client side of the app screens: the coordinator API, the member's saved
// circles (kept only in this browser), and a live view of one circle that
// refetches on every WebSocket "changed" ping.

import { useCallback, useEffect, useRef, useState } from "react";

export const API = process.env.NEXT_PUBLIC_API_URL;

export type Contribution = {
  id: string; memberId: string; paymentHash: string | null; amountBase: string; status: string;
  payerStatus: string | null; receiverStatus: string | null; hasInvoice: boolean; keyRevealed: boolean; preimage: string | null;
};
export type Round = {
  id: string; number: number; attempt: number; recipientId: string; status: string;
  opensAt: string | null; closesAt: string | null; settledAt: string | null; discountBase: string;
  drawDigest: string | null; contributions: Contribution[];
  fees: { memberId: string; paymentHash: string; amountBase: string; status: string }[];
};
export type Member = { id: string; displayName: string; phone: string; nodePubkey: string; isTreasurer: boolean; position: number; payoutRound: number | null };
export type Circle = {
  id: string; name: string; status: string; shareBase: string; shareIdr: string; size: number;
  orderMode: string; keyMode: string; guarantee: boolean; feeBase: string; windowSeconds: number;
  seedCommitment: string; seedRevealed: string | null; currentRound: number; currentRoundId: string | null;
  cadence?: "week" | "month" | null; firstMeetAt?: string | null; nextOpensAt?: string | null;
  attestor: string | null; inviteCode?: string; asset: string; decimals?: number; chain?: "testnet" | "mainnet";
  bidding: null | { round: number; phase: string | null; maxDiscountBase: string; bids: { memberId: string; status: string; discountBase?: string }[] };
  members: Member[]; rounds: Round[];
  guarantees: { id: string; memberId: string; round: number; recipientId: string; paymentHash: string; amountBase: string; status: string }[];
};
export type LedgerEvent = { seq: number; type: string; payload: Record<string, unknown>; at: string; hash: string; prevHash: string };

export type Session = { circleId: string; memberId: string; token: string; name: string; circleName: string; treasurer: boolean };

const KEY = "aldgate:sessions";
export function sessions(): Session[] {
  if (typeof localStorage === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Session[]; } catch { return []; }
}
export function saveSession(s: Session) {
  const rest = sessions().filter((x) => x.circleId !== s.circleId);
  localStorage.setItem(KEY, JSON.stringify([s, ...rest]));
}
export function sessionFor(circleId: string) {
  return sessions().find((s) => s.circleId === circleId);
}

export function savedNodeKey() {
  return typeof localStorage === "undefined" ? "" : localStorage.getItem("aldgate:node") ?? "";
}
export function saveNodeKey(k: string) {
  localStorage.setItem("aldgate:node", k);
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function api<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  if (!API) throw new ApiError(0, "offline", "Server Aldgate belum terhubung ke situs ini. / The Aldgate server is not connected yet.");
  const waking = "Server Aldgate sedang bangun, coba lagi dalam satu menit. / The Aldgate server is waking up, try again in a minute.";
  const r = await fetch(API + path, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  }).catch(() => { throw new ApiError(0, "offline", waking); });
  const j = await r.json().catch(() => null);
  // A sleeping or rebuilding host answers with an HTML page, not our JSON.
  if (j === null) throw new ApiError(r.status, "offline", waking);
  if (!r.ok) throw new ApiError(r.status, j.error ?? "error", j.message ?? `HTTP ${r.status}`);
  return j as T;
}

export const randomHex32 = () => "0x" + [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
export const PUBKEY = /^0[23][0-9a-f]{64}$/i;

/** One circle, live. Refetches on WebSocket pings and every 10 s as a fallback. */
export function useCircle(circleId: string) {
  const [circle, setCircle] = useState<Circle | null>(null);
  const [events, setEvents] = useState<LedgerEvent[]>([]);
  const [error, setError] = useState("");
  const [session, setSession] = useState<Session | undefined>();
  const tokenRef = useRef<string | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const [c, l] = await Promise.all([
        api<Circle>("GET", `/circles/${circleId}`, undefined, tokenRef.current),
        api<{ events: LedgerEvent[] }>("GET", `/circles/${circleId}/ledger`),
      ]);
      setCircle(c);
      setEvents(l.events);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [circleId]);

  useEffect(() => {
    const s = sessionFor(circleId);
    setSession(s);
    tokenRef.current = s?.token;
    load();
    if (!API) return;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(API.replace(/^http/, "ws") + `/ws?circle=${encodeURIComponent(circleId)}`);
      ws.onmessage = () => load();
    } catch { /* polling below still works */ }
    const t = setInterval(load, 10_000);
    return () => { clearInterval(t); ws?.close(); };
  }, [circleId, load]);

  return { circle, events, error, session, reload: load };
}

export function latestRounds(rounds: Round[]) {
  const m = new Map<number, Round>();
  for (const r of rounds) if (!m.has(r.number) || m.get(r.number)!.attempt < r.attempt) m.set(r.number, r);
  return [...m.values()].sort((a, b) => a.number - b.number);
}
export function currentRound(c: Circle) {
  return c.rounds.find((r) => r.id === c.currentRoundId) ?? latestRounds(c.rounds).find((r) => r.status !== "settled");
}

/** Token decimals by symbol: USDI has 6, CKB and RUSD have 8. */
const DECIMALS: Record<string, number> = { USDI: 6 };

export function formatAmount(base: string | bigint, asset: string) {
  const d = DECIMALS[asset] ?? 8;
  const unit = 10n ** BigInt(d);
  const b = BigInt(base);
  const whole = b / unit;
  const frac = (b % unit).toString().padStart(d, "0").replace(/0+$/, "");
  const en = numberLocale() === "en-US";
  return `${whole.toLocaleString(numberLocale())}${frac ? (en ? "." : ",") + frac.slice(0, 4) : ""} ${asset}`;
}

/** Token amounts follow the page language: 206.06 in English, 206,06 in Bahasa. */
export function numberLocale(): "en-US" | "id-ID" {
  return typeof document !== "undefined" && document.documentElement.lang === "en" ? "en-US" : "id-ID";
}

export async function sha256Hex(hex: string) {
  const bytes = new Uint8Array(hex.replace(/^0x/, "").match(/../g)!.map((x) => parseInt(x, 16)));
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "0x" + [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const STATUS_LABEL: Record<string, [string, string]> = {
  scheduled: ["terjadwal", "scheduled"], invoicing: ["menyiapkan tagihan", "preparing invoices"], collecting: ["mengumpulkan", "collecting"],
  ready: ["lengkap, menunggu kunci", "complete, waiting for keys"], settling: ["melunasi", "settling"], settled: ["lunas", "settled"],
  cancelling: ["dibatalkan", "cancelling"], cancelled: ["dibatalkan, uang kembali", "cancelled, refunded"],
  awaiting_hash: ["menyiapkan kunci", "making a key"], awaiting_invoice: ["menunggu tagihan", "waiting for invoice"], invoiced: ["belum bayar", "not paid"],
  paying: ["mengirim", "sending"], locked: ["terkunci", "locked"], refunded: ["kembali", "refunded"], covered: ["ditutup jaminan", "covered by guarantee"],
  failed: ["gagal", "failed"], lapsed: ["kedaluwarsa", "lapsed"],
  forming: ["mengumpulkan anggota", "gathering members"], active: ["berjalan", "running"], completed: ["selesai", "completed"],
};
