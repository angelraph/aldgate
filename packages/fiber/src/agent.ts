// The member agent: the loop that runs next to a member's own Fiber node (the
// browser WASM node in the app, or a native node in tests and the e2e script).
//
// It talks to the coordinator over HTTP and to its node through the same small
// client interface used by the hold helpers. Node keys never leave the node.
//
// As payer (payer key mode, the default): make a fresh preimage, send only its
// hash, pay the round's hold invoice, and reveal the preimage only after
// checking a signed hub attestation that every share in the round is locked.
// Also pays the jaminan (rolling guarantee) and the platform fee when asked.
//
// As recipient: create hold invoices for the hashes, report what the node
// sees, settle with the released preimages, cancel when told, and handle the
// guarantees made out to it (cancel to refund, or settle a forfeit).

import { cancelHold, createHoldInvoice, settleHold, type HoldCapableClient, type HopHint, type InvoiceStatus, type PayCapableClient, type PaymentStatus } from "./hold.ts";
import type { FiberScript } from "./rusd.ts";
import { bytesToHex, hexToBytes, newPreimage, type Hex32 } from "./hash.ts";

export interface AgentClient extends HoldCapableClient, PayCapableClient {}

export interface InvoiceRequest {
  contributionId: string;
  memberId: string;
  paymentHash: Hex32;
  amountBase: string;
  expirySeconds: number;
  description: string;
}

export interface GuaranteeRequest {
  guaranteeId: string;
  memberId: string;
  paymentHash: Hex32;
  amountBase: string;
  expirySeconds: number;
  description: string;
}

export interface MyContribution {
  round: number;
  attempt?: number;
  roundStatus?: string;
  isRecipient: boolean;
  contribution: null | {
    id: string;
    paymentHash: string | null;
    invoice: string | null;
    amountBase: string;
    status: string;
    closesAt: string | null;
    needsHash?: boolean;
    canReveal?: boolean;
  };
  fee?: null | { id: string; invoice: string; amountBase: string; status: string; paymentHash: string };
}

export interface CircleRoundView {
  id: string;
  number: number;
  attempt: number;
  recipientId: string;
  status: string;
  contributions: { id: string; memberId: string; paymentHash: string | null; status: string; receiverStatus: string | null; payerStatus: string | null; hasInvoice: boolean }[];
}

export interface CircleGuaranteeView {
  id: string;
  memberId: string;
  round: number;
  recipientId: string;
  paymentHash: string;
  status: string;
  receiverStatus: string | null;
  payerStatus: string | null;
  hasInvoice: boolean;
}

export interface Attestation {
  round: number;
  attempt: number;
  recipient: string;
  paymentHashes: string[];
  at: string;
  attestor: string;
  signature: string;
}

export interface CircleView {
  id: string;
  status: string;
  keyMode?: "payer" | "coordinator";
  attestor?: string | null;
  rounds: CircleRoundView[];
  guarantees?: CircleGuaranteeView[];
  members: { id: string; displayName: string; nodePubkey?: string }[];
  bidding?: null | { round: number; phase: "commit" | "reveal" | null; maxDiscountBase: string };
}

export class CoordinatorApi {
  constructor(private base: string, private token?: string) {}

  withToken(token: string) {
    return new CoordinatorApi(this.base, token);
  }

