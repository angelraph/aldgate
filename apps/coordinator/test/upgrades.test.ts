// Protocol upgrades: payer-held keys, hub witness, jaminan bergulir,
// arisan lelang, platform fee, Rapor and the evidence export.

import { describe, expect, it, beforeAll, beforeEach } from "vitest";
import { randomBytes } from "node:crypto";
import { newPreimage, preimageMatches, verifyAttestationSignature, bidCommitmentOf } from "@aldgate/fiber";
import { openDb, type Db } from "../src/db.js";
import { Vault } from "../src/crypto.js";
import { Service, type Actor, type InvoiceInspector, type ParsedInvoice } from "../src/service.js";
import { Attestor, verifyAttestation, type FeeNode, type HubWitness } from "../src/witness.js";
import { verifyChain } from "../src/ledger.js";
import type { LiquidityProvider } from "../src/liquidity.js";

const hex32 = () => "0x" + randomBytes(32).toString("hex");
const pubkey = () => "02" + randomBytes(32).toString("hex");

const inspector: InvoiceInspector = {
  async parse(invoice): Promise<ParsedInvoice> {
    const [, paymentHash, amount, payee] = invoice.split(":");
    return { paymentHash: paymentHash!, amountBase: BigInt(amount!), payeePubkey: payee!, udt: null, expirySeconds: 600 };
  },
};

let clock = new Date("2026-12-16T08:00:00Z");
const tick = (ms: number) => (clock = new Date(clock.getTime() + ms));

let db: Db;
beforeAll(async () => {
  db = (await openDb()).db;
}, 60_000);
beforeEach(() => {
  clock = new Date("2026-12-16T08:00:00Z");
});

/** A hub that holds whatever payments the test says it holds. */
class FakeHub implements HubWitness {
  held = new Map<string, Set<string>>();
  hold(recipient: string, hash: string) {
    const s = this.held.get(recipient) ?? new Set();
    s.add(hash.toLowerCase());
    this.held.set(recipient, s);
  }
  async heldTowards(pk: string) {
    return [...(this.held.get(pk) ?? [])].map((h) => ({ paymentHash: h, amountBase: 0n }));
  }
}

class FakeFeeNode implements FeeNode {
  pubkey = pubkey();
  invoices = new Map<string, string>();
  async invoice(i: { paymentHash: string; amountBase: bigint }) {
    this.invoices.set(i.paymentHash, "Open");
    return `fee:${i.paymentHash}:${i.amountBase}`;
  }
  async status(h: string) { return this.invoices.get(h) ?? "Open"; }
  async settle(h: string, p: string) {
    if (!(await preimageMatches(p, h))) throw new Error("bad fee preimage");
    this.invoices.set(h, "Paid");
  }
  async cancel(h: string) { this.invoices.set(h, "Cancelled"); }
}

/** Hub liquidity: how much the hub can push to each node, plus channels it opened. */
class FakeLiquidity implements LiquidityProvider {
  ready = new Map<string, bigint>();
  opening = new Set<string>();
  opened: { pubkey: string; amountBase: bigint }[] = [];
  async inbound(pk: string) { return { readyBase: this.ready.get(pk) ?? 0n, opening: this.opening.has(pk) }; }
  async open(pk: string, amountBase: bigint) {
    this.opened.push({ pubkey: pk, amountBase });
    this.opening.add(pk);
    return { channel: "0xtemp" + this.opened.length, fundedBase: amountBase };
  }
  confirm(pk: string) {
    const o = this.opened.filter((x) => x.pubkey === pk).at(-1)!;
    this.opening.delete(pk);
    this.ready.set(pk, (this.ready.get(pk) ?? 0n) + o.amountBase);
  }
}

interface Opts {
  size?: number;
  orderMode?: "fixed" | "kocok" | "lelang";
  keyMode?: "payer" | "coordinator";
  guarantee?: boolean;
  hub?: FakeHub;
  feeNode?: FakeFeeNode;
  liquidity?: FakeLiquidity;
}

