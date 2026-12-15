// Preimage and hash helpers built on WebCrypto, so the same code runs in the
// browser, in Node 20+ and in the coordinator.

export type Hex32 = `0x${string}`;

export function bytesToHex(bytes: Uint8Array): `0x${string}` {
  let out = "0x";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out as `0x${string}`;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error(`Invalid hex: ${hex}`);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return new Uint8Array(digest);
}

export async function sha256Hex(bytes: Uint8Array): Promise<Hex32> {
  return bytesToHex(await sha256(bytes));
}

/** A fresh 32-byte preimage and its sha256 payment hash. */
export async function newPreimage(): Promise<{ preimage: Hex32; paymentHash: Hex32 }> {
  const preimage = globalThis.crypto.getRandomValues(new Uint8Array(32));
  return { preimage: bytesToHex(preimage), paymentHash: await sha256Hex(preimage) };
}

/** True when sha256(preimage) equals the payment hash. */
export async function preimageMatches(preimage: string, paymentHash: string): Promise<boolean> {
  const computed = await sha256Hex(hexToBytes(preimage));
  return computed.toLowerCase() === paymentHash.toLowerCase();
}
