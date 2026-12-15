// Money units used across Aldgate.
//
// Fiber passes UDT amounts as raw base units and never applies display
// decimals. Testnet RUSD has 8 decimals, so 1 RUSD = 100_000_000 base units.
// Everything inside Aldgate is stored as bigint base units to avoid float drift.

export const RUSD_DECIMALS = 8;
export const RUSD_UNIT = 10n ** BigInt(RUSD_DECIMALS);

/** Parse a human RUSD amount like "12.5" into base units. Rejects more than 8 decimals. */
export function rusdToBase(amount: string): bigint {
  const trimmed = amount.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Not a valid RUSD amount: "${amount}"`);
  }
  const [whole = "0", frac = ""] = trimmed.split(".");
  if (frac.length > RUSD_DECIMALS) {
    throw new Error(`RUSD has ${RUSD_DECIMALS} decimals, got ${frac.length}`);
  }
  return BigInt(whole) * RUSD_UNIT + BigInt(frac.padEnd(RUSD_DECIMALS, "0"));
}

/** Format base units as a human RUSD string, trimming trailing zeros. */
export function baseToRusd(base: bigint): string {
  const negative = base < 0n;
  const abs = negative ? -base : base;
  const whole = abs / RUSD_UNIT;
  const frac = (abs % RUSD_UNIT).toString().padStart(RUSD_DECIMALS, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/** Fiber RPC wants hex quantities like "0x5f5e100". */
export function toHexQuantity(value: bigint | number): `0x${string}` {
  const v = BigInt(value);
  if (v < 0n) throw new Error("Hex quantities cannot be negative");
  return `0x${v.toString(16)}`;
}

export function fromHexQuantity(hex: string): bigint {
  if (!/^0x[0-9a-fA-F]+$/.test(hex)) throw new Error(`Not a hex quantity: ${hex}`);
  return BigInt(hex);
}

/**
 * Display rate for Rupiah. On testnet RUSD is a test token, so this is a fixed
 * reference rate shown with a "kurs referensi" label in the UI, never a live quote.
 */
export const REFERENCE_IDR_PER_RUSD = 16_500n;

/** One whole token in base units, for a token with this many decimals (CKB and RUSD 8, USDI 6). */
export function unitFor(decimals: number): bigint {
  return 10n ** BigInt(decimals);
}

/** Base units to whole Rupiah, rounded down. */
export function baseToIdr(base: bigint, idrPerRusd: bigint = REFERENCE_IDR_PER_RUSD, unit: bigint = RUSD_UNIT): bigint {
  return (base * idrPerRusd) / unit;
}

/** Whole Rupiah to base units, rounded up so a member never underpays their share. */
export function idrToBase(idr: bigint, idrPerRusd: bigint = REFERENCE_IDR_PER_RUSD, unit: bigint = RUSD_UNIT): bigint {
  const numerator = idr * unit;
  return (numerator + idrPerRusd - 1n) / idrPerRusd;
}

export function formatIdr(idr: bigint): string {
  const digits = idr.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `Rp${digits}`;
}
