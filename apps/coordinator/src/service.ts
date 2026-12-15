// Circle and round logic for the coordinator.
//
// The coordinator never touches money. Its jobs are:
//   - keep the member list and the round schedule,
//   - mint one preimage per member per round, keep it sealed, and hand the
//     preimages to the recipient's node only once every share is locked,
//   - check that every invoice really pays the round's recipient,
//   - keep a hash-chained public ledger of everything that happened.
//
// A share counts as locked only when both sides agree: the payer's node says
// its payment is Inflight and the recipient's node says the invoice is Received.
// One side lying alone cannot trigger an early release.

import { and, asc, eq, inArray } from "drizzle-orm";
import {
  commitSeed,
  draw,
  newPreimage,
  newSeed,
  idrToBase,
  assertWindowFits,
  type FiberScript,
} from "@aldgate/fiber";
import type { Db } from "./db.js";
import { circles, contributions, members, rounds, spends } from "./schema.js";
import { Vault, newId, newInviteCode, newToken, normalisePhone } from "./crypto.js";
import { appendEvent, listEvents, verifyChain } from "./ledger.js";

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}
const bad = (code: string, msg: string) => new AppError(400, code, msg);
const forbidden = (msg = "Not allowed") => new AppError(403, "forbidden", msg);
const notFound = (what: string) => new AppError(404, "not_found", `${what} not found`);
const conflict = (code: string, msg: string) => new AppError(409, code, msg);

/** What the hub's parse_invoice tells us about an invoice string. */
export interface ParsedInvoice {
  paymentHash: string;
  amountBase: bigint;
  payeePubkey: string | null;
  udt: FiberScript | null;
  expirySeconds: number | null;
}
export interface InvoiceInspector {
  parse(invoice: string): Promise<ParsedInvoice>;
}

export type Notify = (circleId: string, kind: string, data?: Record<string, unknown>) => void;

export interface ServiceOptions {
  db: Db;
  vault: Vault;
  inspector?: InvoiceInspector;
  /** Asset every share is paid in. null means plain CKB (used by the local spike). */
  asset: FiberScript | null;
  now?: () => Date;
  notify?: Notify;
  /** Cancel a short round this long before the window closes. */
  cancelMarginMs?: number;
}

export interface Actor {
  memberId: string;
  circleId: string;
  isTreasurer: boolean;
}

type CircleRow = typeof circles.$inferSelect;
type MemberRow = typeof members.$inferSelect;
type RoundRow = typeof rounds.$inferSelect;
type ContributionRow = typeof contributions.$inferSelect;

const PUBKEY = /^0[23][0-9a-f]{64}$/i;
const HEX32 = /^0x[0-9a-f]{64}$/i;

export class Service {
  private db: Db;
  private vault: Vault;
  private now: () => Date;
  private notify: Notify;
  private marginMs: number;

  constructor(private opts: ServiceOptions) {
    this.db = opts.db;
    this.vault = opts.vault;
    this.now = opts.now ?? (() => new Date());
    this.notify = opts.notify ?? (() => {});
    this.marginMs = opts.cancelMarginMs ?? 5 * 60 * 1000;
  }

  // ---------------------------------------------------------------- auth

  async authenticate(token: string | undefined): Promise<Actor> {
    if (!token) throw new AppError(401, "unauthenticated", "Missing member token");
    const [memberId, secret] = token.split(".");
    if (!memberId || !secret) throw new AppError(401, "unauthenticated", "Bad token");
    const [m] = await this.db.select().from(members).where(eq(members.id, memberId));
    if (!m || !this.vault.hashMatches("token", secret, m.tokenHash)) {
      throw new AppError(401, "unauthenticated", "Bad token");
    }
    return { memberId: m.id, circleId: m.circleId, isTreasurer: m.isTreasurer };
  }

  private issueToken(memberId: string) {
    const secret = newToken();
    return { token: `${memberId}.${secret}`, tokenHash: this.vault.hash("token", secret) };
  }

  // ---------------------------------------------------------------- circles