async function setup(o: Opts = {}) {
  const size = o.size ?? 3;
  const svc = new Service({
    db,
    vault: new Vault("test-secret-0123456789"),
    inspector,
    asset: null,
    now: () => clock,
    witness: o.hub,
    attestor: o.hub ? new Attestor("attestor-secret-0123") : undefined,
    feeNode: o.feeNode,
    liquidity: o.liquidity,
  });
  const keys: Record<string, string> = {};
  const t = { displayName: "Bu Sari", phone: "0813-2222-0001", nodePubkey: pubkey(), joinNonce: hex32() };
  const created = await svc.createCircle({
    name: "Arisan Upgrade",
    shareIdr: 100_000n,
    size,
    orderMode: o.orderMode ?? "fixed",
    windowSeconds: 3600,
    keyMode: o.keyMode ?? "payer",
    guarantee: o.guarantee,
    feeIdr: o.feeNode ? 1000n : undefined,
    treasurer: t,
  });
  keys[created.memberId] = t.nodePubkey;
  const treasurer = await svc.authenticate(created.token);
  const view = await svc.circleView(created.circleId, treasurer);
  const actors: Actor[] = [treasurer];
  for (let i = 2; i <= size; i++) {
    const m = { displayName: `Anggota ${i}`, phone: `0813-2222-${String(i).padStart(4, "0")}`, nodePubkey: pubkey(), joinNonce: hex32() };
    const j = await svc.joinCircle(view.inviteCode!, m);
    keys[j.memberId] = m.nodePubkey;
    actors.push(await svc.authenticate(j.token));
  }
  // Each payer's own keys, as their node would keep them.
  const secrets = new Map<string, string>();
  const by = (id: string) => actors.find((a) => a.memberId === id)!;
  const recipient = async () => by((await svc.currentRound(created.circleId))!.recipientId);

  /** Payers send hashes (payer mode), recipient invoices, the given payers lock. */
  async function collect(payerIds?: string[]) {
    const rec = await recipient();
    for (const a of actors) {
      const mine = await svc.myContribution(a);
      const c = mine?.contribution;
      if (c && "needsHash" in c && c.needsHash && (!payerIds || payerIds.includes(a.memberId))) {
        const { preimage, paymentHash } = await newPreimage();
        secrets.set(c.id, preimage);
        await svc.submitHash(a, c.id, paymentHash);
      }
    }
    for (const r of await svc.invoiceRequests(rec)) {
      await svc.submitInvoice(rec, r.contributionId, `inv:${r.paymentHash}:${r.amountBase}:${keys[rec.memberId]}`);
    }
    const view = await svc.circleView(created.circleId);
    const round = view.rounds.find((r) => r.id === view.currentRoundId)!;
    for (const c of round.contributions) {
      if (payerIds && !payerIds.includes(c.memberId)) continue;
      if (!c.hasInvoice) continue;
      await svc.payerStatus(by(c.memberId), c.id, "Inflight");
      o.hub?.hold(keys[rec.memberId]!, c.paymentHash!);
      await svc.receiverStatus(rec, c.id, "Received");
    }
    return { rec, round };
  }

  async function revealAll() {
    const view = await svc.circleView(created.circleId);
    const round = view.rounds.find((r) => r.id === view.currentRoundId)!;
    for (const c of round.contributions) {
      const p = secrets.get(c.id);
      if (p && c.status === "locked") await svc.revealPreimage(by(c.memberId), c.id, p);
    }
  }

  async function settle(rec: Actor) {
    for (const x of await svc.release(rec)) {
      if (x.kind === "guarantee") await svc.guaranteeReceiverStatus(rec, x.contributionId, "Paid");
      else await svc.receiverStatus(rec, x.contributionId, "Paid");
    }
  }

  /** Recipient of a guarantee creates the invoice, the guarantor locks it. */
  async function lockGuarantee(memberId: string, round: number) {
    const view = await svc.circleView(created.circleId);
    const g = view.guarantees.find((x) => x.memberId === memberId && x.round === round && !["released", "lapsed"].includes(x.status))!;
    const rec = by(g.recipientId);
    for (const r of await svc.guaranteeRequests(rec)) {
      if (r.guaranteeId === g.id) await svc.submitGuaranteeInvoice(rec, r.guaranteeId, `inv:${r.paymentHash}:${r.amountBase}:${keys[rec.memberId]}`);
    }
    await svc.guaranteePayerStatus(by(memberId), g.id, "Inflight");
    o.hub?.hold(keys[rec.memberId]!, g.paymentHash);
    await svc.guaranteeReceiverStatus(rec, g.id, "Received");
    return g;
  }

  return { svc, circleId: created.circleId, actors, keys, treasurer, by, recipient, collect, revealAll, settle, lockGuarantee, secrets };
}

