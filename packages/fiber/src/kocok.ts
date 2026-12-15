// Provably fair "kocok" (draw) for arisan rounds.
//
// How it works:
// 1. When the circle starts, the coordinator picks a secret seed and publishes
//    only commitment = sha256(seed). Nobody can change the seed later without
//    the commitment breaking.
// 2. The recipient of round r must be known before collection starts, because
//    the recipient's own node issues the hold invoices. So the draw for round r
//    happens when round r-1 settles, mixing the seed with every payment hash
//    locked in round r-1. For round 1 the entropy is the random nonce each
//    member supplied when joining. Neither kind of entropy exists when the
//    coordinator commits, so it cannot pick a winner in advance, and members
//    cannot steer the result without knowing the seed.
// 3. When the circle ends the seed is revealed. Anyone can recompute every draw
//    in their browser with verifyDraw.
//
// Only members who have not received a payout yet are eligible, so everyone
// wins exactly once over the life of the circle.

import { bytesToHex, hexToBytes, sha256, sha256Hex, type Hex32 } from "./hash.ts";

export async function newSeed(): Promise<{ seed: Hex32; commitment: Hex32 }> {
  const seed = bytesToHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  return { seed, commitment: await commitSeed(seed) };
}

export async function commitSeed(seed: string): Promise<Hex32> {
  return sha256Hex(hexToBytes(seed));
}

export interface DrawInput {
  seed: string;
  roundNumber: number;
  /** Payment hashes from the previous round, or member join nonces for round 1. Any order. */
  entropy: string[];
  /** Member ids still waiting for their payout, any order. */
  eligibleMemberIds: string[];
}

export interface DrawResult {
  winnerId: string;
  /** Hex digest that the index was derived from, shown in the UI for auditing. */
  digest: Hex32;
  index: number;
  orderedEligible: string[];
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export async function draw(input: DrawInput): Promise<DrawResult> {
  if (input.eligibleMemberIds.length === 0) throw new Error("No eligible members left to draw");
  const orderedEligible = [...new Set(input.eligibleMemberIds)].sort();
  const hashes = [...new Set(input.entropy.map((h) => h.toLowerCase()))].sort();
  const enc = new TextEncoder();
  const material = concat([
    enc.encode("aldgate-kocok-v1"),
    hexToBytes(input.seed),
    enc.encode(`round:${input.roundNumber}`),
    ...hashes.map((h) => hexToBytes(h)),
  ]);
  const digestBytes = await sha256(material);
  // Rejection-free modulo over a 256-bit number: bias is below 2^-200 for any
  // realistic circle size, which is negligible.
  let n = 0n;
  for (const b of digestBytes) n = (n << 8n) | BigInt(b);
  const index = Number(n % BigInt(orderedEligible.length));
  return { winnerId: orderedEligible[index]!, digest: bytesToHex(digestBytes), index, orderedEligible };
}

export async function verifyDraw(
  input: DrawInput & { commitment: string; claimedWinnerId: string },
): Promise<{ ok: boolean; reason?: string; result?: DrawResult }> {
  const commitment = await commitSeed(input.seed);
  if (commitment.toLowerCase() !== input.commitment.toLowerCase()) {
    return { ok: false, reason: "Seed does not match the published commitment" };
  }
  const result = await draw(input);
  if (result.winnerId !== input.claimedWinnerId) {
    return { ok: false, reason: `Draw gives ${result.winnerId}, not ${input.claimedWinnerId}`, result };
  }
  return { ok: true, result };
}
