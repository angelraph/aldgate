// Hold invoice helpers that work with any Fiber client: the browser WASM node,
// the native RPC client or a test double. They only rely on the methods below.
//
// Protocol notes (checked in fiber-lib source, Dec 2026):
// - An invoice created with payment_hash and no preimage is a hold invoice.
//   The payer's TLC waits and the receiver reports status "Received".
// - cancel_invoice works on a Received hold as long as no preimage was stored,
//   which fails the held TLC back to the payer. The RPC README still says "Open"
//   only; the node code and the official browser tutorial both cancel Received.
// - A held TLC times out at min(invoice timestamp + expiry, TLC expiry). We never
//   rely on that timeout. Aldgate cancels explicitly before the window ends.

import { toHexQuantity } from "./units.ts";
import { type FiberScript } from "./rusd.ts";
import { assetInfo, network } from "./network.ts";
import type { Hex32 } from "./hash.ts";

/** The stablecoin of the current network: RUSD on testnet, USDI on mainnet. */
function defaultStable(): FiberScript {
  return assetInfo(network().chain === "mainnet" ? "usdi" : "rusd").script!;
}

export type InvoiceStatus = "Open" | "Cancelled" | "Expired" | "Received" | "Paid";
export type PaymentStatus = "Created" | "Inflight" | "Success" | "Failed";

export interface HoldCapableClient {
  newInvoice(params: {
    amount: string;
    currency: string;
    description?: string;
    payment_hash?: string;
    expiry?: string;
    final_expiry_delta?: string;
    udt_type_script?: FiberScript;
    hash_algorithm?: "ckb_hash" | "sha256";
    allow_trampoline_routing?: boolean;
  }): Promise<{ invoice_address: string }>;
  getInvoice(params: { payment_hash: string }): Promise<{ status: InvoiceStatus }>;
  settleInvoice(params: { payment_hash: string; payment_preimage: string }): Promise<void>;
  cancelInvoice(params: { payment_hash: string }): Promise<{ status: InvoiceStatus }>;
}

/** Tells the payer's router about a channel it has not heard of yet (the hub's channel to the payee). */
export interface HopHint {
  pubkey: string;
  channel_outpoint: string;
  fee_rate: string;
  tlc_expiry_delta: string;
}

export interface PayCapableClient {
  sendPayment(params: { invoice: string; max_fee_amount?: string; timeout?: string; hop_hints?: HopHint[] }): Promise<{
    payment_hash: string;
    status: PaymentStatus;
    failed_error?: string;
  }>;
  getPayment(params: { payment_hash: string }): Promise<{ status: PaymentStatus; failed_error?: string }>;
}

/** Fiber requires the final TLC expiry delta to be between 16 hours and 14 days. */
export const MIN_FINAL_EXPIRY_MS = 16 * 60 * 60 * 1000;
/** Fiber refuses a payment whose total TLC expiry is over 14 days. */
export const FIBER_MAX_TLC_EXPIRY_MS = 14 * 24 * 60 * 60 * 1000;
/**
 * Every hop adds its tlc_expiry_delta on top of the invoice's final expiry (the
 * hub's is 4 hours), so a hold right at 14 days has no route at all ("no path
 * found"). Keep a full day for the hops.
 */
export const HOP_EXPIRY_MARGIN_MS = 24 * 60 * 60 * 1000;
export const MAX_FINAL_EXPIRY_MS = FIBER_MAX_TLC_EXPIRY_MS - HOP_EXPIRY_MARGIN_MS;

export interface CreateHoldInvoiceInput {
  amountBase: bigint;
  paymentHash: Hex32;
  /** Seconds the invoice stays payable. Should match the round's collection window. */
  expirySeconds: number;
  description: string;
  /** UDT to invoice in. Defaults to testnet RUSD; pass null for plain CKB. */
  asset?: FiberScript | null;
  currency?: string;
}

/**
 * The final TLC expiry has to outlive the collection window, otherwise a held
 * payment could time out before the round closes. Clamp into Fiber's allowed range.
 */