describe("payer-held keys", () => {
  it("the coordinator never sees a key until every share is locked", async () => {
    const s = await setup({ size: 3 });
    await s.svc.startCircle(s.treasurer);
    await s.svc.openRound(s.treasurer);
    const { rec, round } = await s.collect();
    // No preimages on the server yet: release is blocked on payer keys.
    expect(round.contributions.every((c) => !c.keyRevealed)).toBe(true);
    await expect(s.svc.release(rec)).rejects.toThrow(/payer key/);

    // A wrong key is refused.
    const c0 = round.contributions[0]!;
    await expect(s.svc.revealPreimage(s.by(c0.memberId), c0.id, hex32())).rejects.toThrow(/does not match/);

    await s.revealAll();
    const released = await s.svc.release(rec);
    expect(released).toHaveLength(2);
    for (const r of released) expect(await preimageMatches(r.preimage, r.paymentHash)).toBe(true);
    await s.settle(rec);
    const view = await s.svc.circleView(s.circleId);
    expect(view.rounds[0]!.status).toBe("settled");
    expect((await s.svc.ledger(s.circleId)).verified.ok).toBe(true);
  });

  it("refuses a key while the round is still collecting", async () => {
    const s = await setup({ size: 3 });
    await s.svc.startCircle(s.treasurer);
    await s.svc.openRound(s.treasurer);
    const others = s.actors.filter((a) => a.memberId !== s.treasurer.memberId);
    const { round } = await s.collect([others[0]!.memberId]);
    const mine = round.contributions.find((c) => c.memberId === others[0]!.memberId)!;
    await expect(s.svc.revealPreimage(others[0]!, mine.id, s.secrets.get(mine.id)!)).rejects.toThrow(/Keep your key/);
  });

  it("a payer who never sends a hash lapses and the round is retried", async () => {
    const s = await setup({ size: 3 });
    await s.svc.startCircle(s.treasurer);
    await s.svc.openRound(s.treasurer);
    const others = s.actors.filter((a) => a.memberId !== s.treasurer.memberId);
    await s.collect([others[0]!.memberId]);
    tick(56 * 60 * 1000);
    await s.svc.sweep();
    const rec = await s.recipient();
    for (const c of await s.svc.cancelList(rec)) await s.svc.receiverStatus(rec, c.contributionId, "Cancelled");
    const view = await s.svc.circleView(s.circleId);
    expect(view.rounds[0]!.status).toBe("cancelled");
    expect(view.rounds[0]!.contributions.map((c) => c.status).sort()).toEqual(["lapsed", "refunded"]);
  });
});

describe("hub witness", () => {
  it("a round is complete only once the hub holds every share, and the attestation verifies", async () => {
    const hub = new FakeHub();
    const s = await setup({ size: 3, hub });
    await s.svc.startCircle(s.treasurer);
    await s.svc.openRound(s.treasurer);
    // Payer and recipient both say locked, but the hub holds nothing yet.
    const quiet = new FakeHub();
    const s2 = s; // same circle
    const view0 = await s2.svc.circleView(s2.circleId);
    expect(view0.rounds[0]!.status).toBe("invoicing");
    const rec = await s.recipient();
    for (const a of s.actors) {
      const c = (await s.svc.myContribution(a))?.contribution;
      if (c && "needsHash" in c && c.needsHash) {
        const k = await newPreimage();
        s.secrets.set(c.id, k.preimage);
        await s.svc.submitHash(a, c.id, k.paymentHash);
      }
    }
    for (const r of await s.svc.invoiceRequests(rec)) {
      await s.svc.submitInvoice(rec, r.contributionId, `inv:${r.paymentHash}:${r.amountBase}:${s.keys[rec.memberId]}`);
    }
    let view = await s.svc.circleView(s.circleId);
    for (const c of view.rounds[0]!.contributions) {
      await s.svc.payerStatus(s.by(c.memberId), c.id, "Inflight");
      await s.svc.receiverStatus(rec, c.id, "Received");
    }
    view = await s.svc.circleView(s.circleId);
    expect(view.rounds[0]!.status).toBe("collecting");
    expect(quiet.held.size).toBe(0);

    // The hub now holds both. The next sweep completes the round.
    for (const c of view.rounds[0]!.contributions) hub.hold(s.keys[rec.memberId]!, c.paymentHash!);
    await s.svc.sweep();
    view = await s.svc.circleView(s.circleId);
    expect(view.rounds[0]!.status).toBe("ready");

    const att = (await s.svc.attestation(s.circleId))!;
    expect(att.paymentHashes).toHaveLength(2);
    expect(verifyAttestation(att)).toBe(true);
    expect(await verifyAttestationSignature(att)).toBe(true);
    expect(await verifyAttestationSignature({ ...att, paymentHashes: [hex32()] })).toBe(false);
  });
});

