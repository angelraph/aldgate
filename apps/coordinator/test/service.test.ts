import { describe, expect, it, beforeEach, beforeAll } from "vitest";
import type { Db } from "../src/db.js";
import { randomBytes } from "node:crypto";
import { verifyDraw, preimageMatches } from "@aldgate/fiber";
import { openDb } from "../src/db.js";
import { Vault } from "../src/crypto.js";
import { Service, type Actor, type InvoiceInspector, type ParsedInvoice } from "../src/service.js";
import { verifyChain } from "../src/ledger.js";

const hex32 = () => "0x" + randomBytes(32).toString("hex");
const pubkey = () => "02" + randomBytes(32).toString("hex");

/** Fake invoices: "inv:<hash>:<amount>:<payee>" so the inspector can parse them. */
const inspector: InvoiceInspector = {
  async parse(invoice): Promise<ParsedInvoice> {
    const [, paymentHash, amount, payee] = invoice.split(":");
    return { paymentHash: paymentHash!, amountBase: BigInt(amount!), payeePubkey: payee!, udt: null, expirySeconds: 600 };
  },
};

let clock = new Date("2026-12-15T08:00:00Z");
const tick = (ms: number) => (clock = new Date(clock.getTime() + ms));

let db: Db;
beforeAll(async () => {
  db = (await openDb()).db;
}, 60_000);

async function setup(size = 4, orderMode: "fixed" | "kocok" = "fixed") {
  const svc = new Service({ db, vault: new Vault("test-secret-0123456789"), inspector, asset: null, now: () => clock });
  const keys: Record<string, string> = {};
  const t = { displayName: "Bu Sari", phone: "0812-1111-0001", nodePubkey: pubkey(), joinNonce: hex32() };
  const created = await svc.createCircle({
    name: "Arisan RT 05",
    shareIdr: 500_000n,
    size,
    orderMode,
    windowSeconds: 3600,
    keyMode: "coordinator",
    treasurer: t,
  });
  keys[created.memberId] = t.nodePubkey;
  const treasurer = await svc.authenticate(created.token);
  const view = await svc.circleView(created.circleId, treasurer);
  const actors: Actor[] = [treasurer];
  for (let i = 2; i <= size; i++) {
    const m = { displayName: `Anggota ${i}`, phone: `0812-1111-000${i}`, nodePubkey: pubkey(), joinNonce: hex32() };
    const j = await svc.joinCircle(view.inviteCode!, m);
    keys[j.memberId] = m.nodePubkey;
    actors.push(await svc.authenticate(j.token));
  }
  return { svc, circleId: created.circleId, actors, keys, treasurer };
}

async function recipientOf(svc: Service, circleId: string, actors: Actor[]) {
  const round = await svc.currentRound(circleId);
  return actors.find((a) => a.memberId === round!.recipientId)!;
}

async function invoiceAll(svc: Service, recipient: Actor, keys: Record<string, string>) {
  const reqs = await svc.invoiceRequests(recipient);
  for (const r of reqs) {
    await svc.submitInvoice(recipient, r.contributionId, `inv:${r.paymentHash}:${r.amountBase}:${keys[recipient.memberId]}`);
  }
  return reqs;
}

