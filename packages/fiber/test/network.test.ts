import { afterEach, describe, expect, it } from "vitest";
import { assetInfo, network, parseChain, setChain, txUrl } from "../src/network.ts";
import { createHoldInvoice, type HoldCapableClient } from "../src/hold.ts";
import { idrToBase, unitFor } from "../src/units.ts";

const fakeClient = () => {
  const calls: Record<string, unknown>[] = [];
  const client = {
    async newInvoice(p: Record<string, unknown>) {
      calls.push(p);
      return { invoice_address: "fib...", invoice: {} };
    },
  } as unknown as HoldCapableClient;
  return { client, calls };
};

describe("network", () => {
  afterEach(() => setChain("testnet"));

  it("defaults to testnet and parses unknown values as testnet", () => {
    expect(parseChain(undefined)).toBe("testnet");
    expect(parseChain("nonsense")).toBe("testnet");
    expect(parseChain("mainnet")).toBe("mainnet");
  });

  it("knows the stablecoin of each network", () => {
    expect(assetInfo("rusd", "testnet").decimals).toBe(8);
    expect(assetInfo("usdi", "mainnet").decimals).toBe(6);
    expect(() => assetInfo("usdi", "testnet")).toThrow(/not available on testnet/);
    expect(() => assetInfo("rusd", "mainnet")).toThrow(/not available on mainnet/);
  });

  it("invoices in the mainnet currency and USDI after the switch", async () => {
    setChain("mainnet");
    expect(network().currency).toBe("Fibb");
    const { client, calls } = fakeClient();
    await createHoldInvoice(client, { amountBase: 1n, paymentHash: `0x${"a".repeat(64)}`, expirySeconds: 3600, description: "t" });
    expect(calls[0]!.currency).toBe("Fibb");
    expect(calls[0]!.udt_type_script).toEqual(assetInfo("usdi").script);
    expect(txUrl("0xab")).toBe("https://explorer.nervos.org/transaction/0xab");
  });

  it("prices a Rupiah share with the token's own decimals", () => {
    // Rp16.500 at the reference rate is exactly one token.
    expect(idrToBase(16_500n, undefined, unitFor(6))).toBe(1_000_000n);
    expect(idrToBase(16_500n)).toBe(100_000_000n);
  });
});