  async createCircle(input: {
    name: string;
    shareIdr: bigint;
    size: number;
    orderMode: "fixed" | "kocok";
    windowSeconds: number;
    treasurer: { displayName: string; phone: string; nodePubkey: string; joinNonce: string; stallName?: string };
  }) {
    if (!input.name.trim()) throw bad("name", "Circle needs a name");
    if (input.size < 2 || input.size > 50) throw bad("size", "A circle has 2 to 50 members");
    if (input.shareIdr < 1000n) throw bad("share", "Share is too small");
    try {
      assertWindowFits(input.windowSeconds);
    } catch (e) {
      throw bad("window", (e as Error).message);
    }
    if (input.windowSeconds < 120) throw bad("window", "Collection window must be at least 2 minutes");
    this.checkMemberInput(input.treasurer);

    const { seed, commitment } = await newSeed();
    const circleId = newId("c");
    const memberId = newId("m");
    const phone = normalisePhone(input.treasurer.phone);
    const { token, tokenHash } = this.issueToken(memberId);
    const shareBase = idrToBase(input.shareIdr);

    await this.db.transaction(async (tx) => {
      await tx.insert(circles).values({
        id: circleId,
        name: input.name.trim(),
        shareBase,
        shareIdr: input.shareIdr,
        size: input.size,
        orderMode: input.orderMode,
        windowSeconds: input.windowSeconds,
        status: "forming",
        inviteCode: newInviteCode(),
        seedCommitment: commitment,
        seedEnc: this.vault.seal(seed),
      });
      await tx.insert(members).values({
        id: memberId,
        circleId,
        displayName: input.treasurer.displayName.trim(),
        phoneMasked: phone.masked,
        phoneHash: this.vault.hash("phone", phone.e164),
        nodePubkey: input.treasurer.nodePubkey.toLowerCase(),
        joinNonce: input.treasurer.joinNonce.toLowerCase(),
        tokenHash,
        isTreasurer: true,
        position: 1,
        stallName: input.treasurer.stallName ?? null,
      });
      await appendEvent(tx, circleId, "circle_created", {
        name: input.name.trim(),
        shareBase,
        shareIdr: input.shareIdr,
        size: input.size,
        orderMode: input.orderMode,
        windowSeconds: input.windowSeconds,
        seedCommitment: commitment,
      }, this.now());
      await appendEvent(tx, circleId, "member_joined", {
        memberId,
        displayName: input.treasurer.displayName.trim(),
        phone: phone.masked,
        nodePubkey: input.treasurer.nodePubkey.toLowerCase(),
        joinNonce: input.treasurer.joinNonce.toLowerCase(),
        treasurer: true,
      }, this.now());
    });
    this.notify(circleId, "changed");
    return { circleId, memberId, token };
  }

  private checkMemberInput(m: { displayName: string; nodePubkey: string; joinNonce: string }) {
    if (!m.displayName.trim() || m.displayName.length > 40) throw bad("display_name", "Name must be 1 to 40 characters");
    if (!PUBKEY.test(m.nodePubkey)) throw bad("node_pubkey", "Node public key looks wrong");
    if (!HEX32.test(m.joinNonce)) throw bad("join_nonce", "Join nonce must be 32 bytes of hex");
  }

  async joinCircle(inviteCode: string, input: {
    displayName: string;
    phone: string;
    nodePubkey: string;
    joinNonce: string;
    stallName?: string;
  }) {
    this.checkMemberInput(input);
    const [circle] = await this.db.select().from(circles).where(eq(circles.inviteCode, inviteCode.toUpperCase()));
    if (!circle) throw notFound("Invite");
    if (circle.status !== "forming") throw conflict("closed", "This circle has already started");
    const existing = await this.db.select().from(members).where(eq(members.circleId, circle.id));
    if (existing.length >= circle.size) throw conflict("full", "This circle is full");
    const phone = normalisePhone(input.phone);
    const phoneHash = this.vault.hash("phone", phone.e164);
    if (existing.some((m) => m.phoneHash === phoneHash)) throw conflict("duplicate", "This number already joined");
    if (existing.some((m) => m.nodePubkey === input.nodePubkey.toLowerCase())) {
      throw conflict("duplicate_node", "This node already joined");
    }

    const memberId = newId("m");
    const { token, tokenHash } = this.issueToken(memberId);
    await this.db.transaction(async (tx) => {
      await tx.insert(members).values({
        id: memberId,
        circleId: circle.id,
        displayName: input.displayName.trim(),
        phoneMasked: phone.masked,
        phoneHash,
        nodePubkey: input.nodePubkey.toLowerCase(),
        joinNonce: input.joinNonce.toLowerCase(),
        tokenHash,
        position: existing.length + 1,
        stallName: input.stallName ?? null,
      });
      await appendEvent(tx, circle.id, "member_joined", {
        memberId,
        displayName: input.displayName.trim(),
        phone: phone.masked,
        nodePubkey: input.nodePubkey.toLowerCase(),
        joinNonce: input.joinNonce.toLowerCase(),
        treasurer: false,
      }, this.now());
    });
    this.notify(circle.id, "changed");
    return { circleId: circle.id, memberId, token };
  }