  async call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const err = new Error(data?.message ?? `${method} ${path} failed with ${res.status}`) as Error & { code?: string; status?: number };
      err.code = data?.error;
      err.status = res.status;
      throw err;
    }
    return data as T;
  }

  me() {
    return this.call<{ memberId: string; circleId: string; isTreasurer: boolean; circle: CircleView; mine: MyContribution | null }>("GET", "/me");
  }
  invoiceRequests() {
    return this.call<InvoiceRequest[]>("GET", "/round/invoice-requests");
  }
  submitInvoice(contributionId: string, invoice: string) {
    return this.call("POST", `/contributions/${contributionId}/invoice`, { invoice });
  }
  receiverStatus(contributionId: string, status: InvoiceStatus) {
    return this.call("POST", `/contributions/${contributionId}/receiver-status`, { status });
  }
  payerStatus(contributionId: string, status: PaymentStatus, error?: string) {
    return this.call("POST", `/contributions/${contributionId}/payer-status`, { status, ...(error ? { error } : {}) });
  }
  submitHash(contributionId: string, paymentHash: string) {
    return this.call("POST", `/contributions/${contributionId}/hash`, { paymentHash });
  }
  revealPreimage(contributionId: string, preimage: string) {
    return this.call("POST", `/contributions/${contributionId}/preimage`, { preimage });
  }
  attestation(circleId: string) {
    return this.call<{ attestor: string | null; attestation: Attestation | null }>("GET", `/circles/${circleId}/attestation`);
  }
  release() {
    return this.call<{ kind?: "share" | "guarantee"; contributionId: string; paymentHash: Hex32; preimage: Hex32 }[]>("POST", "/round/release");
  }
  cancelList() {
    return this.call<{ contributionId: string; paymentHash: string }[]>("GET", "/round/cancel-list");
  }
  mine() {
    return this.call<MyContribution | null>("GET", "/round/mine");
  }
  guaranteeRequests() {
    return this.call<GuaranteeRequest[]>("GET", "/guarantees/requests");
  }
  guaranteeActions() {
    return this.call<{ guaranteeId: string; paymentHash: string; action: "cancel" | "settle"; preimage?: string }[]>("GET", "/guarantees/actions");
  }
  myGuarantees() {
    return this.call<{ id: string; round: number; paymentHash: string; invoice: string | null; amountBase: string; status: string }[]>("GET", "/guarantees/mine");
  }
  submitGuaranteeInvoice(id: string, invoice: string) {
    return this.call("POST", `/guarantees/${id}/invoice`, { invoice });
  }
  guaranteeReceiverStatus(id: string, status: InvoiceStatus) {
    return this.call("POST", `/guarantees/${id}/receiver-status`, { status });
  }
  guaranteePayerStatus(id: string, status: PaymentStatus) {
    return this.call("POST", `/guarantees/${id}/payer-status`, { status });
  }
  /** The hub's channel to the invoice's payee, so a brand new member is reachable at once. */
  async routeHints(invoice: string): Promise<HopHint[]> {
    try {
      return (await this.call<{ hints: HopHint[] }>("POST", "/route/hints", { invoice })).hints;
    } catch {
      return [];
    }
  }
  commitBid(commitment: string) {
    return this.call("POST", "/bids/commit", { commitment });
  }
  revealBid(discountBase: bigint, salt: string) {
    return this.call("POST", "/bids/reveal", { discountBase: discountBase.toString(), salt });
  }
}

export type AgentLog = (msg: string, data?: Record<string, unknown>) => void;

/** Where a payer keeps its preimages. In the browser this is IndexedDB. */
export interface KeyStore {
  get(id: string): Promise<string | undefined> | string | undefined;
  set(id: string, preimage: string): Promise<void> | void;
}

export interface AgentOptions {
  api: CoordinatorApi;
  node: AgentClient;
  /** null = plain CKB, otherwise the UDT the circle uses. */
  asset: FiberScript | null;
  log?: AgentLog;
  /** Settle automatically as soon as the coordinator says the round is complete. */
  autoSettle?: boolean;
  /** Pay automatically when an invoice is available (tests, kiosk mode, bots). */
  autoPay?: boolean;
  /** Keep the jaminan locked automatically. Defaults to autoPay. */
  autoGuarantee?: boolean;
  /** Pay the platform fee automatically. Defaults to autoPay. */
  autoFee?: boolean;
  /** Payer key storage. Defaults to memory. */
  keys?: KeyStore;
  /** Lelang: the discount (base units) this member bids for a round, or null to skip. */
  bid?: (round: number, maxDiscountBase: bigint) => bigint | null;
  /** Expected attestor key. If unset, the one the circle publishes is used. */
  attestorKey?: string;
}