export function finalExpiryFor(expirySeconds: number): number {
  const wanted = expirySeconds * 1000 + 2 * 60 * 60 * 1000;
  return Math.min(Math.max(wanted, MIN_FINAL_EXPIRY_MS), MAX_FINAL_EXPIRY_MS);
}

export function assertWindowFits(expirySeconds: number): void {
  if (expirySeconds <= 0) throw new Error("Collection window must be positive");
  if (expirySeconds * 1000 + 2 * 60 * 60 * 1000 > MAX_FINAL_EXPIRY_MS) {
    throw new Error("Collection window is too long: Fiber holds last at most 13 days here");
  }
}

export async function createHoldInvoice(client: HoldCapableClient, input: CreateHoldInvoiceInput) {
  assertWindowFits(input.expirySeconds);
  const result = await client.newInvoice({
    amount: toHexQuantity(input.amountBase),
    currency: input.currency ?? network().currency,
    description: input.description,
    payment_hash: input.paymentHash,
    hash_algorithm: "sha256",
    expiry: toHexQuantity(input.expirySeconds),
    final_expiry_delta: toHexQuantity(finalExpiryFor(input.expirySeconds)),
    ...(input.asset === null ? {} : { udt_type_script: input.asset ?? defaultStable() }),
    allow_trampoline_routing: true,
  });
  return { invoiceAddress: result.invoice_address, paymentHash: input.paymentHash };
}

export async function settleHold(client: HoldCapableClient, paymentHash: string, preimage: string) {
  const current = await client.getInvoice({ payment_hash: paymentHash });
  if (current.status === "Paid") return "Paid" as const;
  if (current.status !== "Received") {
    throw new Error(`Cannot settle ${paymentHash}: invoice is ${current.status}, expected Received`);
  }
  await client.settleInvoice({ payment_hash: paymentHash, payment_preimage: preimage });
  return "Paid" as const;
}

export async function cancelHold(client: HoldCapableClient, paymentHash: string) {
  const current = await client.getInvoice({ payment_hash: paymentHash });
  if (current.status === "Cancelled" || current.status === "Expired") return current.status;
  if (current.status === "Paid") throw new Error(`Cannot cancel ${paymentHash}: already Paid`);
  const result = await client.cancelInvoice({ payment_hash: paymentHash });
  return result.status;
}

export interface PollOptions {
  timeoutMs?: number;
  intervalMs?: number;
  signal?: AbortSignal;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitForInvoice(
  client: HoldCapableClient,
  paymentHash: string,
  targets: InvoiceStatus[],
  opts: PollOptions = {},
): Promise<InvoiceStatus> {
  const deadline = Date.now() + (opts.timeoutMs ?? 60_000);
  for (;;) {
    if (opts.signal?.aborted) throw new Error("aborted");
    const { status } = await client.getInvoice({ payment_hash: paymentHash });
    if (targets.includes(status)) return status;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${targets.join("/")}, last status ${status}`);
    await sleep(opts.intervalMs ?? 1000);
  }
}

/** Pay an invoice and wait until the payment is in flight (held) or finished. */
export async function payAndWaitHeld(
  client: PayCapableClient,
  invoice: string,
  opts: PollOptions & { maxFeeBase?: bigint } = {},
): Promise<{ paymentHash: string; status: PaymentStatus; error?: string }> {
  const sent = await client.sendPayment({
    invoice,
    ...(opts.maxFeeBase !== undefined ? { max_fee_amount: toHexQuantity(opts.maxFeeBase) } : {}),
  });
  const deadline = Date.now() + (opts.timeoutMs ?? 60_000);
  let status = sent.status;
  let error = sent.failed_error;
  while (status === "Created") {
    if (Date.now() > deadline) break;
    await sleep(opts.intervalMs ?? 1000);
    const p = await client.getPayment({ payment_hash: sent.payment_hash });
    status = p.status;
    error = p.failed_error;
  }
  return { paymentHash: sent.payment_hash, status, ...(error ? { error } : {}) };
}
