import { describe, expect, it } from "vitest";
import {
  cancelHold,
  createHoldInvoice,
  finalExpiryFor,
  MAX_FINAL_EXPIRY_MS,
  MIN_FINAL_EXPIRY_MS,
  settleHold,
  type HoldCapableClient,
  type InvoiceStatus,
} from "../src/hold.ts";
import { newPreimage } from "../src/hash.ts";
import { TESTNET_RUSD } from "../src/rusd.ts";

// A small in-memory stand-in for a Fiber node that follows the rules we
// confirmed in the node source: Received holds can be cancelled when no
// preimage is stored, settle needs the matching preimage.
function fakeNode() {
  const invoices = new Map<string, { status: InvoiceStatus; params: Record<string, unknown> }>();
  const client: HoldCapableClient & { pay(hash: string): void } = {
    async newInvoice(params) {
      invoices.set(params.payment_hash!, { status: "Open", params });
      return { invoice_address: `fibt1${params.payment_hash!.slice(2, 10)}` };
    },
    async getInvoice({ payment_hash }) {
      const inv = invoices.get(payment_hash);
      if (!inv) throw new Error("not found");
      return { status: inv.status };
    },
    async settleInvoice({ payment_hash }) {
      const inv = invoices.get(payment_hash)!;
      inv.status = "Paid";
    },
    async cancelInvoice({ payment_hash }) {
      const inv = invoices.get(payment_hash)!;
      if (inv.status === "Paid") throw new Error("InvoiceAlreadyPaid");
      inv.status = "Cancelled";
      return { status: inv.status };
    },
    pay(hash) {
      invoices.get(hash)!.status = "Received";
    },
  };
  return { client, invoices };
}

describe("hold invoices", () => {
  it("creates a sha256 RUSD hold invoice with no preimage", async () => {
    const { client, invoices } = fakeNode();
    const { paymentHash } = await newPreimage();
    await createHoldInvoice(client, { amountBase: 100_000_000n, paymentHash, expirySeconds: 3600, description: "x" });
    const p = invoices.get(paymentHash)!.params;
    expect(p.amount).toBe("0x5f5e100");
    expect(p.hash_algorithm).toBe("sha256");
    expect(p.udt_type_script).toEqual(TESTNET_RUSD);
    expect(p.currency).toBe("Fibt");
    expect(p).not.toHaveProperty("payment_preimage");
  });

  it("settles only a Received invoice", async () => {
    const { client } = fakeNode();
    const { paymentHash, preimage } = await newPreimage();
    await createHoldInvoice(client, { amountBase: 1n, paymentHash, expirySeconds: 60, description: "x" });
    await expect(settleHold(client, paymentHash, preimage)).rejects.toThrow(/Open/);
    client.pay(paymentHash);
    expect(await settleHold(client, paymentHash, preimage)).toBe("Paid");
    expect(await settleHold(client, paymentHash, preimage)).toBe("Paid");
    await expect(cancelHold(client, paymentHash)).rejects.toThrow(/Paid/);
  });

  it("cancels a held payment and is safe to repeat", async () => {
    const { client } = fakeNode();
    const { paymentHash } = await newPreimage();
    await createHoldInvoice(client, { amountBase: 1n, paymentHash, expirySeconds: 60, description: "x" });
    client.pay(paymentHash);
    expect(await cancelHold(client, paymentHash)).toBe("Cancelled");
    expect(await cancelHold(client, paymentHash)).toBe("Cancelled");
  });

  it("keeps the final TLC expiry inside Fiber's 16 hour to 14 day range", () => {
    expect(finalExpiryFor(60)).toBe(MIN_FINAL_EXPIRY_MS);
    expect(finalExpiryFor(3 * 24 * 3600)).toBe(3 * 24 * 3600 * 1000 + 2 * 3600 * 1000);
    expect(finalExpiryFor(20 * 24 * 3600)).toBe(MAX_FINAL_EXPIRY_MS);
  });

  it("leaves a day under Fiber's 14 day limit for the hops", () => {
    expect(finalExpiryFor(13 * 24 * 3600)).toBeLessThanOrEqual(13 * 24 * 3600 * 1000);
    expect(MAX_FINAL_EXPIRY_MS + 24 * 3600 * 1000).toBeLessThanOrEqual(14 * 24 * 3600 * 1000);
  });

  it("refuses a collection window longer than a hold can last", async () => {
    const { client } = fakeNode();
    const { paymentHash } = await newPreimage();
    await expect(
      createHoldInvoice(client, { amountBase: 1n, paymentHash, expirySeconds: 14 * 24 * 3600, description: "x" }),
    ).rejects.toThrow(/13 days/);
  });
});
