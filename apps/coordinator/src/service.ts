// Circle and round logic for the coordinator.
//
// The coordinator never touches money. Its jobs are:
//   - keep the member list and the round schedule,
//   - check that every invoice really pays the round's recipient,
//   - decide when a round is complete, from three independent reports: the
//     payer's node (Inflight), the recipient's node (Received) and, when a hub
//     witness is configured, the hub that forwards the payment (TLC held),
//   - hand the recipient the preimages only once every share is locked,
//   - keep a hash-chained public ledger of everything that happened.
//
// Key modes. In "payer" mode (the default) every payer's own node makes its
// preimage, sends only the hash, and reveals the preimage after it has seen a
// signed hub attestation that every share in the round is locked. The
// coordinator never holds a key that could release money early. "coordinator"
// mode mints preimages here; it is kept for the original spike.
//
// Order modes: fixed, kocok (provably fair draw from a committed seed) and
// lelang (sealed bids, commit then reveal; the winner's discount is taken off
// every payer's share).
//
// Jaminan bergulir (rolling guarantee): a member who has received the pot keeps
// one share locked as a hold to the next round's recipient. Skip a round and
// the guarantee covers it. Keep paying and it is refunded as soon as the next
// guarantee is locked. Stop keeping one and the last guarantee is forfeited to
// the round it was meant for.

import { and, asc, eq, inArray } from "drizzle-orm";
import {
  commitSeed,
  draw,
  newPreimage,
  newSeed,
  idrToBase,
  unitFor,
  network,
  assertWindowFits,
  MAX_FINAL_EXPIRY_MS,
  preimageMatches,
  sha256Hex,
  type FiberScript,
} from "@aldgate/fiber";
import type { Db } from "./db.js";
import { bids, circles, contributions, fees, guarantees, members, rounds, spends } from "./schema.js";
import { Vault, newId, newInviteCode, newToken, normalisePhone } from "./crypto.js";
import { appendEvent, listEvents, verifyChain } from "./ledger.js";
import type { Attestation, Attestor, FeeNode, HubWitness } from "./witness.js";
import type { LiquidityProvider } from "./liquidity.js";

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
  /** Display symbol and decimals of the asset (CKB and RUSD 8, USDI 6). */
  assetSymbol?: string;
  assetDecimals?: number;
  now?: () => Date;
  notify?: Notify;
  /** Cancel a short round this long before the window closes. */
  cancelMarginMs?: number;
  /** Hub that forwards the shares. When set, it must confirm every lock. */
  witness?: HubWitness;
  /** Signs hub attestations. Required with witness. */
  attestor?: Attestor;
  /** Aldgate's own node, invoicing the platform fee. */
  feeNode?: FeeNode;
  /** Hub-side liquidity: opens inbound for recipients who cannot receive the pot. */
  liquidity?: LiquidityProvider;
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
type GuaranteeRow = typeof guarantees.$inferSelect;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const PUBKEY = /^0[23][0-9a-f]{64}$/i;
const HEX32 = /^0x[0-9a-f]{64}$/i;
/** Longest hold Fiber allows, minus the 2 h final-expiry margin and a minute. */
// The guarantee's invoice gets final expiry = hold + 2 h, which must stay under
// MAX_FINAL_EXPIRY_MS (14 days less a day for the hops), or no route exists.
const MAX_HOLD_SECONDS = Math.floor(MAX_FINAL_EXPIRY_MS / 1000) - 7200 - 60;

export type OrderMode = "fixed" | "kocok" | "lelang";