  /** Treasurer locks the member list and the first recipient is chosen. */
  async startCircle(actor: Actor) {
    if (!actor.isTreasurer) throw forbidden("Only the treasurer can start the circle");
    const circle = await this.circle(actor.circleId);
    if (circle.status !== "forming") throw conflict("started", "Circle already started");
    const list = await this.members(circle.id);
    if (list.length < 2) throw conflict("too_few", "Need at least 2 members");

    await this.db.transaction(async (tx) => {
      await tx.update(circles).set({ status: "active", size: list.length }).where(eq(circles.id, circle.id));
      await appendEvent(tx, circle.id, "circle_started", { size: list.length, members: list.map((m) => m.id) }, this.now());
    });
    await this.scheduleRound(circle.id, 1, list.map((m) => m.joinNonce));
    this.notify(circle.id, "changed");
  }

  /** Pick the recipient of round `number` and store the round as scheduled. */
  private async scheduleRound(circleId: string, number: number, entropy: string[]) {
    const circle = await this.circle(circleId);
    const list = await this.members(circleId);
    const eligible = list.filter((m) => m.payoutRound === null);
    if (eligible.length === 0) return null;

    let recipient: MemberRow;
    let drawInfo: { digest: string; entropy: string[]; eligible: string[] } | null = null;
    if (circle.orderMode === "fixed") {
      recipient = [...eligible].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]!;
    } else {
      const seed = this.vault.open(circle.seedEnc);
      const result = await draw({
        seed,
        roundNumber: number,
        entropy,
        eligibleMemberIds: eligible.map((m) => m.id),
      });
      recipient = eligible.find((m) => m.id === result.winnerId)!;
      drawInfo = { digest: result.digest, entropy: [...entropy].map((e) => e.toLowerCase()).sort(), eligible: result.orderedEligible };
    }