/** The round in play: latest attempt of the lowest round number not settled. */
export function currentRoundOf(rounds: CircleRoundView[]): CircleRoundView | undefined {
  const latest = new Map<number, CircleRoundView>();
  for (const r of rounds) {
    const have = latest.get(r.number);
    if (!have || r.attempt > have.attempt) latest.set(r.number, r);
  }
  const ordered = [...latest.values()].sort((a, b) => a.number - b.number);
  return ordered.find((r) => r.status !== "settled") ?? ordered.at(-1);
}

/** The exact bytes an attestation signature covers. Mirrors the coordinator. */
export function attestationMessage(a: Pick<Attestation, "round" | "attempt" | "recipient" | "paymentHashes" | "at">): string {
  return `aldgate-attest-v1|${a.round}|${a.attempt}|${a.recipient.toLowerCase()}|${[...a.paymentHashes].map((h) => h.toLowerCase()).sort().join(",")}|${a.at}`;
}

/** Ed25519 check with WebCrypto, so it runs in the browser too. */
export async function verifyAttestationSignature(a: Attestation): Promise<boolean> {
  try {
    const subtle = globalThis.crypto.subtle;
    const key = await subtle.importKey("raw", hexToBytes(a.attestor) as BufferSource, { name: "Ed25519" }, false, ["verify"]);
    return await subtle.verify("Ed25519", key, hexToBytes(a.signature) as BufferSource, new TextEncoder().encode(attestationMessage(a)));
  } catch {
    return false;
  }
}

/** Commitment for a sealed lelang bid. Same string the coordinator checks. */
export async function bidCommitmentOf(circleId: string, round: number, memberId: string, discountBase: bigint, salt: string): Promise<Hex32> {
  const bytes = new TextEncoder().encode(`aldgate-bid-v1|${circleId}|${round}|${memberId}|${discountBase}|${salt.toLowerCase()}`);
  return bytesToHex(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes))) as Hex32;
}

class MemoryKeys implements KeyStore {
  private m = new Map<string, string>();
  get(id: string) { return this.m.get(id); }
  set(id: string, p: string) { this.m.set(id, p); }
}

/**
 * One pass of the agent's loop. Call it on every "changed" push and on a timer.
 * Every step is idempotent, so running it twice is harmless.
 */
export class MemberAgent {
  private paying = new Set<string>();
  private lastReported = new Map<string, string>();
  private busy = false;
  private keys: KeyStore;
  private bidSalts = new Map<number, { salt: string; discount: bigint }>();

  constructor(private opts: AgentOptions) {
    this.keys = opts.keys ?? new MemoryKeys();
  }

  private log(msg: string, data?: Record<string, unknown>) {
    this.opts.log?.(msg, data);
  }

