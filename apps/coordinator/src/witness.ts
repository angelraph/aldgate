// Second witness and platform fee node.
//
// HubWitness: before a round counts as complete, the hub node that forwards
// every share is asked which payments it is holding towards the recipient
// (list_channels -> pending_tlcs). The answer is signed with an Ed25519
// attestor key and written to the ledger, so a payer's own agent can check,
// before revealing its preimage, that every share really is locked.
//
// FeeNode: the Aldgate node invoices the platform fee as a hold invoice. The
// coordinator settles those only when the round settles.

import { createPrivateKey, createPublicKey, createHash, sign, verify, type KeyObject } from "node:crypto";
import { createHoldInvoice, cancelHold, settleHold, type HoldCapableClient, type FiberScript } from "@aldgate/fiber";

export interface HeldTlc {
  paymentHash: string;
  amountBase: bigint;
}

export interface HubWitness {
  /** Payments the hub is holding on its channel(s) to this node. */
  heldTowards(nodePubkey: string): Promise<HeldTlc[]>;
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

/** The exact bytes an attestation signature covers. Mirrored in the agent. */
export function attestationMessage(a: Omit<Attestation, "signature" | "attestor">): string {
  return `aldgate-attest-v1|${a.round}|${a.attempt}|${a.recipient.toLowerCase()}|${[...a.paymentHashes].map((h) => h.toLowerCase()).sort().join(",")}|${a.at}`;
}

const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex");

export class Attestor {
  private key: KeyObject;
  readonly publicKeyHex: string;
  constructor(secret: string) {
    const seed = createHash("sha256").update(`aldgate-attestor:${secret}`).digest();
    this.key = createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, seed]), format: "der", type: "pkcs8" });
    const spki = createPublicKey(this.key).export({ format: "der", type: "spki" });
    this.publicKeyHex = spki.subarray(spki.length - 32).toString("hex");
  }
  sign(a: Omit<Attestation, "signature" | "attestor">): Attestation {
    const signature = sign(null, Buffer.from(attestationMessage(a)), this.key).toString("hex");
    return { ...a, attestor: this.publicKeyHex, signature };
  }
}

export function verifyAttestation(a: Attestation): boolean {
  const spki = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(a.attestor, "hex")]);
  const pub = createPublicKey({ key: spki, format: "der", type: "spki" });
  return verify(null, Buffer.from(attestationMessage(a)), pub, Buffer.from(a.signature, "hex"));
}

export async function rpc<T>(url: string, method: string, params: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [params] }),
  });
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error || body.result === undefined) throw new Error(body.error?.message ?? `${method} failed`);
  return body.result;
}

/** Reads the hub's channels. Only TLCs the hub offered (outbound) count. */
export function hubWitness(url: string): HubWitness {
  return {
    async heldTowards(nodePubkey) {
      const want = nodePubkey.toLowerCase().replace(/^0x/, "");
      const res = await rpc<{ channels: { pubkey: string; pending_tlcs?: Record<string, unknown>[] }[] }>(url, "list_channels", {});
      const out: HeldTlc[] = [];
      for (const ch of res.channels) {
        if (ch.pubkey.toLowerCase().replace(/^0x/, "") !== want) continue;
        for (const t of ch.pending_tlcs ?? []) {
          const hash = String(t.payment_hash ?? "");
          if (!hash) continue;
          const status = JSON.stringify(t.status ?? "");
          if (/Inbound|Received/i.test(status) && !/Outbound|Offered/i.test(status)) continue;
          out.push({ paymentHash: hash.toLowerCase(), amountBase: BigInt(String(t.amount ?? "0x0")) });
        }
      }
      return out;
    },
  };
}

export interface FeeNode {
  pubkey: string;
  invoice(input: { paymentHash: string; amountBase: bigint; expirySeconds: number; description: string }): Promise<string>;
  status(paymentHash: string): Promise<string>;
  settle(paymentHash: string, preimage: string): Promise<void>;
  cancel(paymentHash: string): Promise<void>;
}

/** The Aldgate node (the hub in the demo) as fee collector, over its RPC. */
export async function rpcFeeNode(url: string, asset: FiberScript | null): Promise<FeeNode> {
  const info = await rpc<{ node_id?: string; pubkey?: string }>(url, "node_info", {});
  const client: HoldCapableClient = {
    newInvoice: (p) => rpc(url, "new_invoice", p),
    getInvoice: (p) => rpc(url, "get_invoice", p),
    settleInvoice: async (p) => { await rpc(url, "settle_invoice", p); },
    cancelInvoice: (p) => rpc(url, "cancel_invoice", p),
  };
  return {
    pubkey: String(info.pubkey ?? info.node_id ?? ""),
    async invoice(i) {
      const r = await createHoldInvoice(client, { ...i, paymentHash: i.paymentHash as `0x${string}`, asset });
      return r.invoiceAddress;
    },
    async status(h) {
      return (await client.getInvoice({ payment_hash: h })).status;
    },
    async settle(h, p) {
      await settleHold(client, h, p);
    },
    async cancel(h) {
      await cancelHold(client, h);
    },
  };
}