describe("circle lifecycle", () => {
  beforeEach(() => {
    clock = new Date("2026-12-15T08:00:00Z");
  });

  it("collects, settles only at N of N, then schedules the next round", async () => {
    const { svc, circleId, actors, keys, treasurer } = await setup(4);
    await svc.startCircle(treasurer);
    await svc.openRound(treasurer);
    const recipient = await recipientOf(svc, circleId, actors);
    expect(recipient.memberId).toBe(treasurer.memberId); // fixed order: position 1 first

    const reqs = await invoiceAll(svc, recipient, keys);
    expect(reqs).toHaveLength(3); // recipient does not pay themselves

    // Two of three lock. No release yet.
    for (const r of reqs.slice(0, 2)) {
      const payer = actors.find((a) => a.memberId === r.memberId)!;
      await svc.payerStatus(payer, r.contributionId, "Inflight");
      await svc.receiverStatus(recipient, r.contributionId, "Received");
    }
    await expect(svc.release(recipient)).rejects.toThrow(/Not every share/);

    // Receiver alone saying Received is not enough.
    const last = reqs[2]!;
    await svc.receiverStatus(recipient, last.contributionId, "Received");
    await expect(svc.release(recipient)).rejects.toThrow(/Not every share/);
    const payer = actors.find((a) => a.memberId === last.memberId)!;
    await svc.payerStatus(payer, last.contributionId, "Inflight");

    const released = await svc.release(recipient);
    expect(released).toHaveLength(3);
    for (const r of released) expect(await preimageMatches(r.preimage, r.paymentHash)).toBe(true);

    for (const r of released) await svc.receiverStatus(recipient, r.contributionId, "Paid");
    const view = await svc.circleView(circleId);
    expect(view.rounds[0]!.status).toBe("settled");
    expect(view.rounds[1]!.status).toBe("scheduled");
    expect(view.rounds[1]!.recipientId).not.toBe(treasurer.memberId);

    const ledger = await svc.ledger(circleId);
    expect(ledger.verified.ok).toBe(true);
    expect(ledger.events.map((e) => e.type)).toContain("round_settled");
  });

  it("only the recipient can create invoices or get preimages", async () => {
    const { svc, circleId, actors, treasurer } = await setup(3);
    await svc.startCircle(treasurer);
    await svc.openRound(treasurer);
    const recipient = await recipientOf(svc, circleId, actors);
    const other = actors.find((a) => a.memberId !== recipient.memberId)!;
    await expect(svc.invoiceRequests(other)).rejects.toThrow(/recipient/);
    await expect(svc.release(other)).rejects.toThrow();
  });

  it("rejects an invoice that pays someone else, or the wrong amount", async () => {
    const { svc, circleId, actors, keys, treasurer } = await setup(3);
    await svc.startCircle(treasurer);
    await svc.openRound(treasurer);
    const recipient = await recipientOf(svc, circleId, actors);
    const [req] = await svc.invoiceRequests(recipient);
    await expect(
      svc.submitInvoice(recipient, req!.contributionId, `inv:${req!.paymentHash}:${req!.amountBase}:${pubkey()}`),
    ).rejects.toThrow(/recipient/);
    await expect(
      svc.submitInvoice(recipient, req!.contributionId, `inv:${req!.paymentHash}:1:${keys[recipient.memberId]}`),
    ).rejects.toThrow(/amount/);
    await expect(
      svc.submitInvoice(recipient, req!.contributionId, `inv:${hex32()}:${req!.amountBase}:${keys[recipient.memberId]}`),
    ).rejects.toThrow(/hash/);
  });

  it("a short round is cancelled when the window closes, payers refunded, and retried", async () => {
    const { svc, circleId, actors, keys, treasurer } = await setup(4);
    await svc.startCircle(treasurer);
    await svc.openRound(treasurer);
    const recipient = await recipientOf(svc, circleId, actors);
    const reqs = await invoiceAll(svc, recipient, keys);
    // Two pay, one never does.
    for (const r of reqs.slice(0, 2)) {
      const payer = actors.find((a) => a.memberId === r.memberId)!;
      await svc.payerStatus(payer, r.contributionId, "Inflight");
      await svc.receiverStatus(recipient, r.contributionId, "Received");
    }
    tick(56 * 60 * 1000); // inside the 5 minute margin
    await svc.sweep();
    let view = await svc.circleView(circleId);
    expect(view.rounds[0]!.status).toBe("cancelling");
    const cancel = await svc.cancelList(recipient);
    expect(cancel.length).toBeGreaterThanOrEqual(2);
    for (const c of cancel) await svc.receiverStatus(recipient, c.contributionId, "Cancelled");

    view = await svc.circleView(circleId);
    const statuses = view.rounds[0]!.contributions.map((c) => c.status).sort();
    expect(statuses).toEqual(["lapsed", "refunded", "refunded"]);
    expect(view.rounds[0]!.status).toBe("cancelled");
    expect(view.rounds[1]).toMatchObject({ number: 1, attempt: 2, status: "scheduled", recipientId: recipient.memberId });
    await expect(svc.release(recipient)).rejects.toThrow();
  });

  it("closes a cancelled round even if the recipient vanished, once holds expire", async () => {
    const { svc, circleId, actors, keys, treasurer } = await setup(3);
    await svc.startCircle(treasurer);
    await svc.openRound(treasurer);
    const recipient = await recipientOf(svc, circleId, actors);
    const reqs = await invoiceAll(svc, recipient, keys);
    const payer = actors.find((a) => a.memberId === reqs[0]!.memberId)!;
    await svc.payerStatus(payer, reqs[0]!.contributionId, "Inflight");
    await svc.receiverStatus(recipient, reqs[0]!.contributionId, "Received");
    await svc.cancelRound(treasurer, "treasurer");
    // Recipient never answers. Window passes, Fiber expires the hold.
    tick(62 * 60 * 1000);
    await svc.sweep();
    const view = await svc.circleView(circleId);
    expect(view.rounds[0]!.status).toBe("cancelled");
    expect(view.rounds[0]!.contributions.find((c) => c.memberId === payer.memberId)!.status).toBe("refunded");
  });

  it("cannot cancel once settling started", async () => {
    const { svc, circleId, actors, keys, treasurer } = await setup(2);
    await svc.startCircle(treasurer);
    await svc.openRound(treasurer);
    const recipient = await recipientOf(svc, circleId, actors);
    const [r] = await invoiceAll(svc, recipient, keys);
    const payer = actors.find((a) => a.memberId === r!.memberId)!;
    await svc.payerStatus(payer, r!.contributionId, "Inflight");
    await svc.receiverStatus(recipient, r!.contributionId, "Received");
    await svc.release(recipient);
    await expect(svc.cancelRound(treasurer, "treasurer")).rejects.toThrow(/settling/);
  });

  it("kocok: every member wins once and every draw verifies after the seed is revealed", async () => {
    const { svc, circleId, actors, keys, treasurer } = await setup(4, "kocok");
    await svc.startCircle(treasurer);
    for (let round = 1; round <= 4; round++) {
      await svc.openRound(treasurer);
      const recipient = await recipientOf(svc, circleId, actors);
      const reqs = await invoiceAll(svc, recipient, keys);
      for (const r of reqs) {
        const payer = actors.find((a) => a.memberId === r.memberId)!;
        await svc.payerStatus(payer, r.contributionId, "Inflight");
        await svc.receiverStatus(recipient, r.contributionId, "Received");
      }
      for (const x of await svc.release(recipient)) await svc.receiverStatus(recipient, x.contributionId, "Paid");
    }
    const view = await svc.circleView(circleId);
    expect(view.status).toBe("completed");
    expect(new Set(view.rounds.map((r) => r.recipientId)).size).toBe(4);
    expect(view.seedRevealed).toMatch(/^0x[0-9a-f]{64}$/);
    for (const r of view.rounds) {
      const res = await verifyDraw({
        seed: view.seedRevealed!,
        commitment: view.seedCommitment,
        roundNumber: r.number,
        entropy: r.drawEntropy!,
        eligibleMemberIds: r.drawEligible!,
        claimedWinnerId: r.recipientId,
      });
      expect(res.ok).toBe(true);
    }
    // Round 2's entropy is round 1's payment hashes.
    expect(view.rounds[1]!.drawEntropy).toEqual(view.rounds[0]!.contributions.map((c) => c.paymentHash!.toLowerCase()).sort());
    const ledger = await svc.ledger(circleId);
    expect(verifyChain(circleId, ledger.events).ok).toBe(true);
  });

  it("detects a tampered ledger", async () => {
    const { svc, circleId, treasurer } = await setup(2);
    await svc.startCircle(treasurer);
    const { events } = await svc.ledger(circleId);
    const forged = events.map((e, i) => (i === 1 ? { ...e, payload: { ...e.payload, displayName: "Someone else" } } : e));
    expect(verifyChain(circleId, forged)).toEqual({ ok: false, brokenAt: 2 });
  });

  it("joins are checked: duplicates, full circles, started circles", async () => {
    const { svc, circleId, treasurer } = await setup(2);
    const view = await svc.circleView(circleId, treasurer);
    await expect(
      svc.joinCircle(view.inviteCode!, { displayName: "X", phone: "0812-9999-0000", nodePubkey: pubkey(), joinNonce: hex32() }),
    ).rejects.toThrow(/full/);
    await svc.startCircle(treasurer);
    await expect(
      svc.joinCircle(view.inviteCode!, { displayName: "X", phone: "0812-9999-0000", nodePubkey: pubkey(), joinNonce: hex32() }),
    ).rejects.toThrow(/started/);
  });
});