  async step(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const me = await this.opts.api.me();
      const rounds = me.circle.rounds;
      const current = currentRoundOf(rounds);
      if (current && current.recipientId === me.memberId) await this.recipientStep(current);
      // Earlier attempts may still have holds to clean up after a reschedule.
      for (const r of rounds) {
        if (r !== current && r.recipientId === me.memberId && r.status === "cancelling") await this.recipientStep(r);
      }
      await this.guaranteeRecipientStep(me.memberId, me.circle.guarantees ?? []);
      const mine = me.mine;
      if (mine?.contribution) {
        if (mine.contribution.needsHash) await this.commitHash(mine.contribution.id);
        if (this.opts.autoPay) await this.pay(mine.contribution.id);
        // Ask the node about a payment only once it exists: before the member
        // pays, the node has no record of the hash and the browser node logs
        // an error for every lookup.
        const unpaid = ["awaiting_hash", "invoiced"].includes(mine.contribution.status) && !this.paying.has(mine.contribution.id) && !this.lastReported.has(`p:${mine.contribution.id}`);
        if (mine.contribution.paymentHash && !unpaid) await this.reportPayment(mine.contribution.id, mine.contribution.paymentHash);
        if (mine.contribution.canReveal) await this.revealIfAttested(me.circle, mine.contribution.id, mine.contribution.paymentHash!, current);
      }
      // Once a round settles it is no longer "mine", so close out the payer
      // side of earlier shares (Inflight -> Success) from the circle view.
      for (const r of rounds) {
        if (r === current) continue;
        for (const c of r.contributions) {
          if (c.memberId === me.memberId && c.status === "settled" && c.paymentHash && c.payerStatus !== "Success") {
            await this.reportPayment(c.id, c.paymentHash);
          }
        }
      }
      if ((this.opts.autoFee ?? this.opts.autoPay) && mine?.fee) await this.payFee(mine.fee);
      if (this.opts.autoGuarantee ?? this.opts.autoPay) await this.payGuarantees();
      await this.reportGuaranteePayments(me.memberId, me.circle.guarantees ?? []);
      if (this.opts.bid && me.circle.bidding) await this.bidStep(me.circle.id, me.memberId, me.circle.bidding);
    } finally {
      this.busy = false;
    }
  }

  // payer

  /** Payer key mode: make a preimage here, send only its hash. */
  async commitHash(contributionId: string) {
    let preimage = await this.keys.get(contributionId);
    if (!preimage) {
      const fresh = await newPreimage();
      preimage = fresh.preimage;
      await this.keys.set(contributionId, preimage);
    }
    const hash = bytesToHex(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", hexToBytes(preimage) as BufferSource)));
    await this.opts.api.submitHash(contributionId, hash);
    this.log("hash committed", { paymentHash: hash });
  }

  /**
   * Reveal the preimage only when the hub has signed that every share in this
   * round is held towards the recipient, and ours is among them.
   */
  private async revealIfAttested(circle: CircleView, contributionId: string, paymentHash: string, round?: CircleRoundView) {
    const preimage = await this.keys.get(contributionId);
    if (!preimage || !round) return;
    const expected = this.opts.attestorKey ?? circle.attestor ?? null;
    if (expected) {
      const { attestation } = await this.opts.api.attestation(circle.id);
      if (!attestation || attestation.attestor !== expected) return;
      if (attestation.round !== round.number || attestation.attempt !== round.attempt) return;
      if (!(await verifyAttestationSignature(attestation))) {
        this.log("attestation signature invalid, keeping key");
        return;
      }
      const recipient = circle.members.find((m) => m.id === round.recipientId);
      if (recipient?.nodePubkey && attestation.recipient.toLowerCase() !== recipient.nodePubkey.toLowerCase()) return;
      const held = new Set(attestation.paymentHashes.map((h) => h.toLowerCase()));
      const lockedHere = round.contributions.filter((c) => c.status === "locked").map((c) => c.paymentHash!.toLowerCase());
      if (!held.has(paymentHash.toLowerCase()) || !lockedHere.every((h) => held.has(h))) return;
    }
    await this.opts.api.revealPreimage(contributionId, preimage);
    this.log("key revealed", { paymentHash });
  }

  /** Pay this member's share for the current round, once. */
  async pay(contributionId?: string) {
    const { api, node } = this.opts;
    const mine = await api.mine();
    const c = mine?.contribution;
    if (!c || !c.invoice) return null;
    if (contributionId && c.id !== contributionId) return null;
    if (!["invoiced", "failed"].includes(c.status) || this.paying.has(c.id)) return null;
    this.paying.add(c.id);
    try {
      const sent = await this.send(c.invoice);
      await api.payerStatus(c.id, sent.status, sent.failed_error);
      this.lastReported.set(`p:${c.id}`, sent.status);
      this.log("share sent", { paymentHash: sent.payment_hash, status: sent.status });
      return sent;
    } catch (e) {
      await api.payerStatus(c.id, "Failed", (e as Error).message);
      this.log("share failed", { error: (e as Error).message });
      throw e;
    } finally {
      this.paying.delete(c.id);
    }
  }

  private async reportPayment(contributionId: string, paymentHash: string) {
    let status: PaymentStatus;
    let error: string | undefined;
    try {
      const p = await this.opts.node.getPayment({ payment_hash: paymentHash });
      status = p.status;
      error = p.failed_error;
    } catch {
      return; // not paid yet
    }
    if (this.lastReported.get(`p:${contributionId}`) === status) return;
    await this.opts.api.payerStatus(contributionId, status, error);
    this.lastReported.set(`p:${contributionId}`, status);
  }

  /** The platform fee is a separate hold to Aldgate's node; it settles with the round. */
  private async payFee(fee: NonNullable<MyContribution["fee"]>) {
    if (fee.status !== "invoiced" || this.paying.has(`f:${fee.id}`) || this.lastReported.has(`f:${fee.id}`)) return;
    this.paying.add(`f:${fee.id}`);
    try {
      const sent = await this.send(fee.invoice);
      this.lastReported.set(`f:${fee.id}`, sent.status);
      this.log("fee sent", { paymentHash: fee.paymentHash, status: sent.status });
    } catch (e) {
      this.log("fee failed", { error: (e as Error).message });
    } finally {
      this.paying.delete(`f:${fee.id}`);
    }
  }

  /** Pay an invoice, with the hub's hint for the last hop so new members are reachable. */
  private async send(invoice: string) {
    const hints = await this.opts.api.routeHints(invoice);
    return this.opts.node.sendPayment({ invoice, ...(hints.length ? { hop_hints: hints } : {}) });
  }

  /** Lock any jaminan this member owes. */
  async payGuarantees() {
    for (const g of await this.opts.api.myGuarantees()) {
      if (!g.invoice || this.paying.has(`g:${g.id}`) || this.lastReported.get(`gp:${g.id}`) === "Inflight") continue;
      this.paying.add(`g:${g.id}`);
      try {
        const sent = await this.send(g.invoice);
        await this.opts.api.guaranteePayerStatus(g.id, sent.status);
        this.lastReported.set(`gp:${g.id}`, sent.status);
        this.log("guarantee sent", { round: g.round, paymentHash: g.paymentHash, status: sent.status });
      } catch (e) {
        await this.opts.api.guaranteePayerStatus(g.id, "Failed").catch(() => {});
        this.log("guarantee failed", { error: (e as Error).message });
      } finally {
        this.paying.delete(`g:${g.id}`);
      }
    }
  }

  private async reportGuaranteePayments(memberId: string, list: CircleGuaranteeView[]) {
    for (const g of list.filter((x) => x.memberId === memberId && x.hasInvoice)) {
      if (["released", "settled", "forfeited", "lapsed"].includes(g.status)) continue;
      let status: PaymentStatus;
      try {
        status = (await this.opts.node.getPayment({ payment_hash: g.paymentHash })).status;
      } catch {
        continue;
      }
      if (g.payerStatus === status || this.lastReported.get(`gp:${g.id}`) === status) continue;
      await this.opts.api.guaranteePayerStatus(g.id, status);
      this.lastReported.set(`gp:${g.id}`, status);
    }
  }

  // lelang

  private async bidStep(circleId: string, memberId: string, bidding: NonNullable<CircleView["bidding"]>) {
    const have = this.bidSalts.get(bidding.round);
    if (bidding.phase === "commit" && !have) {
      const discount = this.opts.bid!(bidding.round, BigInt(bidding.maxDiscountBase));
      if (discount === null) return;
      const salt = (await newPreimage()).preimage;
      this.bidSalts.set(bidding.round, { salt, discount });
      await this.opts.api.commitBid(await bidCommitmentOf(circleId, bidding.round, memberId, discount, salt));
      this.log("bid sealed", { round: bidding.round });
    }
    if (bidding.phase === "reveal" && have && !this.lastReported.has(`bid:${bidding.round}`)) {
      this.lastReported.set(`bid:${bidding.round}`, "revealed");
      await this.opts.api.revealBid(have.discount, have.salt);
      this.log("bid revealed", { round: bidding.round, discountBase: have.discount.toString() });
    }
  }

  // recipient

  private async recipientStep(round: CircleRoundView) {
    const { api, node } = this.opts;

    if (round.status === "invoicing" || round.status === "collecting") {
      for (const req of await api.invoiceRequests()) {
        let invoice: string;
        try {
          ({ invoiceAddress: invoice } = await createHoldInvoice(node, {
            amountBase: BigInt(req.amountBase),
            paymentHash: req.paymentHash,
            expirySeconds: req.expirySeconds,
            description: req.description,
            asset: this.opts.asset,
          }));
        } catch (e) {
          this.log("create invoice failed", { paymentHash: req.paymentHash, error: (e as Error).message });
          continue;
        }
        await api.submitInvoice(req.contributionId, invoice);
        this.log("hold invoice created", { paymentHash: req.paymentHash });
      }
    }

    // Report from "invoicing" too: in payer key mode a round stays there until
    // every payer has sent a hash, and shares already paid must still count.
    if (["invoicing", "collecting", "ready", "settling", "cancelling"].includes(round.status)) {
      for (const c of round.contributions) {
        if (!c.hasInvoice || !c.paymentHash) continue;
        const { status } = await node.getInvoice({ payment_hash: c.paymentHash });
        if (c.receiverStatus !== status && this.lastReported.get(`r:${c.id}`) !== status) {
          await api.receiverStatus(c.id, status);
          this.lastReported.set(`r:${c.id}`, status);
          this.log("invoice status", { paymentHash: c.paymentHash, status });
        }
      }
    }

    if ((round.status === "ready" && this.opts.autoSettle) || round.status === "settling") {
      try {
        await this.settleAll();
      } catch (e) {
        // Usually "waiting for payer keys" or the jaminan; try again next step.
        if ((e as { code?: string }).code !== "not_ready") throw e;
      }
    }

    if (["cancelling", "settling", "settled", "ready"].includes(round.status)) {
      for (const c of await api.cancelList()) {
        const status = await cancelHold(node, c.paymentHash);
        await api.receiverStatus(c.contributionId, status);
        this.log("hold cancelled", { paymentHash: c.paymentHash, status });
      }
    }
  }

  /** Guarantees made out to this member: create invoices, report, refund or claim. */
  private async guaranteeRecipientStep(memberId: string, list: CircleGuaranteeView[]) {
    const { api, node } = this.opts;
    const mineIn = list.filter((g) => g.recipientId === memberId);
    if (mineIn.length === 0) return;
    if (mineIn.some((g) => g.status === "awaiting_invoice")) {
      for (const req of await api.guaranteeRequests()) {
        try {
          const { invoiceAddress } = await createHoldInvoice(node, {
            amountBase: BigInt(req.amountBase),
            paymentHash: req.paymentHash,
            expirySeconds: req.expirySeconds,
            description: req.description,
            asset: this.opts.asset,
          });
          await api.submitGuaranteeInvoice(req.guaranteeId, invoiceAddress);
          this.log("guarantee invoice created", { paymentHash: req.paymentHash });
        } catch (e) {
          this.log("guarantee invoice failed", { error: (e as Error).message });
        }
      }
    }
    for (const g of mineIn) {
      if (!g.hasInvoice || ["released", "settled", "forfeited", "lapsed"].includes(g.status)) continue;
      const { status } = await node.getInvoice({ payment_hash: g.paymentHash });
      if (g.receiverStatus !== status && this.lastReported.get(`gr:${g.id}`) !== status) {
        await api.guaranteeReceiverStatus(g.id, status);
        this.lastReported.set(`gr:${g.id}`, status);
      }
    }
    if (mineIn.some((g) => ["releasing", "renewing", "forfeiting"].includes(g.status))) {
      for (const a of await api.guaranteeActions()) {
        const status = a.action === "settle" ? await settleHold(node, a.paymentHash, a.preimage!) : await cancelHold(node, a.paymentHash);
        await api.guaranteeReceiverStatus(a.guaranteeId, status);
        this.log(a.action === "settle" ? "guarantee claimed" : "guarantee refunded", { paymentHash: a.paymentHash });
      }
    }
  }

  /** Ask the coordinator for the preimages and settle every hold. */
  async settleAll() {
    const { api, node } = this.opts;
    const released = await api.release();
    for (const r of released) {
      const status = await settleHold(node, r.paymentHash, r.preimage);
      if (r.kind === "guarantee") await api.guaranteeReceiverStatus(r.contributionId, status);
      else await api.receiverStatus(r.contributionId, status);
      this.log(r.kind === "guarantee" ? "guarantee settled" : "hold settled", { paymentHash: r.paymentHash });
    }
    return released.length;
  }
}