describe("jaminan bergulir", () => {
  it("the winner must lock a guarantee before taking the pot, and it covers them if they skip", async () => {
    const s = await setup({ size: 3, guarantee: true });
    await s.svc.startCircle(s.treasurer);
    await s.svc.openRound(s.treasurer);
    const { rec: r1 } = await s.collect();
    await s.revealAll();
    // Round 2's recipient is drawn already; the round 1 winner owes a guarantee.
    let view = await s.svc.circleView(s.circleId);
    expect(view.rounds.find((r) => r.number === 2)?.status).toBe("scheduled");
    expect(view.guarantees).toHaveLength(1);
    await expect(s.svc.release(r1)).rejects.toThrow(/jaminan/);

    await s.lockGuarantee(r1.memberId, 2);
    await s.settle(r1);

    // Round 2: the round 1 winner skips. The guarantee covers them.
    await s.svc.openRound(s.treasurer);
    const r2 = await s.recipient();
    const payers = s.actors.filter((a) => a.memberId !== r2.memberId && a.memberId !== r1.memberId).map((a) => a.memberId);
    await s.collect(payers);
    tick(56 * 60 * 1000);
    await s.svc.sweep();
    await s.svc.sweep(); // a second pass must not cancel it while keys arrive
    await s.revealAll();
    view = await s.svc.circleView(s.circleId);
    const round2 = view.rounds.find((r) => r.number === 2)!;
    expect(round2.status).toBe("ready");
    expect(round2.contributions.find((c) => c.memberId === r1.memberId)!.status).toBe("covered");

    await expect(s.svc.release(r2)).rejects.toThrow(/jaminan/);
    await s.lockGuarantee(r2.memberId, 3);
    const released = await s.svc.release(r2);
    expect(released.map((x) => x.kind).sort()).toEqual(["guarantee", "share"]);
    await s.settle(r2);
    view = await s.svc.circleView(s.circleId);
    expect(view.rounds.find((r) => r.number === 2)!.status).toBe("settled");
    expect(view.guarantees.find((g) => g.memberId === r1.memberId)!.status).toBe("settled");

    const ledger = await s.svc.ledger(s.circleId);
    expect(ledger.verified.ok).toBe(true);
    const settled = ledger.events.filter((e) => e.type === "round_settled").at(-1)!;
    expect(settled.payload.coveredBy).toEqual([r1.memberId]);

    const rapor = await s.svc.rapor(s.keys[r1.memberId]!);
    expect(rapor.covered).toBe(1);
    expect(rapor.potsReceived).toBe(1);
  });

  it("a kept guarantee is refunded once the next one is locked; a dropped one is forfeited", async () => {
    const s = await setup({ size: 4, guarantee: true });
    await s.svc.startCircle(s.treasurer);
    // Round 1
    await s.svc.openRound(s.treasurer);
    const { rec: r1 } = await s.collect();
    await s.revealAll();
    await s.lockGuarantee(r1.memberId, 2);
    await s.settle(r1);
    // Round 2: everyone pays, so the round 1 winner's guarantee is not used.
    await s.svc.openRound(s.treasurer);
    const { rec: r2 } = await s.collect();
    await s.revealAll();
    await s.lockGuarantee(r2.memberId, 3); // gate for round 2's pot
    await s.lockGuarantee(r1.memberId, 3); // the round 1 winner keeps rolling
    await s.settle(r2);
    let view = await s.svc.circleView(s.circleId);
    const g12 = view.guarantees.find((g) => g.memberId === r1.memberId && g.round === 2)!;
    expect(g12.status).toBe("releasing");
    for (const a of await s.svc.guaranteeActions(r2)) {
      expect(a.action).toBe("cancel");
      await s.svc.guaranteeReceiverStatus(r2, a.guaranteeId, "Cancelled");
    }
    view = await s.svc.circleView(s.circleId);
    expect(view.guarantees.find((g) => g.id === g12.id)!.status).toBe("released");

    // Round 3: the round 2 winner stops keeping a guarantee for round 4.
    await s.svc.openRound(s.treasurer);
    const { rec: r3 } = await s.collect();
    await s.revealAll();
    await s.lockGuarantee(r3.memberId, 4);
    await s.lockGuarantee(r1.memberId, 4);
    await s.settle(r3);
    // Round 4 opens and fills; round 2's winner never locked their round 4 guarantee.
    await s.svc.openRound(s.treasurer);
    await s.collect();
    await s.svc.sweep();
    view = await s.svc.circleView(s.circleId);
    const g23 = view.guarantees.find((g) => g.memberId === r2.memberId && g.round === 3)!;
    expect(g23.status).toBe("forfeiting");
    const acts = await s.svc.guaranteeActions(r3);
    const claim = acts.find((a) => a.guaranteeId === g23.id)!;
    expect(claim.action).toBe("settle");
    expect(await preimageMatches(claim.preimage!, claim.paymentHash)).toBe(true);
    await s.svc.guaranteeReceiverStatus(r3, g23.id, "Paid");
    expect((await s.svc.rapor(s.keys[r2.memberId]!)).forfeited).toBe(1);
  });
});

