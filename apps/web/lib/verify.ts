// Browser-side checks for an Aldgate circle record. The chain format and the
// canonical JSON are the same as apps/coordinator/src/ledger.ts, and the draw
// below mirrors packages/fiber/src/kocok.ts step for step. Because the record
// it checks was produced by the coordinator's own draw, a ✓ here also proves
// the two implementations agree.

function bytesToHex(bytes: Uint8Array) {
  let out = "0x";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}
function hexToBytes(hex: string) {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) throw new Error(`Invalid hex: ${hex}`);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}
async function sha256(bytes: Uint8Array) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}
export async function commitSeed(seed: string) {
  return bytesToHex(await sha256(hexToBytes(seed)));
}
async function draw(seed: string, roundNumber: number, entropy: string[], eligibleMemberIds: string[]) {
  const orderedEligible = [...new Set(eligibleMemberIds)].sort();
  const hashes = [...new Set(entropy.map((h) => h.toLowerCase()))].sort();
  const enc = new TextEncoder();
  const parts = [enc.encode("aldgate-kocok-v1"), hexToBytes(seed), enc.encode(`round:${roundNumber}`), ...hashes.map(hexToBytes)];
  const material = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    material.set(p, o);
    o += p.length;
  }
  const digestBytes = await sha256(material);
  let n = 0n;
  for (const b of digestBytes) n = (n << 8n) | BigInt(b);
  const index = Number(n % BigInt(orderedEligible.length));
  return { winnerId: orderedEligible[index]!, digest: bytesToHex(digestBytes), index, orderedEligible };
}
async function verifyDraw(i: { seed: string; commitment: string; roundNumber: number; entropy: string[]; eligibleMemberIds: string[]; claimedWinnerId: string }) {
  if ((await commitSeed(i.seed)).toLowerCase() !== i.commitment.toLowerCase()) return { ok: false, reason: "Seed does not match the commitment", result: undefined };
  const result = await draw(i.seed, i.roundNumber, i.entropy, i.eligibleMemberIds);
  if (result.winnerId !== i.claimedWinnerId) return { ok: false, reason: `Draw gives ${result.winnerId}`, result };
  return { ok: true, reason: undefined, result };
}

export interface LedgerEvent {
  seq: number;
  type: string;
  payload: Record<string, unknown>;
  at: string;
  prevHash: string;
  hash: string;
}

export const GENESIS = "0".repeat(64);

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

async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function eventHash(circleId: string, e: Omit<LedgerEvent, "hash">) {
  return sha256hex(`${circleId}|${e.seq}|${e.type}|${canonical(e.payload)}|${e.at}|${e.prevHash}`);
}

export type ChainRow = { seq: number; type: string; ok: boolean; computed: string; linkOk: boolean };

export async function checkChain(circleId: string, events: LedgerEvent[]) {
  const rows: ChainRow[] = [];
  let prev = GENESIS;
  let firstBad: number | undefined;
  for (const e of events) {
    const computed = await eventHash(circleId, { seq: e.seq, type: e.type, payload: e.payload, at: e.at, prevHash: e.prevHash });
    const linkOk = e.prevHash === prev;
    const ok = linkOk && computed === e.hash;
    if (!ok && firstBad === undefined) firstBad = e.seq;
    rows.push({ seq: e.seq, type: e.type, ok, computed, linkOk });
    prev = e.hash;
  }
  return { ok: firstBad === undefined, rows, firstBad };
}

export interface DrawRow {
  round: number;
  claimed: string;
  ok: boolean;
  reason?: string;
  digest?: string;
  index?: number;
  eligible: string[];
}

export async function checkSeedAndDraws(events: LedgerEvent[], names: Map<string, string>) {
  const created = events.find((e) => e.type === "circle_created")?.payload as { seedCommitment?: string } | undefined;
  const completed = events.find((e) => e.type === "circle_completed")?.payload as { seed?: string } | undefined;
  const commitment = created?.seedCommitment ?? "";
  const seed = completed?.seed;
  const seedOk = seed ? (await commitSeed(seed)).toLowerCase() === commitment.toLowerCase() : null;
  const draws: DrawRow[] = [];
  if (seed) {
    for (const e of events.filter((x) => x.type === "recipient_chosen")) {
      const p = e.payload as { mode: string; round: number; entropy?: string[]; eligible?: string[]; recipientId: string };
      if (p.mode !== "kocok" || !p.entropy || !p.eligible) continue;
      const r = await verifyDraw({ seed, commitment, roundNumber: p.round, entropy: p.entropy, eligibleMemberIds: p.eligible, claimedWinnerId: p.recipientId });
      draws.push({
        round: p.round,
        claimed: names.get(p.recipientId) ?? p.recipientId,
        ok: r.ok,
        reason: r.reason,
        digest: r.result?.digest,
        index: r.result?.index,
        eligible: (r.result?.orderedEligible ?? p.eligible).map((id) => names.get(id) ?? id),
      });
    }
  }
  return { commitment, seed, seedOk, draws };
}

export interface AttestationRow {
  round: number;
  attempt: number;
  held: number;
  ok: boolean;
  attestor: string;
}

/**
 * Check every hub attestation in the record: an Ed25519 signature, by the key
 * the circle published at creation, over the payments the hub said it held.
 * Same message format as apps/coordinator/src/witness.ts.
 */
export async function checkAttestations(events: LedgerEvent[]): Promise<{ rows: AttestationRow[]; ok: boolean | null; supported: boolean }> {
  const published = (events.find((e) => e.type === "circle_created")?.payload as { attestor?: string } | undefined)?.attestor;
  const list = events.filter((e) => e.type === "hub_attested").map((e) => e.payload as unknown as {
    round: number; attempt: number; recipient: string; paymentHashes: string[]; at: string; attestor: string; signature: string;
  });
  if (list.length === 0) return { rows: [], ok: null, supported: true };
  const rows: AttestationRow[] = [];
  let supported = true;
  for (const a of list) {
    const msg = `aldgate-attest-v1|${a.round}|${a.attempt}|${a.recipient.toLowerCase()}|${[...a.paymentHashes].map((h) => h.toLowerCase()).sort().join(",")}|${a.at}`;
    let ok = false;
    try {
      const key = await crypto.subtle.importKey("raw", hexToBytes(a.attestor) as BufferSource, { name: "Ed25519" }, false, ["verify"]);
      ok = await crypto.subtle.verify("Ed25519", key, hexToBytes(a.signature) as BufferSource, new TextEncoder().encode(msg));
    } catch {
      supported = false;
    }
    if (published && a.attestor !== published) ok = false;
    rows.push({ round: a.round, attempt: a.attempt, held: a.paymentHashes.length, ok, attestor: a.attestor });
  }
  return { rows, ok: supported ? rows.every((r) => r.ok) : null, supported };
}
