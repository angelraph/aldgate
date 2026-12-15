import { describe, expect, it } from "vitest";
import {
  baseToIdr,
  baseToRusd,
  formatIdr,
  fromHexQuantity,
  idrToBase,
  rusdToBase,
  toHexQuantity,
} from "../src/units.js";

describe("RUSD units", () => {
  it("matches the Fiber guide: 1 RUSD is 0x5f5e100 and 20 RUSD is 0x77359400", () => {
    expect(toHexQuantity(rusdToBase("1"))).toBe("0x5f5e100");
    expect(toHexQuantity(rusdToBase("20"))).toBe("0x77359400");
  });

  it("round trips fractional amounts", () => {
    expect(rusdToBase("12.5")).toBe(1_250_000_000n);
    expect(baseToRusd(1_250_000_000n)).toBe("12.5");
    expect(baseToRusd(1n)).toBe("0.00000001");
    expect(baseToRusd(0n)).toBe("0");
  });

  it("rejects bad input and too many decimals", () => {
    expect(() => rusdToBase("1.123456789")).toThrow();
    expect(() => rusdToBase("-1")).toThrow();
    expect(() => rusdToBase("abc")).toThrow();
    expect(() => toHexQuantity(-1n)).toThrow();
    expect(() => fromHexQuantity("12")).toThrow();
  });

  it("parses hex quantities back", () => {
    expect(fromHexQuantity("0x77359400")).toBe(2_000_000_000n);
  });
});

describe("Rupiah display", () => {
  it("never lets a member underpay when converting from Rupiah", () => {
    const base = idrToBase(100_000n);
    expect(baseToIdr(base)).toBeGreaterThanOrEqual(100_000n);
  });

  it("formats with Indonesian thousands separators", () => {
    expect(formatIdr(1_250_000n)).toBe("Rp1.250.000");
    expect(formatIdr(500n)).toBe("Rp500");
  });
});
