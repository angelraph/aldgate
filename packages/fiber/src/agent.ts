// The member agent: the loop that runs next to a member's own Fiber node (the
// browser WASM node in the app, or a native node in tests and the e2e script).
//
// It talks to the coordinator over HTTP and to its node through the same small
// client interface used by the hold helpers. Keys never leave the node, and
// the agent never sends anything to the coordinator except invoices, payment
// statuses and its own public key.
//
// As recipient: create hold invoices for the hashes the coordinator minted,
// report what the node sees, settle with the released preimages, or cancel.
// As payer: pay the round's invoice once and report the payment status.

import { cancelHold, createHoldInvoice, settleHold, type HoldCapableClient, type InvoiceStatus, type PayCapableClient, type PaymentStatus } from "./hold.js";
import type { FiberScript } from "./rusd.js";
import type { Hex32 } from "./hash.js";

export interface AgentClient extends HoldCapableClient, PayCapableClient {}

export interface InvoiceRequest {
  contributionId: string;
  memberId: string;
  paymentHash: Hex32;
  amountBase: string;
  expirySeconds: number;
  description: string;
}

export interface MyContribution {
  round: number;
  isRecipient: boolean;
  contribution: null | {
    id: string;
    paymentHash: string;
    invoice: string | null;
    amountBase: string;
    status: string;
    closesAt: string | null;
  };
}

export interface CircleRoundView {
  id: string;
  number: number;
  attempt: number;
  recipientId: string;
  status: string;
  contributions: { id: string; memberId: string; paymentHash: string; status: string; receiverStatus: string | null; payerStatus: string | null; hasInvoice: boolean }[];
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
    return this.call<{ memberId: string; circleId: string; isTreasurer: boolean; circle: { rounds: CircleRoundView[]; status: string; members: { id: string; displayName: string }[] }; mine: MyContribution | null }>("GET", "/me");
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
  release() {
    return this.call<{ contributionId: string; paymentHash: Hex32; preimage: Hex32 }[]>("POST", "/round/release");
  }
  cancelList() {
    return this.call<{ contributionId: string; paymentHash: string }[]>("GET", "/round/cancel-list");
  }
  mine() {
    return this.call<MyContribution | null>("GET", "/round/mine");
  }
}

export type AgentLog = (msg: string, data?: Record<string, unknown>) => void;

export interface AgentOptions {
  api: CoordinatorApi;
  node: AgentClient;
  /** null = plain CKB, otherwise the UDT the circle uses. */
  asset: FiberScript | null;
  log?: AgentLog;
  /** Settle automatically as soon as the coordinator says the round is complete. */
  autoSettle?: boolean;
  /** Pay automatically when an invoice is available (tests, kiosk mode). */
  autoPay?: boolean;
}

/**
 * One pass of the agent's loop. Call it on every "changed" push and on a timer.
 * Every step is idempotent, so running it twice is harmless.
 */
export class MemberAgent {
  private paying = new Set<string>();
  private lastReported = new Map<string, string>();
  private busy = false;

  constructor(private opts: AgentOptions) {}

  private log(msg: string, data?: Record<string, unknown>) {
    this.opts.log?.(msg, data);
  }

  async step(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const me = await this.opts.api.me();
      const rounds = me.circle.rounds;
      const current = [...rounds].sort((a, b) => b.number - a.number || b.attempt - a.attempt)[0];
      if (!current) return;
      if (current.recipientId === me.memberId) await this.recipientStep(current);
      // Earlier attempts may still have holds to clean up after a reschedule.
      for (const r of rounds) {
        if (r !== current && r.recipientId === me.memberId && r.status === "cancelling") await this.recipientStep(r);
      }
      if (this.opts.autoPay && me.mine?.contribution) await this.pay(me.mine.contribution.id);
      if (me.mine?.contribution) await this.reportPayment(me.mine.contribution.id, me.mine.contribution.paymentHash);
    } finally {
      this.busy = false;
    }
  }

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
          // Already created on an earlier pass whose submit failed: nothing to
          // recover the invoice string from, so surface it.
          this.log("create invoice failed", { paymentHash: req.paymentHash, error: (e as Error).message });
          continue;
        }
        await api.submitInvoice(req.contributionId, invoice);
        this.log("hold invoice created", { paymentHash: req.paymentHash });
      }
    }

    if (["collecting", "ready", "settling", "cancelling"].includes(round.status)) {
      for (const c of round.contributions) {
        if (!c.hasInvoice) continue;
        const { status } = await node.getInvoice({ payment_hash: c.paymentHash });
        if (c.receiverStatus !== status && this.lastReported.get(`r:${c.id}`) !== status) {
          await api.receiverStatus(c.id, status);
          this.lastReported.set(`r:${c.id}`, status);
          this.log("invoice status", { paymentHash: c.paymentHash, status });
        }
      }
    }

    if ((round.status === "ready" && this.opts.autoSettle) || round.status === "settling") {
      await this.settleAll();
    }

    if (round.status === "cancelling") {
      for (const c of await api.cancelList()) {
        const status = await cancelHold(node, c.paymentHash);
        await api.receiverStatus(c.contributionId, status);
        this.log("hold cancelled", { paymentHash: c.paymentHash, status });
      }
    }
  }

  /** Ask the coordinator for the preimages and settle every hold. */
  async settleAll() {
    const { api, node } = this.opts;
    const released = await api.release();
    for (const r of released) {
      const status = await settleHold(node, r.paymentHash, r.preimage);
      await api.receiverStatus(r.contributionId, status);
      this.log("hold settled", { paymentHash: r.paymentHash });
    }
    return released.length;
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
      const sent = await node.sendPayment({ invoice: c.invoice });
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
}
