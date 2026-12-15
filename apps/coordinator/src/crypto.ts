// Small crypto helpers for the coordinator.
// - Preimages and the kocok seed are encrypted at rest with AES-256-GCM. The key
//   comes from COORDINATOR_SECRET. A database leak alone gives no preimages.
// - Member tokens and phone numbers are stored only as salted SHA-256 hashes.

import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

export class Vault {
  private key: Buffer;
  constructor(secret: string) {
    if (!secret || secret.length < 16) throw new Error("COORDINATOR_SECRET must be at least 16 characters");
    this.key = createHash("sha256").update(`aldgate-vault:${secret}`).digest();
  }

  seal(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return `v1.${iv.toString("base64url")}.${enc.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}`;
  }

  open(sealed: string): string {
    const [v, iv, enc, tag] = sealed.split(".");
    if (v !== "v1" || !iv || !enc || !tag) throw new Error("Unknown sealed format");
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(enc, "base64url")), decipher.final()]).toString("utf8");
  }

  hash(kind: string, value: string): string {
    return createHash("sha256").update(`${kind}:${this.key.toString("hex")}:${value}`).digest("hex");
  }

  hashMatches(kind: string, value: string, stored: string): boolean {
    const a = Buffer.from(this.hash(kind, value), "hex");
    const b = Buffer.from(stored, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(10).toString("base64url")}`;
}

export function newToken(): string {
  return randomBytes(24).toString("base64url");
}

/** Short, readable invite code without look-alike characters. */
export function newInviteCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

/** Normalise an Indonesian (or any) phone number and mask it for display. */
export function normalisePhone(raw: string): { e164: string; masked: string } {
  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("08")) digits = `+62${digits.slice(1)}`;
  if (digits.startsWith("62")) digits = `+${digits}`;
  if (!digits.startsWith("+")) digits = `+${digits}`;
  if (!/^\+\d{8,15}$/.test(digits)) throw new Error("Phone number looks wrong");
  const masked = `${digits.slice(0, 6)}****${digits.slice(-4)}`;
  return { e164: digits, masked };
}

export function sha256hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}