describe("arisan lelang", () => {
  it("sealed bids: highest discount wins and every payer pays less", async () => {
    const s = await setup({ size: 3, orderMode: "lelang" });
    await s.svc.startCircle(s.treasurer);
    let view = await s.svc.circleView(s.circleId);
    expect(view.bidding).toMatchObject({ round: 1, phase: "commit" });
    expect(view.rounds).toHaveLength(0);

    const [a, b, c] = s.actors;
    const bidsBy = [
      { who: a!, discount: 2_000_000n },
      { who: b!, discount: 5_000_000n },
    ];
    const salts = new Map<string, string>();
    for (const x of bidsBy) {
      const salt = hex32();
      salts.set(x.who.memberId, salt);
      await s.svc.commitBid(x.who, await bidCommitmentOf(s.circleId, 1, x.who.memberId, x.discount, salt));
    }
    // Amounts stay hidden while sealed.
    view = await s.svc.circleView(s.circleId);
    expect(view.bidding!.bids.every((x) => !("discountBase" in x))).toBe(true);

    await expect(s.svc.revealBid(a!, 2_000_000n, salts.get(a!.memberId)!)).rejects.toThrow(/not being revealed/);
    await s.svc.closeBids(s.treasurer);
    // Lying about the amount is caught by the commitment.
    await expect(s.svc.revealBid(a!, 9_000_000n, salts.get(a!.memberId)!)).rejects.toThrow(/commitment/);
    await s.svc.revealBid(b!, 5_000_000n, salts.get(b!.memberId)!);
    await s.svc.finishBids(s.treasurer);

    view = await s.svc.circleView(s.circleId);
    expect(view.rounds[0]!.recipientId).toBe(b!.memberId);
    expect(view.rounds[0]!.discountBase).toBe("5000000");
    await s.svc.openRound(s.treasurer);
    view = await s.svc.circleView(s.circleId);
    const share = BigInt(view.shareBase);
    for (const k of view.rounds[0]!.contributions) expect(BigInt(k.amountBase)).toBe(share - 2_500_000n);
    expect(c).toBeDefined();
  });

  it("with no bids the draw decides, and the last member gets the last round without bidding", async () => {
    const s = await setup({ size: 2, orderMode: "lelang" });
    await s.svc.startCircle(s.treasurer);
    await s.svc.closeBids(s.treasurer);
    let view = await s.svc.circleView(s.circleId);
    expect(view.rounds).toHaveLength(1);
    await s.svc.openRound(s.treasurer);
    const { rec } = await s.collect();
    await s.revealAll();
    await s.settle(rec);
    view = await s.svc.circleView(s.circleId);
    expect(view.rounds).toHaveLength(2);
    expect(view.rounds[1]!.recipientId).not.toBe(rec.memberId);
    expect(view.bidding).toBeNull();
  });
});