/** Commitment a bidder sends first. The browser computes the same string. */
export async function bidCommitment(circleId: string, round: number, memberId: string, discountBase: bigint, salt: string) {
  return sha256Hex(new TextEncoder().encode(`aldgate-bid-v1|${circleId}|${round}|${memberId}|${discountBase}|${salt.toLowerCase()}`));
}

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

  get attestorKey() {
    return this.opts.attestor?.publicKeyHex ?? null;
  }

  // auth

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

  // circles

  async createCircle(input: {
    name: string;
    shareIdr: bigint;
    size: number;
    orderMode: OrderMode;
    windowSeconds: number;
    keyMode?: "payer" | "coordinator";
    guarantee?: boolean;
    feeIdr?: bigint;
    cadence?: "week" | "month";
    firstMeetAt?: Date;
    treasurer: { displayName: string; phone: string; nodePubkey: string; joinNonce: string; stallName?: string };
  }) {
    if (!input.name.trim()) throw bad("name", "Circle needs a name");
    if (input.cadence && !input.firstMeetAt) throw bad("schedule", "A schedule needs the first meeting date");
    if (input.firstMeetAt && input.firstMeetAt.getTime() < this.now().getTime() - 86400_000) throw bad("schedule", "The first meeting is in the past");
    if (input.cadence === "week" && input.windowSeconds > 6 * 86400) throw bad("window", "A weekly circle needs a window of 6 days or less");
    if (input.size < 2 || input.size > 50) throw bad("size", "A circle has 2 to 50 members");
    if (input.shareIdr < 1000n) throw bad("share", "Share is too small");
    try {
      assertWindowFits(input.windowSeconds);
    } catch (e) {
      throw bad("window", (e as Error).message);
    }
    if (input.windowSeconds < 120) throw bad("window", "Collection window must be at least 2 minutes");
    if (input.guarantee && input.orderMode === "lelang") {
      throw bad("guarantee", "Jaminan bergulir needs the next recipient known in advance: use tetap or kocok order");
    }
    this.checkMemberInput(input.treasurer);

    const { seed, commitment } = await newSeed();
    const circleId = newId("c");
    const memberId = newId("m");
    const phone = normalisePhone(input.treasurer.phone);
    const { token, tokenHash } = this.issueToken(memberId);
    const unit = unitFor(this.opts.assetDecimals ?? 8);
    const shareBase = idrToBase(input.shareIdr, undefined, unit);
    const keyMode = input.keyMode ?? "payer";
    const guarantee = input.guarantee ?? false;
    const feeBase = this.opts.feeNode && input.feeIdr && input.feeIdr > 0n ? idrToBase(input.feeIdr, undefined, unit) : 0n;

    await this.db.transaction(async (tx) => {
      await tx.insert(circles).values({
        id: circleId,
        name: input.name.trim(),
        shareBase,
        shareIdr: input.shareIdr,
        size: input.size,
        orderMode: input.orderMode,
        keyMode,
        guarantee,
        feeBase,
        windowSeconds: input.windowSeconds,
        cadence: input.cadence ?? null,
        firstMeetAt: input.cadence ? input.firstMeetAt ?? null : null,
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
        keyMode,
        guarantee,
        feeBase,
        windowSeconds: input.windowSeconds,
        seedCommitment: commitment,
        ...(this.opts.attestor ? { attestor: this.opts.attestor.publicKeyHex } : {}),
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
    if (circle.orderMode === "lelang") await this.openBidding(circle.id, 1);
    else await this.scheduleRound(circle.id, 1, list.map((m) => m.joinNonce));
    this.notify(circle.id, "changed");
  }

  /** Pick the recipient of round `number` and store the round as scheduled. */
  private async scheduleRound(circleId: string, number: number, entropy: string[], lelang?: { winnerId: string; discountBase: bigint; bids: unknown[] }) {
    const existing = await this.db.select().from(rounds).where(and(eq(rounds.circleId, circleId), eq(rounds.number, number)));
    if (existing.length > 0) return existing[0]!.id;
    const circle = await this.circle(circleId);
    const list = await this.members(circleId);
    const eligible = list.filter((m) => m.payoutRound === null);
    if (eligible.length === 0) return null;

    let recipient: MemberRow;
    let drawInfo: { digest: string; entropy: string[]; eligible: string[] } | null = null;
    if (lelang) {
      recipient = eligible.find((m) => m.id === lelang.winnerId)!;
    } else if (circle.orderMode === "fixed") {
      recipient = [...eligible].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]!;
    } else {
      const seed = this.vault.open(circle.seedEnc);
      const result = await draw({ seed, roundNumber: number, entropy, eligibleMemberIds: eligible.map((m) => m.id) });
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
        discountBase: lelang?.discountBase ?? 0n,
      });
      await tx.update(members).set({ payoutRound: number }).where(eq(members.id, recipient.id));
      await tx.update(circles).set({ currentRound: number, bidRound: null, bidPhase: null }).where(eq(circles.id, circleId));
      await appendEvent(tx, circleId, "recipient_chosen", {
        round: number,
        recipientId: recipient.id,
        recipient: recipient.displayName,
        mode: lelang ? "lelang" : circle.orderMode,
        ...(drawInfo ? { drawDigest: drawInfo.digest, entropy: drawInfo.entropy, eligible: drawInfo.eligible } : {}),
        ...(lelang ? { discountBase: lelang.discountBase, bids: lelang.bids } : {}),
      }, this.now());
    });
    return roundId;
  }

  /**
   * Open collection for the current scheduled round. In coordinator key mode
   * the coordinator mints one preimage per payer now. In payer mode each
   * payer's node sends its own payment hash first.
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
    const perPayerDiscount = round.discountBase / BigInt(payers.length);
    const amountBase = circle.shareBase - perPayerDiscount;
    const payerMode = circle.keyMode === "payer";
    const minted = payerMode
      ? payers.map((m) => ({ m, preimage: null as string | null, paymentHash: null as string | null }))
      : await Promise.all(payers.map(async (m) => ({ m, ...(await newPreimage()) })));

    // Platform fee holds, one per payer, invoiced by the Aldgate node.
    const feeRows: { m: MemberRow; preimage: string; paymentHash: string; invoice: string }[] = [];
    if (this.opts.feeNode && circle.feeBase > 0n) {
      for (const m of payers) {
        const { preimage, paymentHash } = await newPreimage();
        const invoice = await this.opts.feeNode.invoice({
          paymentHash,
          amountBase: circle.feeBase,
          expirySeconds: circle.windowSeconds + 600,
          description: `Aldgate fee, ${circle.name} putaran ${round.number}`,
        });
        feeRows.push({ m, preimage, paymentHash, invoice });
      }
    }

    await this.db.transaction(async (tx) => {
      await tx.update(rounds).set({ status: "invoicing", opensAt, closesAt }).where(eq(rounds.id, round.id));
      for (const { m, preimage, paymentHash } of minted) {
        await tx.insert(contributions).values({
          id: newId("k"),
          roundId: round.id,
          memberId: m.id,
          paymentHash,
          preimageEnc: preimage ? this.vault.seal(preimage) : null,
          amountBase,
          status: payerMode ? "awaiting_hash" : "awaiting_invoice",
        });
      }
      for (const f of feeRows) {
        await tx.insert(fees).values({
          id: newId("f"),
          roundId: round.id,
          memberId: f.m.id,
          paymentHash: f.paymentHash,
          preimageEnc: this.vault.seal(f.preimage),
          invoice: f.invoice,
          amountBase: circle.feeBase,
          status: "invoiced",
        });
      }
      await appendEvent(tx, circle.id, "round_opened", {
        round: round.number,
        attempt: round.attempt,
        recipientId: round.recipientId,
        closesAt: closesAt.toISOString(),
        shareBase: amountBase,
        potBase: amountBase * BigInt(payers.length),
        keyMode: circle.keyMode,
        ...(round.discountBase > 0n ? { discountBase: round.discountBase } : {}),
        ...(feeRows.length ? { feeBase: circle.feeBase, feeHashes: feeRows.map((f) => f.paymentHash) } : {}),
        ...(payerMode ? {} : { paymentHashes: minted.map((x) => ({ memberId: x.m.id, paymentHash: x.paymentHash })) }),
      }, opensAt);
    });
    await this.ensureInbound(round.id).catch(() => {});
    this.notify(circle.id, "changed");
  }

  /**
   * Just-in-time inbound. If the hub cannot push the whole pot to the
   * recipient, the hub opens a channel to them sized to the pot plus 10%.
   * Logged once per round attempt (inbound_opening, then inbound_ready).
   */
  async ensureInbound(roundId: string) {
    const lp = this.opts.liquidity;
    if (!lp) return;
    const [round] = await this.db.select().from(rounds).where(eq(rounds.id, roundId));
    if (!round || !["invoicing", "collecting"].includes(round.status)) return;
    const [recipient] = await this.db.select().from(members).where(eq(members.id, round.recipientId));
    if (!recipient) return;
    const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, round.id));
    const pot = rows.reduce((s, c) => s + c.amountBase, 0n);
    const events = await listEvents(this.db, round.circleId);
    const mine = (type: string) => events.some((e) => e.type === type && (e.payload as { round?: number; attempt?: number }).round === round.number && (e.payload as { attempt?: number }).attempt === round.attempt);
    const state = await lp.inbound(recipient.nodePubkey);
    if (state.readyBase >= pot) {
      if (mine("inbound_opening") && !mine("inbound_ready")) {
        await this.db.transaction((tx) => appendEvent(tx, round.circleId, "inbound_ready", { round: round.number, attempt: round.attempt, recipientId: recipient.id, inboundBase: state.readyBase }, this.now()));
        this.notify(round.circleId, "changed");
      }
      return;
    }
    if (state.opening || mine("inbound_opening")) return;
    const amountBase = pot + pot / 10n;
    const { channel, fundedBase } = await lp.open(recipient.nodePubkey, amountBase);
    await this.db.transaction((tx) => appendEvent(tx, round.circleId, "inbound_opening", { round: round.number, attempt: round.attempt, recipientId: recipient.id, potBase: pot, amountBase, fundedBase, channel, hadBase: state.readyBase }, this.now()));
    this.notify(round.circleId, "changed");
  }

  /** Payer mode: the payer's node commits to its own payment hash. */
  async submitHash(actor: Actor, contributionId: string, paymentHash: string) {
    if (!HEX32.test(paymentHash)) throw bad("payment_hash", "Payment hash must be 32 bytes of hex");
    const [c] = await this.db.select().from(contributions).where(eq(contributions.id, contributionId));
    if (!c || c.memberId !== actor.memberId) throw notFound("Contribution");
    const hash = paymentHash.toLowerCase();
    if (c.status !== "awaiting_hash") {
      if (c.paymentHash === hash) return;
      throw conflict("has_hash", "Payment hash already sent");
    }
    const [round] = await this.db.select().from(rounds).where(eq(rounds.id, c.roundId));
    if (!round || round.status !== "invoicing") throw conflict("closed", "Round is not taking hashes");
    const clash = await this.db.select().from(contributions).where(eq(contributions.paymentHash, hash));
    if (clash.length) throw conflict("hash_reused", "That payment hash was used before");
    await this.db.transaction(async (tx) => {
      await tx.update(contributions)
        .set({ paymentHash: hash, status: "awaiting_invoice", updatedAt: this.now() })
        .where(eq(contributions.id, c.id));
      const rows = await tx.select().from(contributions).where(eq(contributions.roundId, round.id));
      if (rows.every((r) => r.id === c.id || r.status !== "awaiting_hash")) {
        await appendEvent(tx, round.circleId, "hashes_committed", {
          round: round.number,
          attempt: round.attempt,
          paymentHashes: rows.map((r) => ({ memberId: r.memberId, paymentHash: r.id === c.id ? hash : r.paymentHash })),
        }, this.now());
      }
    });
    this.notify(round.circleId, "changed");
  }

  /** Payer mode: reveal the preimage, only accepted once the round is complete. */
  async revealPreimage(actor: Actor, contributionId: string, preimage: string) {
    if (!HEX32.test(preimage)) throw bad("preimage", "Preimage must be 32 bytes of hex");
    const [c] = await this.db.select().from(contributions).where(eq(contributions.id, contributionId));
    if (!c || c.memberId !== actor.memberId) throw notFound("Contribution");
    const [round] = await this.db.select().from(rounds).where(eq(rounds.id, c.roundId));
    if (!round || !["ready", "settling"].includes(round.status)) {
      throw conflict("not_ready", "Keep your key until every share is locked");
    }
    if (c.status !== "locked") throw conflict("not_locked", "This share is not locked");
    if (!(await preimageMatches(preimage, c.paymentHash!))) throw bad("preimage", "Preimage does not match the payment hash");
    if (c.preimageEnc) return;
    await this.db.transaction(async (tx) => {
      await tx.update(contributions).set({ preimageEnc: this.vault.seal(preimage.toLowerCase()), updatedAt: this.now() }).where(eq(contributions.id, c.id));
      await appendEvent(tx, round.circleId, "key_revealed", { round: round.number, memberId: c.memberId, paymentHash: c.paymentHash }, this.now());
    });
    this.notify(round.circleId, "changed");
  }

  // recipient side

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
        paymentHash: c.paymentHash!,
        amountBase: c.amountBase.toString(),
        expirySeconds: remaining,
        description: `Arisan ${circle.name}, putaran ${round.number}`,
      }));
  }

  private async checkInvoice(invoice: string, want: { paymentHash: string; amountBase: bigint; payee: string }) {
    if (!this.opts.inspector) return;
    const parsed = await this.opts.inspector.parse(invoice).catch((e: Error) => {
      throw bad("invoice", `Invoice could not be read: ${e.message}`);
    });
    if (parsed.paymentHash.toLowerCase() !== want.paymentHash.toLowerCase()) throw bad("invoice_hash", "Invoice payment hash does not match");
    if (parsed.amountBase !== want.amountBase) throw bad("invoice_amount", "Invoice amount does not match the share");
    if (parsed.payeePubkey && parsed.payeePubkey.toLowerCase() !== want.payee) {
      throw bad("invoice_payee", "Invoice does not pay this round's recipient");
    }
    const asset = this.opts.asset;
    const same = asset === null
      ? parsed.udt === null
      : parsed.udt !== null && parsed.udt.code_hash === asset.code_hash && parsed.udt.args === asset.args;
    if (!same) throw bad("invoice_asset", "Invoice is in the wrong asset");
  }

  async submitInvoice(actor: Actor, contributionId: string, invoice: string) {
    const { round, contribution } = await this.contributionForRecipient(actor, contributionId);
    if (contribution.status !== "awaiting_invoice") {
      if (contribution.invoice === invoice) return; // retry
      throw conflict("has_invoice", "Invoice already submitted");
    }
    const recipient = await this.member(round.recipientId);
    await this.checkInvoice(invoice, { paymentHash: contribution.paymentHash!, amountBase: contribution.amountBase, payee: recipient.nodePubkey });
    await this.db.transaction(async (tx) => {
      await tx.update(contributions)
        .set({ invoice, status: "invoiced", updatedAt: this.now() })
        .where(eq(contributions.id, contribution.id));
      const rows = await tx.select().from(contributions).where(eq(contributions.roundId, round.id));
      if (round.status === "invoicing" && rows.every((c) => c.id === contribution.id || !["awaiting_hash", "awaiting_invoice"].includes(c.status))) {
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

  /** Why the round cannot be released yet, or null when it can. */
  private async releaseBlocker(round: RoundRow): Promise<string | null> {
    if (round.status !== "ready" && round.status !== "settling") return "Not every share is locked yet";
    if (round.status === "settling") return null;
    const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, round.id));
    const missing = rows.filter((c) => c.status === "locked" && !c.preimageEnc).length;
    if (missing) return `Waiting for ${missing} payer key${missing > 1 ? "s" : ""}`;
    const circle = await this.circle(round.circleId);
    if (circle.guarantee) {
      const next = await this.db.select().from(rounds).where(and(eq(rounds.circleId, round.circleId), eq(rounds.number, round.number + 1)));
      if (next.length) {
        const g = await this.db.select().from(guarantees).where(and(
          eq(guarantees.circleId, round.circleId),
          eq(guarantees.memberId, round.recipientId),
          eq(guarantees.roundNumber, round.number + 1),
        ));
        if (!g.some((x) => x.status === "locked" || x.status === "used" || x.status === "settled")) {
          return "Recipient must lock their jaminan for the next round first";
        }
      }
    }
    return null;
  }

  /**
   * Preimages for every share, only when the round is complete. The recipient's
   * node settles each hold with them. Shares covered by a guarantee are paid by
   * settling that guarantee instead.
   */
  async release(actor: Actor) {
    const round = await this.currentRound(actor.circleId);
    if (!round || round.recipientId !== actor.memberId) throw forbidden("Only this round's recipient can settle");
    const blocker = await this.releaseBlocker(round);
    if (blocker) throw conflict("not_ready", blocker);
    const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, round.id));
    const shares = rows.filter((c) => c.status !== "covered");
    const used = await this.db.select().from(guarantees).where(and(
      eq(guarantees.circleId, round.circleId),
      eq(guarantees.roundNumber, round.number),
      inArray(guarantees.status, ["used", "settled"]),
    ));
    if (round.status === "ready") {
      await this.db.transaction(async (tx) => {
        await tx.update(rounds).set({ status: "settling" }).where(eq(rounds.id, round.id));
        await appendEvent(tx, round.circleId, "settling", {
          round: round.number,
          paymentHashes: [...shares.map((c) => c.paymentHash), ...used.map((g) => g.paymentHash)],
        }, this.now());
      });
      this.notify(round.circleId, "changed");
    }
    return [
      ...shares.map((c) => ({ kind: "share" as const, contributionId: c.id, paymentHash: c.paymentHash!, preimage: this.vault.open(c.preimageEnc!) })),
      ...used.map((g) => ({ kind: "guarantee" as const, contributionId: g.id, paymentHash: g.paymentHash, preimage: this.vault.open(g.preimageEnc) })),
    ];
  }

  /** Holds the recipient should cancel: a failed round, or shares a guarantee covered. */
  async cancelList(actor: Actor) {
    const round = await this.currentRound(actor.circleId);
    const all = await this.db.select().from(rounds).where(and(eq(rounds.circleId, actor.circleId), eq(rounds.recipientId, actor.memberId)));
    const out: { contributionId: string; paymentHash: string }[] = [];
    for (const r of all) {
      const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, r.id));
      for (const c of rows) {
        if (!c.invoice || c.receiverStatus === "Cancelled" || c.receiverStatus === "Expired" || c.receiverStatus === "Paid") continue;
        if (r.status === "cancelling" || c.status === "covered") out.push({ contributionId: c.id, paymentHash: c.paymentHash! });
      }
    }
    if (!round && out.length === 0) throw forbidden();
    return out;
  }

  // payer side

  async myContribution(actor: Actor) {
    const round = await this.currentRound(actor.circleId);
    if (!round) return null;
    const [c] = await this.db.select().from(contributions)
      .where(and(eq(contributions.roundId, round.id), eq(contributions.memberId, actor.memberId)));
    if (!c) return { round: round.number, attempt: round.attempt, isRecipient: round.recipientId === actor.memberId, contribution: null };
    const [fee] = await this.db.select().from(fees).where(and(eq(fees.roundId, round.id), eq(fees.memberId, actor.memberId)));
    return {
      round: round.number,
      attempt: round.attempt,
      roundStatus: round.status,
      isRecipient: false,
      contribution: {
        id: c.id,
        paymentHash: c.paymentHash,
        invoice: c.invoice,
        amountBase: c.amountBase.toString(),
        status: c.status,
        closesAt: round.closesAt?.toISOString() ?? null,
        needsHash: c.status === "awaiting_hash",
        canReveal: ["ready", "settling"].includes(round.status) && c.status === "locked" && !c.preimageEnc,
      },
      fee: fee ? { id: fee.id, invoice: fee.invoice, amountBase: fee.amountBase.toString(), status: fee.status, paymentHash: fee.paymentHash } : null,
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

  // hub witness

  /**
   * Ask the hub which payments it is holding towards the recipient and sign
   * the answer. Returns null when some share is not held there.
   */
  private async attest(round: RoundRow, hashes: string[]): Promise<Attestation | null> {
    if (!this.opts.witness || !this.opts.attestor) return null;
    const recipient = await this.member(round.recipientId);
    let held: Set<string>;
    try {
      held = new Set((await this.opts.witness.heldTowards(recipient.nodePubkey)).map((t) => t.paymentHash.toLowerCase()));
    } catch {
      return null;
    }
    if (!hashes.every((h) => held.has(h.toLowerCase()))) return null;
    return this.opts.attestor.sign({
      round: round.number,
      attempt: round.attempt,
      recipient: recipient.nodePubkey,
      paymentHashes: hashes.map((h) => h.toLowerCase()),
      at: this.now().toISOString(),
    });
  }

  /** The signed attestation for the current round, for payers to check. */
  async attestation(circleId: string) {
    const round = await this.currentRound(circleId);
    if (!round) return null;
    const list = await listEvents(this.db, circleId);
    const e = [...list].reverse().find((x) => x.type === "hub_attested" && x.payload.round === round.number && x.payload.attempt === round.attempt);
    return e ? (e.payload as unknown as Attestation) : null;
  }

  // state machine

  /** Recompute every contribution and the round from the reports. */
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
        const kind = ({ locked: "share_locked", settled: "share_settled", refunded: "share_refunded", lapsed: "share_lapsed", failed: "share_failed" } as Record<string, string | undefined>)[next];
        if (kind) events.push({ type: kind, payload: { round: round.number, memberId: c.memberId, paymentHash: c.paymentHash } });
      }
    }
    const after = rows.map((c) => ({ ...c, status: updates.find((u) => u.id === c.id)?.status ?? c.status }));
    const used = await this.db.select().from(guarantees).where(and(
      eq(guarantees.circleId, round.circleId),
      eq(guarantees.roundNumber, round.number),
      inArray(guarantees.status, ["used", "settled"]),
    ));

    let roundNext = round.status;
    let attestation: Attestation | null = null;
    if (round.status === "collecting" && after.length > 0 && after.every((c) => c.status === "locked" || c.status === "covered")) {
      if (this.opts.witness) {
        const hashes = [...after.filter((c) => c.status === "locked").map((c) => c.paymentHash!), ...used.map((g) => g.paymentHash)];
        attestation = await this.attest(round, hashes);
        if (attestation) roundNext = "ready";
      } else {
        roundNext = "ready";
      }
    }
    if (round.status === "settling" && after.every((c) => c.status === "settled" || c.status === "covered") && used.every((g) => g.status === "settled")) {
      roundNext = "settled";
    }
    if (round.status === "cancelling" && after.every((c) => ["refunded", "lapsed", "failed"].includes(c.status))) {
      roundNext = "cancelled";
    }

    if (updates.length === 0 && roundNext === round.status) return;

    await this.db.transaction(async (tx) => {
      for (const u of updates) {
        await tx.update(contributions).set({ status: u.status, updatedAt: this.now() }).where(eq(contributions.id, u.id));
      }
      for (const e of events) await appendEvent(tx, round.circleId, e.type, e.payload, this.now());
      if (attestation) await appendEvent(tx, round.circleId, "hub_attested", attestation as unknown as Record<string, unknown>, this.now());
      if (roundNext !== round.status) {
        await tx.update(rounds)
          .set({ status: roundNext, ...(roundNext === "settled" ? { settledAt: this.now() } : {}) })
          .where(eq(rounds.id, round.id));
        const pot = after.filter((c) => c.status === "settled").reduce((s, c) => s + c.amountBase, 0n) + used.reduce((s, g) => s + g.amountBase, 0n);
        await appendEvent(tx, round.circleId, `round_${roundNext}`, {
          round: round.number,
          attempt: round.attempt,
          ...(roundNext === "settled" ? { potBase: pot, ...(used.length ? { coveredBy: used.map((g) => g.memberId) } : {}) } : {}),
        }, this.now());
      }
    });

    if (roundNext === "ready") await this.afterReady(round, after.map((c) => c.paymentHash!).filter(Boolean));
    if (roundNext === "settled") await this.afterSettled(round);
    if (roundNext === "cancelled") await this.afterCancelled(round);
    if (roundNext !== round.status) await this.syncFees(round.id);
    this.notify(round.circleId, "changed");
  }

  /** Round complete: draw the next recipient now and ask for guarantees. */
  private async afterReady(round: RoundRow, paymentHashes: string[]) {
    const circle = await this.circle(round.circleId);
    if (circle.orderMode === "lelang") return;
    const nextId = await this.scheduleRound(round.circleId, round.number + 1, paymentHashes);
    if (!nextId || !circle.guarantee) return;
    const [next] = await this.db.select().from(rounds).where(eq(rounds.id, nextId));
    const list = await this.members(round.circleId);
    // Everyone who has received (or is receiving now) keeps one share ahead.
    const owing = list.filter((m) => m.payoutRound !== null && m.payoutRound <= round.number && m.id !== next!.recipientId);
    for (const m of owing) await this.requireGuarantee(circle, m.id, next!.number, next!.recipientId);
  }

  private async requireGuarantee(circle: CircleRow, memberId: string, roundNumber: number, recipientId: string, tx?: Tx) {
    const db = tx ?? this.db;
    const have = await db.select().from(guarantees).where(and(
      eq(guarantees.circleId, circle.id), eq(guarantees.memberId, memberId), eq(guarantees.roundNumber, roundNumber),
    ));
    if (have.some((g) => !["released", "lapsed", "failed", "renewing"].includes(g.status))) return;
    const { preimage, paymentHash } = await newPreimage();
    const holdSeconds = Math.min(circle.windowSeconds * 3 + 600, MAX_HOLD_SECONDS);
    const id = newId("g");
    const run = async (t: Tx | Db) => {
      await t.insert(guarantees).values({
        id,
        circleId: circle.id,
        memberId,
        roundNumber,
        recipientId,
        paymentHash,
        preimageEnc: this.vault.seal(preimage),
        amountBase: circle.shareBase,
        status: "awaiting_invoice",
        expiresAt: new Date(this.now().getTime() + holdSeconds * 1000),
      });
      await appendEvent(t, circle.id, "guarantee_requested", { memberId, round: roundNumber, recipientId, paymentHash, amountBase: circle.shareBase }, this.now());
    };
    if (tx) await run(tx);
    else await this.db.transaction(run);
  }

  private async afterSettled(round: RoundRow) {
    const circle = await this.circle(round.circleId);
    const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, round.id));
    const hashes = rows.map((c) => c.paymentHash!).filter(Boolean);
    let next: string | null;
    if (circle.orderMode === "lelang") {
      const left = (await this.members(circle.id)).filter((m) => m.payoutRound === null);
      next = left.length ? (await this.openBidding(circle.id, round.number + 1), "bidding") : null;
    } else {
      next = await this.scheduleRound(round.circleId, round.number + 1, hashes);
    }
    if (next === null) {
      const seed = this.vault.open(circle.seedEnc);
      await this.db.transaction(async (tx) => {
        await tx.update(circles).set({ status: "completed", seedRevealed: seed }).where(eq(circles.id, circle.id));
        await appendEvent(tx, circle.id, "circle_completed", { seed, seedCommitment: circle.seedCommitment }, this.now());
      });
    }
    await this.rollGuarantees(circle.id);
  }

  /** A short round is retried with the same recipient, as a fresh attempt. */
  private async afterCancelled(round: RoundRow) {
    // Guarantees that were going to cover this attempt go back to standing by.
    await this.db.update(guarantees).set({ status: "locked" }).where(and(
      eq(guarantees.circleId, round.circleId), eq(guarantees.roundNumber, round.number), eq(guarantees.status, "used"),
    ));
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
        discountBase: round.discountBase,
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
   * At the window's end, a member who has not locked their share but has a
   * locked guarantee for this round is covered by it. Returns true when that
   * completed the round.
   */
  private async coverWithGuarantees(round: RoundRow): Promise<boolean> {
    const circle = await this.circle(round.circleId);
    if (!circle.guarantee) return false;
    const rows = await this.db.select().from(contributions).where(eq(contributions.roundId, round.id));
    const missing = rows.filter((c) => c.status !== "locked");
    if (missing.length === 0) return false;
    const gs = await this.db.select().from(guarantees).where(and(
      eq(guarantees.circleId, round.circleId), eq(guarantees.roundNumber, round.number), eq(guarantees.status, "locked"),
    ));
    const cover = missing.map((c) => ({ c, g: gs.find((g) => g.memberId === c.memberId) }));
    if (cover.some((x) => !x.g)) return false;
    // A lelang discount would make the share smaller than the guarantee; only cover exact amounts.
    if (cover.some((x) => x.g!.amountBase !== x.c.amountBase)) return false;
    await this.db.transaction(async (tx) => {
      for (const { c, g } of cover) {
        await tx.update(contributions).set({ status: "covered", updatedAt: this.now() }).where(eq(contributions.id, c.id));
        await tx.update(guarantees).set({ status: "used" }).where(eq(guarantees.id, g!.id));
        await appendEvent(tx, round.circleId, "share_covered", { round: round.number, memberId: c.memberId, guaranteeHash: g!.paymentHash }, this.now());
      }
      if (round.status === "invoicing") await tx.update(rounds).set({ status: "collecting" }).where(eq(rounds.id, round.id));
    });
    await this.reconcile(round.id);
    const [after] = await this.db.select().from(rounds).where(eq(rounds.id, round.id));
    return after!.status === "ready";
  }

  /**
   * Called on a timer.
   * 1. Re-check rounds waiting on the hub witness.
   * 2. At the window's end, cover missing shares with guarantees, else cancel.
   * 3. A ready round whose release is still blocked at the window's end is cancelled.
   * 4. If a cancelled round's recipient went offline and never cancelled, the
   *    holds expire on their own (Fiber refunds the payer). Record that.
   * 5. Roll, renew and forfeit guarantees; sync fee holds.
   */
  /** When round n is due to open on the circle's schedule, or null without one. */
  plannedOpen(circle: { cadence: "week" | "month" | null; firstMeetAt: Date | null; windowSeconds: number }, n: number): Date | null {
    if (!circle.cadence || !circle.firstMeetAt) return null;
    const meet = new Date(circle.firstMeetAt);
    if (circle.cadence === "week") meet.setUTCDate(meet.getUTCDate() + 7 * (n - 1));
    else meet.setUTCMonth(meet.getUTCMonth() + (n - 1));
    return new Date(meet.getTime() - circle.windowSeconds * 1000);
  }

  /** Open rounds whose scheduled time has come. The treasurer can still open early by hand. */
  async openScheduled() {
    const due = await this.db.select().from(circles).where(eq(circles.status, "active"));
    for (const c of due) {
      if (!c.cadence || c.bidPhase) continue;
      const round = await this.currentRound(c.id);
      // Only first attempts: a round that failed is reopened by the treasurer, who knows why.
      if (!round || round.status !== "scheduled" || round.attempt > 1) continue;
      const at = this.plannedOpen(c, round.number);
      if (!at || this.now().getTime() < at.getTime()) continue;
      const [t] = await this.db.select().from(members).where(and(eq(members.circleId, c.id), eq(members.isTreasurer, true)));
      if (!t) continue;
      await this.openRound({ memberId: t.id, circleId: c.id, isTreasurer: true }).catch(() => {});
    }
  }

  async sweep() {
    await this.openScheduled().catch(() => {});
    const now = this.now().getTime();
    const open = await this.db.select().from(rounds).where(inArray(rounds.status, ["invoicing", "collecting", "ready"]));
    for (const r of open) {
      if (r.status !== "ready") await this.ensureInbound(r.id).catch(() => {});
      if (r.status === "collecting") await this.reconcile(r.id);
      const [cur] = await this.db.select().from(rounds).where(eq(rounds.id, r.id));
      if (!cur || !cur.closesAt) continue;
      // A complete round gets the full window for keys and the jaminan to arrive.
      if (cur.status === "ready") {
        if (now >= cur.closesAt.getTime() && (await this.releaseBlocker(cur))) {
          await this.cancelRoundById(cur.id, "window_closed").catch(() => {});
        }
        continue;
      }
      if (now < cur.closesAt.getTime() - this.marginMs) continue;
      if (await this.coverWithGuarantees(cur)) continue;
      await this.cancelRoundById(cur.id, "window_closed").catch(() => {});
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
    const active = await this.db.select({ id: circles.id }).from(circles).where(inArray(circles.status, ["active", "completed"]));
    for (const c of active) await this.rollGuarantees(c.id);
    const feeRounds = await this.db.selectDistinct({ id: fees.roundId }).from(fees).where(inArray(fees.status, ["invoiced", "held"]));
    for (const f of feeRounds) await this.syncFees(f.id);
  }

  // jaminan bergulir

  /** Guarantee invoices the recipient's node should create (for any round). */
  async guaranteeRequests(actor: Actor) {
    const rows = await this.db.select().from(guarantees).where(and(
      eq(guarantees.recipientId, actor.memberId), eq(guarantees.status, "awaiting_invoice"),
    ));
    const circle = await this.circle(actor.circleId);
    return rows.map((g) => ({
      guaranteeId: g.id,
      memberId: g.memberId,
      paymentHash: g.paymentHash,
      amountBase: g.amountBase.toString(),
      expirySeconds: Math.max(120, Math.floor(((g.expiresAt?.getTime() ?? 0) - this.now().getTime()) / 1000)),
      description: `Jaminan ${circle.name}, putaran ${g.roundNumber}`,
    }));
  }

  private async guaranteeFor(actor: Actor, id: string, side: "recipient" | "payer") {
    const [g] = await this.db.select().from(guarantees).where(eq(guarantees.id, id));
    if (!g || g.circleId !== actor.circleId) throw notFound("Guarantee");
    if (side === "recipient" && g.recipientId !== actor.memberId) throw forbidden("Not your guarantee to receive");
    if (side === "payer" && g.memberId !== actor.memberId) throw forbidden("Not your guarantee");
    return g;
  }

  async submitGuaranteeInvoice(actor: Actor, id: string, invoice: string) {
    const g = await this.guaranteeFor(actor, id, "recipient");
    if (g.status !== "awaiting_invoice") {
      if (g.invoice === invoice) return;
      throw conflict("has_invoice", "Invoice already submitted");
    }
    const recipient = await this.member(g.recipientId);
    await this.checkInvoice(invoice, { paymentHash: g.paymentHash, amountBase: g.amountBase, payee: recipient.nodePubkey });
    await this.db.update(guarantees).set({ invoice, status: "invoiced" }).where(eq(guarantees.id, g.id));
    this.notify(g.circleId, "changed");
  }

  /** Guarantees this member still has to pay. */
  async myGuarantees(actor: Actor) {
    const rows = await this.db.select().from(guarantees).where(eq(guarantees.memberId, actor.memberId));
    return rows.map((g) => ({
      id: g.id,
      round: g.roundNumber,
      paymentHash: g.paymentHash,
      invoice: ["invoiced", "failed"].includes(g.status) ? g.invoice : null,
      amountBase: g.amountBase.toString(),
      status: g.status,
      expiresAt: g.expiresAt?.toISOString() ?? null,
    }));
  }

  async guaranteePayerStatus(actor: Actor, id: string, status: "Created" | "Inflight" | "Success" | "Failed") {
    const g = await this.guaranteeFor(actor, id, "payer");
    await this.db.update(guarantees).set({ payerStatus: status }).where(eq(guarantees.id, g.id));
    await this.reconcileGuarantee(g.id);
  }

  async guaranteeReceiverStatus(actor: Actor, id: string, status: "Open" | "Received" | "Paid" | "Cancelled" | "Expired") {
    const g = await this.guaranteeFor(actor, id, "recipient");
    await this.db.update(guarantees).set({ receiverStatus: status }).where(eq(guarantees.id, g.id));
    await this.reconcileGuarantee(g.id);
  }

  /** What the recipient's node should do with guarantees made out to it. */
  async guaranteeActions(actor: Actor) {
    const rows = await this.db.select().from(guarantees).where(and(
      eq(guarantees.recipientId, actor.memberId),
      inArray(guarantees.status, ["releasing", "renewing", "forfeiting"]),
    ));
    return rows.map((g) => g.status === "forfeiting"
      ? { guaranteeId: g.id, paymentHash: g.paymentHash, action: "settle" as const, preimage: this.vault.open(g.preimageEnc) }
      : { guaranteeId: g.id, paymentHash: g.paymentHash, action: "cancel" as const });
  }

  private async reconcileGuarantee(id: string) {
    const [g] = await this.db.select().from(guarantees).where(eq(guarantees.id, id));
    if (!g) return;
    const r = g.receiverStatus;
    const p = g.payerStatus;
    let next: GuaranteeRow["status"] = g.status;
    if (["awaiting_invoice", "invoiced", "paying", "failed"].includes(g.status)) {
      if (r === "Received" && p === "Inflight") next = "locked";
      else if (p === "Failed" && r !== "Received") next = "failed";
      else if (p === "Inflight" || r === "Received") next = "paying";
    }
    if (r === "Paid" && g.status === "used") next = "settled";
    if (r === "Paid" && g.status === "forfeiting") next = "forfeited";
    if ((r === "Cancelled" || r === "Expired") && ["releasing", "renewing"].includes(g.status)) next = "released";
    if (r === "Expired" && ["locked", "paying", "invoiced"].includes(g.status)) next = "lapsed";
    const circle = await this.circle(g.circleId);
    // A guarantee the payer could not send (no route, an old invoice) is not
    // retried forever: while its round has not opened, cancel it and issue a
    // fresh one, which gets a new hash and an expiry that fits today's rules.
    if (next === "failed") {
      const [target] = await this.db.select().from(rounds).where(and(eq(rounds.circleId, g.circleId), eq(rounds.number, g.roundNumber)));
      if (!target || target.status === "scheduled") next = "renewing";
    }
    if (next === g.status) return;
    await this.db.transaction(async (tx) => {
      await tx.update(guarantees).set({ status: next }).where(eq(guarantees.id, g.id));
      if (["locked", "settled", "released", "forfeited", "lapsed"].includes(next)) {
        await appendEvent(tx, g.circleId, `guarantee_${next}`, { memberId: g.memberId, round: g.roundNumber, paymentHash: g.paymentHash }, this.now());
      }
      // A renewed guarantee is replaced by a fresh one for the same round.
      if (g.status === "renewing" && next === "released") await this.requireGuarantee(circle, g.memberId, g.roundNumber, g.recipientId, tx);
    });
    if (next === "settled") {
      const cur = await this.currentRound(g.circleId);
      if (cur) await this.reconcile(cur.id);
    }
    if (next === "locked") await this.rollGuarantees(g.circleId);
    this.notify(g.circleId, "changed");
  }

  /**
   * Housekeeping for standing guarantees:
   * - target round settled and the member's next guarantee locked (or no
   *   next round): release it (refund),
   * - the next round's window passed without the next guarantee: forfeit it,
   * - close to Fiber's hold limit while still needed: renew it.
   */
  async rollGuarantees(circleId: string) {
    const circle = await this.circle(circleId);
    if (!circle.guarantee) return;
    const all = await this.db.select().from(guarantees).where(eq(guarantees.circleId, circleId));
    const allRounds = await this.db.select().from(rounds).where(eq(rounds.circleId, circleId));
    const latest = (n: number) => allRounds.filter((r) => r.number === n).sort((a, b) => b.attempt - a.attempt)[0];
    const now = this.now().getTime();
    const changes: { id: string; status: GuaranteeRow["status"]; event: string }[] = [];
    for (const g of all.filter((x) => x.status === "locked")) {
      const target = latest(g.roundNumber);
      if (target?.status === "settled") {
        const following = latest(g.roundNumber + 1);
        const nextG = all.find((x) => x.memberId === g.memberId && x.roundNumber === g.roundNumber + 1 && ["locked", "used", "settled"].includes(x.status));
        if (!following || circle.status === "completed" || nextG) changes.push({ id: g.id, status: "releasing", event: "guarantee_releasing" });
        else if (["ready", "settling", "settled", "cancelling", "cancelled"].includes(following.status)) {
          changes.push({ id: g.id, status: "forfeiting", event: "guarantee_forfeiting" });
        }
        continue;
      }
      // Renew only while its round has not opened yet; once collecting it must stay put.
      if ((!target || target.status === "scheduled") && g.expiresAt && g.expiresAt.getTime() - now < Math.max(this.marginMs * 2, circle.windowSeconds * 1000)) {
        changes.push({ id: g.id, status: "renewing", event: "guarantee_renewing" });
      }
    }
    if (!changes.length) return;
    await this.db.transaction(async (tx) => {
      for (const c of changes) {
        const g = all.find((x) => x.id === c.id)!;
        await tx.update(guarantees).set({ status: c.status }).where(eq(guarantees.id, c.id));
        await appendEvent(tx, circleId, c.event, { memberId: g.memberId, round: g.roundNumber, paymentHash: g.paymentHash }, this.now());
      }
    });
    this.notify(circleId, "changed");
  }

  // platform fee

  /** Follow the fee holds on Aldgate's node; settle with the round, refund otherwise. */
  private async syncFees(roundId: string) {
    const fee = this.opts.feeNode;
    if (!fee) return;
    const rows = await this.db.select().from(fees).where(eq(fees.roundId, roundId));
    if (!rows.length) return;
    const [round] = await this.db.select().from(rounds).where(eq(rounds.id, roundId));
    if (!round) return;
    for (const f of rows) {
      if (["settled", "refunded", "lapsed"].includes(f.status)) continue;
      let st: string;
      try {
        st = await fee.status(f.paymentHash);
      } catch {
        continue;
      }
      let next: typeof f.status = f.status;
      if (round.status === "settled" && st === "Received") {
        await fee.settle(f.paymentHash, this.vault.open(f.preimageEnc)).catch(() => {});
        next = "settled";
      } else if (st === "Paid") next = "settled";
      else if (round.status === "settled" && st === "Open") {
        // Never paid (a skipped share covered by a guarantee): close the invoice.
        await fee.cancel(f.paymentHash).catch(() => {});
        next = "lapsed";
      }
      else if (["cancelled", "cancelling"].includes(round.status) || st === "Cancelled" || st === "Expired") {
        if (st === "Received" || st === "Open") await fee.cancel(f.paymentHash).catch(() => {});
        next = st === "Open" ? "lapsed" : f.status === "held" || st === "Received" ? "refunded" : "lapsed";
      } else if (st === "Received") next = "held";
      if (next === f.status) continue;
      await this.db.transaction(async (tx) => {
        await tx.update(fees).set({ status: next }).where(eq(fees.id, f.id));
        if (next === "settled" || next === "refunded") {
          await appendEvent(tx, round.circleId, `fee_${next}`, { round: round.number, memberId: f.memberId, paymentHash: f.paymentHash, amountBase: f.amountBase }, this.now());
        }
      });
    }
  }

  // arisan lelang

  private async openBidding(circleId: string, number: number) {
    const left = (await this.members(circleId)).filter((m) => m.payoutRound === null);
    if (left.length === 1) {
      await this.scheduleRound(circleId, number, [], { winnerId: left[0]!.id, discountBase: 0n, bids: [] });
      return;
    }
    await this.db.transaction(async (tx) => {
      await tx.update(circles).set({ bidRound: number, bidPhase: "commit", currentRound: number }).where(eq(circles.id, circleId));
      await appendEvent(tx, circleId, "bidding_opened", { round: number, eligible: left.map((m) => m.id) }, this.now());
    });
    this.notify(circleId, "changed");
  }

  /** Highest discount a bid may offer: half of what the winner would receive. */
  private maxDiscount(circle: CircleRow) {
    return (circle.shareBase * BigInt(circle.size - 1)) / 2n;
  }

  async commitBid(actor: Actor, commitment: string) {
    if (!HEX32.test(commitment)) throw bad("commitment", "Commitment must be 32 bytes of hex");
    const circle = await this.circle(actor.circleId);
    if (circle.bidPhase !== "commit" || circle.bidRound === null) throw conflict("not_bidding", "Bidding is not open");
    const me = await this.member(actor.memberId);
    if (me.payoutRound !== null) throw conflict("already_paid", "You already received the pot");
    await this.db.transaction(async (tx) => {
      const [existing] = await tx.select().from(bids).where(and(
        eq(bids.circleId, circle.id), eq(bids.roundNumber, circle.bidRound!), eq(bids.memberId, actor.memberId),
      ));
      if (existing) await tx.update(bids).set({ commitment: commitment.toLowerCase() }).where(eq(bids.id, existing.id));
      else await tx.insert(bids).values({ id: newId("b"), circleId: circle.id, roundNumber: circle.bidRound!, memberId: actor.memberId, commitment: commitment.toLowerCase(), status: "committed" });
      await appendEvent(tx, circle.id, "bid_committed", { round: circle.bidRound, memberId: actor.memberId, commitment: commitment.toLowerCase() }, this.now());
    });
    this.notify(circle.id, "changed");
  }

  /** Treasurer closes the sealed phase; bidders now reveal. */
  async closeBids(actor: Actor) {
    if (!actor.isTreasurer) throw forbidden("Only the treasurer closes bidding");
    const circle = await this.circle(actor.circleId);
    if (circle.bidPhase !== "commit") throw conflict("not_bidding", "Bidding is not in the sealed phase");
    await this.db.transaction(async (tx) => {
      await tx.update(circles).set({ bidPhase: "reveal" }).where(eq(circles.id, circle.id));
      await appendEvent(tx, circle.id, "bids_closed", { round: circle.bidRound }, this.now());
    });
    this.notify(circle.id, "changed");
    await this.maybeFinishBids(circle.id);
  }

  async revealBid(actor: Actor, discountBase: bigint, salt: string) {
    if (!HEX32.test(salt)) throw bad("salt", "Salt must be 32 bytes of hex");
    const circle = await this.circle(actor.circleId);
    if (circle.bidPhase !== "reveal") throw conflict("not_revealing", "Bids are not being revealed");
    const [b] = await this.db.select().from(bids).where(and(
      eq(bids.circleId, circle.id), eq(bids.roundNumber, circle.bidRound!), eq(bids.memberId, actor.memberId),
    ));
    if (!b) throw notFound("Bid");
    const want = await bidCommitment(circle.id, circle.bidRound!, actor.memberId, discountBase, salt);
    const valid = want.toLowerCase() === b.commitment && discountBase >= 0n && discountBase <= this.maxDiscount(circle);
    await this.db.transaction(async (tx) => {
      await tx.update(bids).set({ discountBase, status: valid ? "revealed" : "invalid" }).where(eq(bids.id, b.id));
      await appendEvent(tx, circle.id, "bid_revealed", { round: circle.bidRound, memberId: actor.memberId, discountBase, salt: salt.toLowerCase(), valid }, this.now());
    });
    this.notify(circle.id, "changed");
    await this.maybeFinishBids(circle.id);
    if (!valid) throw bad("bid", "Bid does not match its commitment or is over the limit");
  }

  /** Treasurer ends the reveal phase; bids not revealed by then do not count. */
  async finishBids(actor: Actor) {
    if (!actor.isTreasurer) throw forbidden("Only the treasurer ends bidding");
    await this.maybeFinishBids(actor.circleId, true);
  }

  private async maybeFinishBids(circleId: string, force = false) {
    const circle = await this.circle(circleId);
    if (circle.bidPhase !== "reveal" || circle.bidRound === null) return;
    const list = await this.db.select().from(bids).where(and(eq(bids.circleId, circleId), eq(bids.roundNumber, circle.bidRound)));
    if (!force && list.some((b) => b.status === "committed")) return;
    const valid = list.filter((b) => b.status === "revealed");
    const eligible = (await this.members(circleId)).filter((m) => m.payoutRound === null);
    let winnerId: string;
    let discountBase = 0n;
    let tied: string[];
    if (valid.length) {
      const top = valid.reduce((a, b) => (b.discountBase! > a ? b.discountBase! : a), 0n);
      tied = valid.filter((b) => b.discountBase === top).map((b) => b.memberId);
      discountBase = top;
    } else {
      tied = eligible.map((m) => m.id);
    }
    // Ties (and no bids at all) are broken by the provably fair draw.
    if (tied.length === 1) winnerId = tied[0]!;
    else {
      const seed = this.vault.open(circle.seedEnc);
      const res = await draw({ seed, roundNumber: circle.bidRound, entropy: list.map((b) => b.commitment), eligibleMemberIds: tied });
      winnerId = res.winnerId;
    }
    // The discount is split evenly between payers; drop any remainder.
    const payers = BigInt(circle.size - 1);
    discountBase = (discountBase / payers) * payers;
    await this.scheduleRound(circleId, circle.bidRound, list.map((b) => b.commitment), {
      winnerId,
      discountBase,
      bids: valid.map((b) => ({ memberId: b.memberId, discountBase: b.discountBase })),
    });
    this.notify(circleId, "changed");
  }

  // spending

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

  // views

  async circleView(circleId: string, viewer?: Actor) {
    const circle = await this.circle(circleId);
    const list = await this.members(circleId);
    const allRounds = await this.db.select().from(rounds).where(eq(rounds.circleId, circleId)).orderBy(asc(rounds.number), asc(rounds.attempt));
    const roundIds = allRounds.map((r) => r.id);
    const contribs = roundIds.length
      ? await this.db.select().from(contributions).where(inArray(contributions.roundId, roundIds))
      : [];
    const feeRows = roundIds.length ? await this.db.select().from(fees).where(inArray(fees.roundId, roundIds)) : [];
    const gRows = await this.db.select().from(guarantees).where(eq(guarantees.circleId, circleId));
    const bidRows = circle.bidRound !== null
      ? await this.db.select().from(bids).where(and(eq(bids.circleId, circleId), eq(bids.roundNumber, circle.bidRound)))
      : [];
    const spendRows = await this.db.select().from(spends).where(eq(spends.circleId, circleId));
    const current = await this.currentRound(circleId);
    return {
      id: circle.id,
      name: circle.name,
      status: circle.status,
      shareBase: circle.shareBase.toString(),
      shareIdr: circle.shareIdr.toString(),
      size: circle.size,
      orderMode: circle.orderMode,
      keyMode: circle.keyMode,
      guarantee: circle.guarantee,
      feeBase: circle.feeBase.toString(),
      windowSeconds: circle.windowSeconds,
      seedCommitment: circle.seedCommitment,
      seedRevealed: circle.seedRevealed,
      currentRound: circle.currentRound,
      currentRoundId: current?.id ?? null,
      cadence: circle.cadence,
      firstMeetAt: circle.firstMeetAt?.toISOString() ?? null,
      nextOpensAt: current && current.status === "scheduled" && current.attempt === 1 && circle.status === "active"
        ? this.plannedOpen(circle, current.number)?.toISOString() ?? null
        : null,
      attestor: this.opts.attestor?.publicKeyHex ?? null,
      inviteCode: viewer?.isTreasurer && viewer.circleId === circleId ? circle.inviteCode : undefined,
      asset: this.opts.assetSymbol ?? (this.opts.asset === null ? "CKB" : "RUSD"),
      decimals: this.opts.assetDecimals ?? 8,
      chain: network().chain,
      bidding: circle.bidRound !== null
        ? {
          round: circle.bidRound,
          phase: circle.bidPhase,
          maxDiscountBase: this.maxDiscount(circle).toString(),
          bids: bidRows.map((b) => ({ memberId: b.memberId, status: b.status, commitment: b.commitment, ...(b.status !== "committed" ? { discountBase: b.discountBase?.toString() } : {}) })),
        }
        : null,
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
        discountBase: r.discountBase.toString(),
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
            keyRevealed: !!c.preimageEnc,
            // Once settled, the key is public anyway (the payer's node saw it);
            // publishing it lets anyone check sha256(preimage) == paymentHash.
            preimage: c.status === "settled" && c.preimageEnc ? this.vault.open(c.preimageEnc) : null,
          })),
        fees: feeRows.filter((f) => f.roundId === r.id).map((f) => ({ memberId: f.memberId, paymentHash: f.paymentHash, amountBase: f.amountBase.toString(), status: f.status })),
      })),
      guarantees: gRows.map((g) => ({
        id: g.id,
        memberId: g.memberId,
        round: g.roundNumber,
        recipientId: g.recipientId,
        paymentHash: g.paymentHash,
        amountBase: g.amountBase.toString(),
        status: g.status,
        payerStatus: g.payerStatus,
        receiverStatus: g.receiverStatus,
        hasInvoice: !!g.invoice,
        expiresAt: g.expiresAt?.toISOString() ?? null,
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

  /** Everything a judge or member needs to check a circle offline, in one file. */
  async evidence(circleId: string) {
    const view = await this.circleView(circleId);
    const { events, verified } = await this.ledger(circleId);
    return {
      kind: "aldgate-evidence-v1",
      generatedAt: this.now().toISOString(),
      circle: view,
      ledger: { events, verified, head: events.at(-1)?.hash ?? null },
      attestations: events.filter((e) => e.type === "hub_attested").map((e) => e.payload),
      howToVerify: [
        "Recompute every event hash: sha256(circleId|seq|type|canonical(payload)|at|prevHash), starting from 64 zeros.",
        "After circle_completed, check sha256(seed) equals seedCommitment, then rerun every kocok draw from recipient_chosen.",
        "Check each hub_attested signature (Ed25519) over aldgate-attest-v1|round|attempt|recipient|sorted hashes|at.",
        "For every settled share, sha256(preimage) is the payment hash the recipient's node settled.",
      ],
    };
  }

  /**
   * Rapor: a member's track record across every circle their node has joined,
   * computed from the same rows the ledgers are built from.
   */
  async rapor(nodePubkey: string) {
    const key = nodePubkey.toLowerCase();
    if (!PUBKEY.test(key)) throw bad("node_pubkey", "Node public key looks wrong");
    const mine = await this.db.select().from(members).where(eq(members.nodePubkey, key));
    if (!mine.length) throw notFound("Member");
    const out = [];
    let onTime = 0, missed = 0, covered = 0, forfeited = 0, received = 0, guaranteesKept = 0;
    for (const m of mine) {
      const circle = await this.circle(m.circleId);
      const roundRows = await this.db.select().from(rounds).where(eq(rounds.circleId, circle.id));
      const ids = roundRows.map((r) => r.id);
      const cs = ids.length ? await this.db.select().from(contributions).where(and(inArray(contributions.roundId, ids), eq(contributions.memberId, m.id))) : [];
      const gs = await this.db.select().from(guarantees).where(eq(guarantees.memberId, m.id));
      const c = {
        onTime: cs.filter((x) => ["settled", "refunded", "locked"].includes(x.status)).length,
        missed: cs.filter((x) => x.status === "lapsed" || x.status === "failed").length,
        covered: cs.filter((x) => x.status === "covered").length,
        forfeited: gs.filter((g) => g.status === "forfeited").length,
        guaranteesKept: gs.filter((g) => ["locked", "released", "settled", "used"].includes(g.status)).length,
        received: roundRows.some((r) => r.recipientId === m.id && r.status === "settled") ? 1 : 0,
      };
      onTime += c.onTime; missed += c.missed; covered += c.covered; forfeited += c.forfeited; received += c.received; guaranteesKept += c.guaranteesKept;
      const events = await listEvents(this.db, circle.id);
      out.push({
        circleId: circle.id,
        circleName: circle.name,
        status: circle.status,
        displayName: m.displayName,
        joinedAt: m.joinedAt.toISOString(),
        ...c,
        ledgerHead: events.at(-1)?.hash ?? null,
        ledgerOk: verifyChain(circle.id, events).ok,
      });
    }
    const due = onTime + missed + covered;
    return {
      nodePubkey: key,
      circles: out.length,
      sharesDue: due,
      onTime,
      missed,
      covered,
      forfeited,
      guaranteesKept,
      potsReceived: received,
      score: due === 0 ? null : Math.round((onTime / due) * 100),
      history: out,
    };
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
      keyMode: circle.keyMode,
      guarantee: circle.guarantee,
      windowSeconds: circle.windowSeconds,
      treasurer: list.find((m) => m.isTreasurer)?.displayName ?? "",
      asset: this.opts.assetSymbol ?? (this.opts.asset === null ? "CKB" : "RUSD"),
    };
  }

  // helpers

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

  /**
   * The round in play: the latest attempt of the lowest round number that has
   * not settled. The next round can already be scheduled (drawn at "ready")
   * while this one settles.
   */
  async currentRound(circleId: string): Promise<RoundRow | null> {
    const all = await this.db.select().from(rounds).where(eq(rounds.circleId, circleId));
    return pickCurrent(all);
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

export function pickCurrent<R extends { number: number; attempt: number; status: string }>(all: R[]): R | null {
  if (all.length === 0) return null;
  const latest = new Map<number, R>();
  for (const r of all) {
    const have = latest.get(r.number);
    if (!have || r.attempt > have.attempt) latest.set(r.number, r);
  }
  const ordered = [...latest.values()].sort((a, b) => a.number - b.number);
  return ordered.find((r) => r.status !== "settled") ?? ordered.at(-1)!;
}

/** Pure rule: what a contribution is, given both reports and the round. */
export function nextContributionStatus(c: ContributionRow, roundStatus: RoundRow["status"]): ContributionRow["status"] {
  const r = c.receiverStatus;
  const p = c.payerStatus;
  if (c.status === "covered") return "covered";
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
