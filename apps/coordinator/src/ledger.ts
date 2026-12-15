// Hash-chained event log. Every event's hash covers its circle, sequence number,
// type, payload, time and the previous event's hash. verifyChain recomputes the
// whole chain; the web app runs the same check in the browser.

import { asc, desc, eq } from "drizzle-orm";
import type { Db } from "./db.js";
import { events } from "./schema.js";
import { newId, sha256hex } from "./crypto.js";

export const GENESIS = "0".repeat(64);

export interface LedgerEvent {
  seq: number;
  type: string;
  payload: Record<string, unknown>;
  at: string;
  prevHash: string;
  hash: string;
}

/** Stable JSON: keys sorted, bigint as string. Must match the browser verifier. */
export function canonical(value: unknown): string {
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`)
    .join(",")}}`;
}

export function eventHash(circleId: string, e: Omit<LedgerEvent, "hash">): string {
  return sha256hex(`${circleId}|${e.seq}|${e.type}|${canonical(e.payload)}|${e.at}|${e.prevHash}`);
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export async function appendEvent(
  db: Db | Tx,
  circleId: string,
  type: string,
  payload: Record<string, unknown>,
  at: Date = new Date(),
): Promise<LedgerEvent> {
  const last = await db.select().from(events).where(eq(events.circleId, circleId)).orderBy(desc(events.seq)).limit(1);
  const seq = (last[0]?.seq ?? 0) + 1;
  const prevHash = last[0]?.hash ?? GENESIS;
  const iso = at.toISOString();
  const clean = JSON.parse(canonical(payload)) as Record<string, unknown>;
  const hash = eventHash(circleId, { seq, type, payload: clean, at: iso, prevHash });
  await db.insert(events).values({ id: newId("ev"), circleId, seq, type, payload: clean, at, prevHash, hash });
  return { seq, type, payload: clean, at: iso, prevHash, hash };
}

export async function listEvents(db: Db, circleId: string): Promise<LedgerEvent[]> {
  const rows = await db.select().from(events).where(eq(events.circleId, circleId)).orderBy(asc(events.seq));
  return rows.map((r) => ({
    seq: r.seq,
    type: r.type,
    payload: r.payload,
    at: r.at.toISOString(),
    prevHash: r.prevHash,
    hash: r.hash,
  }));
}

export function verifyChain(circleId: string, list: LedgerEvent[]): { ok: boolean; brokenAt?: number } {
  let prev = GENESIS;
  for (const e of list) {
    if (e.prevHash !== prev) return { ok: false, brokenAt: e.seq };
    const { hash, ...rest } = e;
    if (eventHash(circleId, rest) !== hash) return { ok: false, brokenAt: e.seq };
    prev = hash;
  }
  return { ok: true };
}