describe("platform fee", () => {
  it("fee holds settle with the round and are refunded when it fails", async () => {
    const feeNode = new FakeFeeNode();
    const s = await setup({ size: 3, feeNode });
    await s.svc.startCircle(s.treasurer);
    await s.svc.openRound(s.treasurer);
    let view = await s.svc.circleView(s.circleId);
    expect(view.rounds[0]!.fees).toHaveLength(2);
    // Payers pay the fee holds.
    for (const f of view.rounds[0]!.fees) feeNode.invoices.set(f.paymentHash, "Received");
    const { rec } = await s.collect();
    await s.revealAll();
    await s.settle(rec);
    view = await s.svc.circleView(s.circleId);
    expect(view.rounds[0]!.fees.every((f) => f.status === "settled")).toBe(true);
    expect([...feeNode.invoices.values()].every((x) => x === "Paid")).toBe(true);

    // Round 2 fails: fees go back.
    await s.svc.openRound(s.treasurer);
    view = await s.svc.circleView(s.circleId);
    const r2 = view.rounds.find((r) => r.id === view.currentRoundId)!;
    feeNode.invoices.set(r2.fees[0]!.paymentHash, "Received");
    await s.svc.cancelRound(s.treasurer, "treasurer");
    view = await s.svc.circleView(s.circleId);
    const fees2 = view.rounds.find((r) => r.id === r2.id)!.fees.map((f) => f.status).sort();
    expect(fees2).toEqual(["lapsed", "refunded"]);
    const ledger = await s.svc.ledger(s.circleId);
    expect(ledger.events.filter((e) => e.type === "fee_settled")).toHaveLength(2);
  });
});

describe("evidence and rapor", () => {
  it("exports a self-checking evidence file and a member's track record", async () => {
    const hub = new FakeHub();
    const s = await setup({ size: 3, hub, orderMode: "kocok" });
    await s.svc.startCircle(s.treasurer);
    for (let i = 0; i < 3; i++) {
      await s.svc.openRound(s.treasurer);
      const { rec } = await s.collect();
      await s.revealAll();
      await s.settle(rec);
    }
    const ev = await s.svc.evidence(s.circleId);
    expect(ev.circle.status).toBe("completed");
    expect(ev.ledger.verified.ok).toBe(true);
    expect(verifyChain(s.circleId, ev.ledger.events).ok).toBe(true);
    expect(ev.attestations).toHaveLength(3);
    const r = await s.svc.rapor(s.keys[s.treasurer.memberId]!);
    expect(r.score).toBe(100);
    expect(r.onTime).toBe(2);
    expect(r.potsReceived).toBe(1);
    expect(r.history[0]!.ledgerOk).toBe(true);
  });
});


describe("just-in-time inbound", () => {
  it("opens one hub channel when the recipient cannot receive the pot, then logs it ready", async () => {
    const liquidity = new FakeLiquidity();
    const s = await setup({ size: 3, keyMode: "coordinator", liquidity });
    await s.svc.startCircle(s.treasurer);
    const rec = (await s.svc.currentRound(s.circleId))!.recipientId;
    const pk = (await s.svc.circleView(s.circleId)).members.find((m) => m.id === rec)!.nodePubkey;
    const mine = () => liquidity.opened.filter((o) => o.pubkey === pk);
    await s.svc.openRound(s.treasurer);
    expect(mine()).toHaveLength(1);
    const share = BigInt((await s.svc.circleView(s.circleId)).shareBase);
    expect(mine()[0]!.amountBase).toBe(share * 2n + (share * 2n) / 10n);
    // Sweeping again while it opens does not open a second channel.
    await s.svc.sweep();
    expect(mine()).toHaveLength(1);
    liquidity.confirm(pk);
    await s.svc.sweep();
    const types = (await s.svc.ledger(s.circleId)).events.map((e) => e.type);
    expect(types).toContain("inbound_opening");
    expect(types).toContain("inbound_ready");
  });

  it("does nothing when the recipient already has room", async () => {
    const liquidity = new FakeLiquidity();
    const s = await setup({ size: 3, keyMode: "coordinator", liquidity });
    await s.svc.startCircle(s.treasurer);
    const rec = (await s.svc.currentRound(s.circleId))!.recipientId;
    const pk = (await s.svc.circleView(s.circleId)).members.find((m) => m.id === rec)!.nodePubkey;
    liquidity.ready.set(pk, 10n ** 12n);
    await s.svc.openRound(s.treasurer);
    expect(liquidity.opened).toHaveLength(0);
  });
});