    const roundId = newId("r");
    await this.db.transaction(async (tx) => {
      await tx.insert(rounds).values({
        id: roundId,
        circleId,
        number,
        attempt: 1,
        recipientId: recipient.id,
        status: "scheduled",
        drawDigest: drawInfo?.digest ?? null,
        drawEntropy: drawInfo?.entropy ?? null,
        drawEligible: drawInfo?.eligible ?? null,
      });
      await tx.update(members).set({ payoutRound: number }).where(eq(members.id, recipient.id));
      await tx.update(circles).set({ currentRound: number }).where(eq(circles.id, circleId));
      await appendEvent(tx, circleId, "recipient_chosen", {
        round: number,
        recipientId: recipient.id,
        recipient: recipient.displayName,
        mode: circle.orderMode,
        ...(drawInfo ? { drawDigest: drawInfo.digest, entropy: drawInfo.entropy, eligible: drawInfo.eligible } : {}),
      }, this.now());
    });
    return roundId;
  }

  /**
   * Open collection for the current scheduled round: mint one preimage per
   * paying member. The recipient's node then creates the hold invoices.
   */
  async openRound(actor: Actor) {
    if (!actor.isTreasurer) throw forbidden("Only the treasurer can open a round");
    const circle = await this.circle(actor.circleId);
    if (circle.status !== "active") throw conflict("not_active", "Circle is not active");
    const round = await this.currentRound(circle.id);
    if (!round || round.status !== "scheduled") throw conflict("no_round", "No round waiting to open");

    const list = await this.members(circle.id);
    const payers = list.filter((m) => m.id !== round.recipientId);
    const opensAt = this.now();
    const closesAt = new Date(opensAt.getTime() + circle.windowSeconds * 1000);
    const minted = await Promise.all(payers.map(async (m) => ({ m, ...(await newPreimage()) })));

    await this.db.transaction(async (tx) => {
      await tx.update(rounds).set({ status: "invoicing", opensAt, closesAt }).where(eq(rounds.id, round.id));
      for (const { m, preimage, paymentHash } of minted) {
        await tx.insert(contributions).values({
          id: newId("k"),
          roundId: round.id,
          memberId: m.id,
          paymentHash,
          preimageEnc: this.vault.seal(preimage),
          amountBase: circle.shareBase,
          status: "awaiting_invoice",
        });
      }
      await appendEvent(tx, circle.id, "round_opened", {
        round: round.number,
        attempt: round.attempt,
        recipientId: round.recipientId,
        closesAt: closesAt.toISOString(),
        shareBase: circle.shareBase,
        potBase: circle.shareBase * BigInt(payers.length),
        paymentHashes: minted.map((x) => ({ memberId: x.m.id, paymentHash: x.paymentHash })),
      }, opensAt);
    });
    this.notify(circle.id, "changed");
  }

  // ---------------------------------------------------------------- recipient side

  /** Invoices the recipient's node still has to create. */
  async invoiceRequests(actor: Actor) {
    const round = await this.currentRound(actor.circleId);
    if (!round || round.recipientId !== actor.memberId) throw forbidden("Only this round's recipient creates invoices");
    if (round.status !== "invoicing" && round.status !== "collecting") return [];
    const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, round.id));
    const circle = await this.circle(actor.circleId);
    const remaining = Math.max(60, Math.floor(((round.closesAt?.getTime() ?? 0) - this.now().getTime()) / 1000));
    return rows
      .filter((c) => c.status === "awaiting_invoice")
      .map((c) => ({
        contributionId: c.id,
        memberId: c.memberId,
        paymentHash: c.paymentHash,
        amountBase: c.amountBase.toString(),
        expirySeconds: remaining,
        description: `Arisan ${circle.name}, putaran ${round.number}`,
      }));
  }

  async submitInvoice(actor: Actor, contributionId: string, invoice: string) {
    const { round, contribution } = await this.contributionForRecipient(actor, contributionId);
    if (contribution.status !== "awaiting_invoice") {
      if (contribution.invoice === invoice) return; // retry
      throw conflict("has_invoice", "Invoice already submitted");
    }
    const recipient = await this.member(round.recipientId);
    if (this.opts.inspector) {
      const parsed = await this.opts.inspector.parse(invoice).catch((e: Error) => {
        throw bad("invoice", `Invoice could not be read: ${e.message}`);
      });
      if (parsed.paymentHash.toLowerCase() !== contribution.paymentHash.toLowerCase()) {
        throw bad("invoice_hash", "Invoice payment hash does not match");
      }
      if (parsed.amountBase !== contribution.amountBase) throw bad("invoice_amount", "Invoice amount does not match the share");
      if (parsed.payeePubkey && parsed.payeePubkey.toLowerCase() !== recipient.nodePubkey) {
        throw bad("invoice_payee", "Invoice does not pay this round's recipient");
      }
      const want = this.opts.asset;
      const same = want === null
        ? parsed.udt === null
        : parsed.udt !== null && parsed.udt.code_hash === want.code_hash && parsed.udt.args === want.args;
      if (!same) throw bad("invoice_asset", "Invoice is in the wrong asset");
    }
    await this.db.transaction(async (tx) => {
      await tx.update(contributions)
        .set({ invoice, status: "invoiced", updatedAt: this.now() })
        .where(eq(contributions.id, contribution.id));
      const rows = await tx.select().from(contributions).where(eq(contributions.roundId, round.id));
      if (round.status === "invoicing" && rows.every((c) => c.id === contribution.id || c.status !== "awaiting_invoice")) {
        await tx.update(rounds).set({ status: "collecting" }).where(eq(rounds.id, round.id));
        await appendEvent(tx, round.circleId, "collecting", { round: round.number }, this.now());
      }
    });
    this.notify(round.circleId, "changed");
  }

  /** The recipient's node reports what it sees for an invoice. */
  async receiverStatus(actor: Actor, contributionId: string, status: "Open" | "Received" | "Paid" | "Cancelled" | "Expired") {
    const { round, contribution } = await this.contributionForRecipient(actor, contributionId);
    await this.db.update(contributions)
      .set({ receiverStatus: status, updatedAt: this.now() })
      .where(eq(contributions.id, contribution.id));
    await this.reconcile(round.id);
  }

  /**
   * Preimages for every share, only when the round is complete. The recipient's
   * node settles each hold with them.
   */
  async release(actor: Actor) {
    const round = await this.currentRound(actor.circleId);
    if (!round || round.recipientId !== actor.memberId) throw forbidden("Only this round's recipient can settle");
    if (round.status !== "ready" && round.status !== "settling") {
      throw conflict("not_ready", "Not every share is locked yet");
    }
    const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, round.id));
    if (round.status === "ready") {
      await this.db.transaction(async (tx) => {
        await tx.update(rounds).set({ status: "settling" }).where(eq(rounds.id, round.id));
        await appendEvent(tx, round.circleId, "settling", {
          round: round.number,
          paymentHashes: rows.map((c) => c.paymentHash),
        }, this.now());
      });
      this.notify(round.circleId, "changed");
    }
    return rows.map((c) => ({
      contributionId: c.id,
      paymentHash: c.paymentHash,
      preimage: this.vault.open(c.preimageEnc),
    }));
  }

  /** Holds the recipient should cancel (short round, or treasurer cancelled). */
  async cancelList(actor: Actor) {
    const round = await this.currentRound(actor.circleId);
    if (!round || round.recipientId !== actor.memberId) throw forbidden();
    if (round.status !== "cancelling") return [];
    const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, round.id));
    return rows
      .filter((c) => c.receiverStatus !== "Cancelled" && c.receiverStatus !== "Expired" && c.invoice)
      .map((c) => ({ contributionId: c.id, paymentHash: c.paymentHash }));
  }

  // ---------------------------------------------------------------- payer side

  async myContribution(actor: Actor) {
    const round = await this.currentRound(actor.circleId);
    if (!round) return null;
    const [c] = await this.db.select().from(contributions)
      .where(and(eq(contributions.roundId, round.id), eq(contributions.memberId, actor.memberId)));
    if (!c) return { round: round.number, isRecipient: round.recipientId === actor.memberId, contribution: null };
    return {
      round: round.number,
      isRecipient: false,
      contribution: {
        id: c.id,
        paymentHash: c.paymentHash,
        invoice: c.invoice,
        amountBase: c.amountBase.toString(),
        status: c.status,
        closesAt: round.closesAt?.toISOString() ?? null,
      },
    };
  }

  async payerStatus(actor: Actor, contributionId: string, status: "Created" | "Inflight" | "Success" | "Failed", error?: string) {
    const [c] = await this.db.select().from(contributions).where(eq(contributions.id, contributionId));
    if (!c || c.memberId !== actor.memberId) throw notFound("Contribution");
    await this.db.update(contributions)
      .set({ payerStatus: status, error: error?.slice(0, 300) ?? null, updatedAt: this.now() })
      .where(eq(contributions.id, c.id));
    await this.reconcile(c.roundId);
  }

  // ---------------------------------------------------------------- state machine

  /** Recompute every contribution and the round from the two reports. */
  async reconcile(roundId: string) {
    const [round] = await this.db.select().from(rounds).where(eq(rounds.id, roundId));
    if (!round) return;
    const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, roundId));
    const events: { type: string; payload: Record<string, unknown> }[] = [];
    const updates: { id: string; status: ContributionRow["status"] }[] = [];

    for (const c of rows) {
      const next = nextContributionStatus(c, round.status);
      if (next !== c.status) {
        updates.push({ id: c.id, status: next });
        const kind = ({ locked: "share_locked", settled: "share_settled", refunded: "share_refunded", lapsed: "share_lapsed", failed: "share_failed", paying: null } as Record<string, string | null>)[next];
        if (kind) events.push({ type: kind, payload: { round: round.number, memberId: c.memberId, paymentHash: c.paymentHash } });
      }
    }
    const after = rows.map((c) => ({ ...c, status: updates.find((u) => u.id === c.id)?.status ?? c.status }));

    let roundNext = round.status;
    if (round.status === "collecting" && after.length > 0 && after.every((c) => c.status === "locked")) roundNext = "ready";
    if (round.status === "settling" && after.every((c) => c.status === "settled")) roundNext = "settled";
    if (round.status === "cancelling" && after.every((c) => ["refunded", "lapsed", "failed"].includes(c.status))) {
      roundNext = "cancelled";
    }

    if (updates.length === 0 && roundNext === round.status) return;

    await this.db.transaction(async (tx) => {
      for (const u of updates) {
        await tx.update(contributions).set({ status: u.status, updatedAt: this.now() }).where(eq(contributions.id, u.id));
      }
      for (const e of events) await appendEvent(tx, round.circleId, e.type, e.payload, this.now());
      if (roundNext !== round.status) {
        await tx.update(rounds)
          .set({ status: roundNext, ...(roundNext === "settled" ? { settledAt: this.now() } : {}) })
          .where(eq(rounds.id, round.id));
        await appendEvent(tx, round.circleId, `round_${roundNext}`, {
          round: round.number,
          attempt: round.attempt,
          ...(roundNext === "settled" ? { potBase: after.reduce((s, c) => s + c.amountBase, 0n) } : {}),
        }, this.now());
      }
    });

    if (roundNext === "settled") await this.afterSettled(round, after.map((c) => c.paymentHash));
    if (roundNext === "cancelled") await this.afterCancelled(round);
    this.notify(round.circleId, "changed");
  }

  private async afterSettled(round: RoundRow, paymentHashes: string[]) {
    const next = await this.scheduleRound(round.circleId, round.number + 1, paymentHashes);
    if (next === null) {
      const circle = await this.circle(round.circleId);
      const seed = this.vault.open(circle.seedEnc);
      await this.db.transaction(async (tx) => {
        await tx.update(circles).set({ status: "completed", seedRevealed: seed }).where(eq(circles.id, circle.id));
        await appendEvent(tx, circle.id, "circle_completed", { seed, seedCommitment: circle.seedCommitment }, this.now());
      });
    }
  }

  /** A short round is retried with the same recipient, as a fresh attempt. */
  private async afterCancelled(round: RoundRow) {
    await this.db.transaction(async (tx) => {
      await tx.insert(rounds).values({
        id: newId("r"),
        circleId: round.circleId,
        number: round.number,
        attempt: round.attempt + 1,
        recipientId: round.recipientId,
        status: "scheduled",
        drawDigest: round.drawDigest,
        drawEntropy: round.drawEntropy,
        drawEligible: round.drawEligible,
      });
      await appendEvent(tx, round.circleId, "round_rescheduled", {
        round: round.number,
        attempt: round.attempt + 1,
        recipientId: round.recipientId,
      }, this.now());
    });
  }

  async cancelRound(actor: Actor | null, reason: "treasurer" | "window_closed") {
    if (actor && !actor.isTreasurer) throw forbidden("Only the treasurer can cancel a round");
    const circleId = actor!.circleId;
    return this.cancelRoundById((await this.currentRound(circleId))?.id, reason);
  }

  private async cancelRoundById(roundId: string | undefined, reason: "treasurer" | "window_closed") {
    const [round] = roundId ? await this.db.select().from(rounds).where(eq(rounds.id, roundId)) : [];
    if (!round) throw conflict("no_round", "No open round");
    if (!["invoicing", "collecting", "ready"].includes(round.status)) {
      throw conflict("cannot_cancel", `A ${round.status} round cannot be cancelled`);
    }
    await this.db.transaction(async (tx) => {
      await tx.update(rounds).set({ status: "cancelling" }).where(eq(rounds.id, round.id));
      await appendEvent(tx, round.circleId, "cancelling", { round: round.number, attempt: round.attempt, reason }, this.now());
    });
    this.notify(round.circleId, "changed");
    await this.reconcile(round.id);
  }

  /**
   * Called on a timer.
   * 1. Cancel any round that will not fill before its window closes.
   * 2. If a cancelled round's recipient went offline and never cancelled, the
   *    holds expire on their own once the invoice expiry passes (Fiber refunds
   *    the payer). Record that as expired so the round can close.
   */
  async sweep() {
    const now = this.now().getTime();
    const open = await this.db.select().from(rounds).where(inArray(rounds.status, ["invoicing", "collecting"]));
    for (const r of open) {
      if (r.closesAt && now >= r.closesAt.getTime() - this.marginMs) {
        await this.cancelRoundById(r.id, "window_closed").catch(() => {});
      }
    }
    const stuck = await this.db.select().from(rounds).where(eq(rounds.status, "cancelling"));
    for (const r of stuck) {
      if (!r.closesAt || now < r.closesAt.getTime() + 60_000) continue;
      const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, r.id));
      for (const c of rows) {
        if (c.receiverStatus !== "Cancelled" && c.receiverStatus !== "Expired") {
          await this.db.update(contributions).set({ receiverStatus: "Expired", updatedAt: this.now() }).where(eq(contributions.id, c.id));
        }
      }
      await this.reconcile(r.id);
    }
  }

  // ---------------------------------------------------------------- spending

  /** A member (the seller) asks another member to pay an ordinary invoice. */
  async requestSpend(actor: Actor, input: { fromMemberId: string; invoice: string; memo?: string }) {
    const payer = await this.member(input.fromMemberId);
    if (payer.circleId !== actor.circleId) throw notFound("Member");
    if (payer.id === actor.memberId) throw bad("self", "Cannot request from yourself");
    let amountBase = 0n;
    let paymentHash = "";
    if (this.opts.inspector) {
      const parsed = await this.opts.inspector.parse(input.invoice);
      const seller = await this.member(actor.memberId);
      if (parsed.payeePubkey && parsed.payeePubkey.toLowerCase() !== seller.nodePubkey) {
        throw bad("invoice_payee", "Invoice does not pay you");
      }
      amountBase = parsed.amountBase;
      paymentHash = parsed.paymentHash;
    }
    const id = newId("s");
    await this.db.transaction(async (tx) => {
      await tx.insert(spends).values({
        id,
        circleId: actor.circleId,
        fromMemberId: payer.id,
        toMemberId: actor.memberId,
        amountBase,
        paymentHash,
        invoice: input.invoice,
        memo: input.memo?.slice(0, 80) ?? null,
        status: "invoiced",
      });
      await appendEvent(tx, actor.circleId, "spend_requested", {
        spendId: id, from: payer.id, to: actor.memberId, amountBase, paymentHash, memo: input.memo ?? null,
      }, this.now());
    });
    this.notify(actor.circleId, "changed");
    return { spendId: id };
  }

  async spendResult(actor: Actor, spendId: string, status: "paid" | "failed") {
    const [s] = await this.db.select().from(spends).where(eq(spends.id, spendId));
    if (!s || s.fromMemberId !== actor.memberId) throw notFound("Spend");
    if (s.status !== "invoiced") return;
    await this.db.transaction(async (tx) => {
      await tx.update(spends).set({ status }).where(eq(spends.id, s.id));
      await appendEvent(tx, s.circleId, `spend_${status}`, { spendId: s.id, paymentHash: s.paymentHash, amountBase: s.amountBase }, this.now());
    });
    this.notify(s.circleId, "changed");
  }

  // ---------------------------------------------------------------- views

  async circleView(circleId: string, viewer?: Actor) {
    const circle = await this.circle(circleId);
    const list = await this.members(circleId);
    const allRounds = await this.db.select().from(rounds).where(eq(rounds.circleId, circleId)).orderBy(asc(rounds.number), asc(rounds.attempt));
    const roundIds = allRounds.map((r) => r.id);
    const contribs = roundIds.length
      ? await this.db.select().from(contributions).where(inArray(contributions.roundId, roundIds))
      : [];
    const spendRows = await this.db.select().from(spends).where(eq(spends.circleId, circleId));
    return {
      id: circle.id,
      name: circle.name,
      status: circle.status,
      shareBase: circle.shareBase.toString(),
      shareIdr: circle.shareIdr.toString(),
      size: circle.size,
      orderMode: circle.orderMode,
      windowSeconds: circle.windowSeconds,
      seedCommitment: circle.seedCommitment,
      seedRevealed: circle.seedRevealed,
      currentRound: circle.currentRound,
      inviteCode: viewer?.isTreasurer && viewer.circleId === circleId ? circle.inviteCode : undefined,
      asset: this.opts.asset === null ? "CKB" : "RUSD",
      members: list.map((m) => ({
        id: m.id,
        displayName: m.displayName,
        phone: m.phoneMasked,
        nodePubkey: m.nodePubkey,
        isTreasurer: m.isTreasurer,
        position: m.position,
        payoutRound: m.payoutRound,
        stallName: m.stallName,
      })),
      rounds: allRounds.map((r) => ({
        id: r.id,
        number: r.number,
        attempt: r.attempt,
        recipientId: r.recipientId,
        status: r.status,
        opensAt: r.opensAt?.toISOString() ?? null,
        closesAt: r.closesAt?.toISOString() ?? null,
        settledAt: r.settledAt?.toISOString() ?? null,
        drawDigest: r.drawDigest,
        drawEntropy: r.drawEntropy,
        drawEligible: r.drawEligible,
        contributions: contribs
          .filter((c) => c.roundId === r.id)
          .map((c) => ({
            id: c.id,
            memberId: c.memberId,
            paymentHash: c.paymentHash,
            amountBase: c.amountBase.toString(),
            status: c.status,
            payerStatus: c.payerStatus,
            receiverStatus: c.receiverStatus,
            hasInvoice: !!c.invoice,
          })),
      })),
      spends: spendRows.map((s) => ({
        id: s.id,
        from: s.fromMemberId,
        to: s.toMemberId,
        amountBase: s.amountBase.toString(),
        paymentHash: s.paymentHash,
        memo: s.memo,
        status: s.status,
        invoice: viewer && viewer.memberId === s.fromMemberId && s.status === "invoiced" ? s.invoice : undefined,
        createdAt: s.createdAt.toISOString(),
      })),
    };
  }

  async ledger(circleId: string) {
    await this.circle(circleId);
    const list = await listEvents(this.db, circleId);
    return { events: list, verified: verifyChain(circleId, list) };
  }

  async circleByInvite(code: string) {
    const [circle] = await this.db.select().from(circles).where(eq(circles.inviteCode, code.toUpperCase()));
    if (!circle) throw notFound("Invite");
    const list = await this.members(circle.id);
    return {
      id: circle.id,
      name: circle.name,
      status: circle.status,
      shareIdr: circle.shareIdr.toString(),
      shareBase: circle.shareBase.toString(),
      size: circle.size,
      joined: list.length,
      orderMode: circle.orderMode,
      windowSeconds: circle.windowSeconds,
      treasurer: list.find((m) => m.isTreasurer)?.displayName ?? "",
    };
  }

  // ---------------------------------------------------------------- helpers

  private async circle(id: string): Promise<CircleRow> {
    const [c] = await this.db.select().from(circles).where(eq(circles.id, id));
    if (!c) throw notFound("Circle");
    return c;
  }

  private async member(id: string): Promise<MemberRow> {
    const [m] = await this.db.select().from(members).where(eq(members.id, id));
    if (!m) throw notFound("Member");
    return m;
  }

  private members(circleId: string) {
    return this.db.select().from(members).where(eq(members.circleId, circleId)).orderBy(asc(members.position));
  }

  /** Latest attempt of the latest round number. */
  async currentRound(circleId: string): Promise<RoundRow | null> {
    const all = await this.db.select().from(rounds).where(eq(rounds.circleId, circleId));
    if (all.length === 0) return null;
    return all.sort((a, b) => b.number - a.number || b.attempt - a.attempt)[0]!;
  }

  private async contributionForRecipient(actor: Actor, contributionId: string) {
    const [contribution] = await this.db.select().from(contributions).where(eq(contributions.id, contributionId));
    if (!contribution) throw notFound("Contribution");
    const [round] = await this.db.select().from(rounds).where(eq(rounds.id, contribution.roundId));
    if (!round || round.circleId !== actor.circleId || round.recipientId !== actor.memberId) {
      throw forbidden("Only this round's recipient reports on its invoices");
    }
    return { round, contribution };
  }
}

/** Pure rule: what a contribution is, given both reports and the round. */
export function nextContributionStatus(c: ContributionRow, roundStatus: RoundRow["status"]): ContributionRow["status"] {
  const r = c.receiverStatus;
  const p = c.payerStatus;
  // Settled is the recipient's word: only its node knows the hold was claimed.
  if (r === "Paid") return "settled";
  if (c.status === "settled") return "settled";
  if (r === "Cancelled" || r === "Expired") {
    if (c.status === "locked" || p === "Inflight" || p === "Failed" || c.payerStatus) return "refunded";
    return "lapsed";
  }
  if (roundStatus === "cancelling") {
    // Nothing held for this member: they never paid, nothing to refund.
    if (!c.invoice || (r !== "Received" && p !== "Inflight")) return "lapsed";
    if (p === "Failed" && r !== "Received") return "refunded";
    return c.status;
  }
  if (r === "Received" && p === "Inflight") return "locked";
  if (p === "Failed" && c.status !== "locked") return "failed";
  if (p === "Inflight" || p === "Created" || r === "Received") return c.invoice ? "paying" : c.status;
  return c.status;
}

export { commitSeed };
