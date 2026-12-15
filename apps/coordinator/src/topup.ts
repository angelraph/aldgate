// Testnet top-up: a new member can try Aldgate with no faucet and no captcha.
//
// The hub opens a channel to the member's browser node (hub-funded, so the
// member needs no on-chain coins), and once it is ready pays the member a
// small amount of test CKB over Fiber. The member's own node then has a
// balance it can pay shares from, and inbound room to receive a pot.
//
// Testnet only, one top-up per node key, and a daily cap for the whole hub.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { fromHexQuantity, network } from "@aldgate/fiber";
import { rpc } from "./witness.js";

const CKB = 100_000_000n;
/** The channel the hub opens to the member. */
const CHANNEL_BASE = 400n * CKB;
/** What the hub sends over it: enough for a few circle shares. */
const GIFT_BASE = 200n * CKB;
const DAILY_CAP = 40;

const norm = (k: string) => k.toLowerCase().replace(/^0x/, "");
const hex = (n: bigint) => `0x${n.toString(16)}`;

type Ch = { channel_id: string; pubkey: string; local_balance: string; offered_tlc_balance?: string; state: { state_name: string }; funding_udt_type_script: unknown };

export function registerTopup(app: FastifyInstance, hubRpcUrl: string) {
  const given = new Map<string, number>();
  // A channel can take a few minutes to show up in list_channels; never open twice.
  const openedAt = new Map<string, number>();
  let day = new Date().toISOString().slice(0, 10);
  let today = 0;

  const hubChannelTo = async (pubkey: string) => {
    const { channels } = await rpc<{ channels: Ch[] }>(hubRpcUrl, "list_channels", { pubkey: `0x${norm(pubkey)}` });
    const mine = channels.filter((c) => norm(c.pubkey) === norm(pubkey) && c.funding_udt_type_script === null);
    const ready = mine.find((c) => String(c.state.state_name).toUpperCase().includes("READY"));
    const opening = mine.some((c) => { const s = String(c.state.state_name).toUpperCase(); return !s.includes("READY") && !s.includes("CLOSED") && !s.includes("SHUTTING"); });
    return { ready, opening };
  };

  const pubkeyInput = z.object({ pubkey: z.string().regex(/^(0x)?0[23][0-9a-fA-F]{64}$/) });

  // Step 1: open (or find) the hub's channel to this node.
  app.post("/testnet/topup", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    if (network().chain !== "testnet") return reply.status(404).send({ error: "not_found", message: "Top-ups exist on testnet only" });
    const { pubkey } = pubkeyInput.parse(req.body);
    const { ready, opening } = await hubChannelTo(pubkey);
    if (ready) return { status: "ready", channelId: ready.channel_id, giftBase: GIFT_BASE.toString(), alreadyGiven: given.has(norm(pubkey)) };
    if (opening) return { status: "opening" };
    const last = openedAt.get(norm(pubkey));
    if (last && Date.now() - last < 10 * 60_000) return { status: "opening" };
    const d = new Date().toISOString().slice(0, 10);
    if (d !== day) { day = d; today = 0; }
    if (today >= DAILY_CAP) return reply.status(429).send({ error: "cap", message: "Today's test top-ups are used up. Try the Nervos faucet, or come back tomorrow." });
    await rpc(hubRpcUrl, "connect_peer", { pubkey: `0x${norm(pubkey)}` }).catch(() => undefined);
    try {
      await rpc(hubRpcUrl, "open_channel", { pubkey: `0x${norm(pubkey)}`, funding_amount: hex(CHANNEL_BASE), public: true });
    } catch (e) {
      return reply.status(409).send({ error: "not_connected", message: `The hub cannot reach your node yet: connect to the hub first. (${(e as Error).message})` });
    }
    openedAt.set(norm(pubkey), Date.now());
    today++;
    return { status: "opening" };
  });

  // Step 2: the member's node made an invoice; the hub pays it once.
  const payInput = pubkeyInput.extend({ invoice: z.string().min(10).max(2000) });
  app.post("/testnet/topup/pay", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    if (network().chain !== "testnet") return reply.status(404).send({ error: "not_found", message: "Top-ups exist on testnet only" });
    const { pubkey, invoice } = payInput.parse(req.body);
    if (given.has(norm(pubkey))) return reply.status(409).send({ error: "already", message: "This wallet already got its test top-up." });
    const parsed = await rpc<{ invoice: { amount?: string; data: { attrs: Record<string, unknown>[] } } }>(hubRpcUrl, "parse_invoice", { invoice });
    const payee = parsed.invoice.data.attrs.find((a) => "payee_public_key" in a)?.payee_public_key as string | undefined;
    if (!payee || norm(payee) !== norm(pubkey)) return reply.status(400).send({ error: "payee", message: "The invoice must be from your own node." });
    if (parsed.invoice.data.attrs.some((a) => "udt_script" in a)) return reply.status(400).send({ error: "asset", message: "Ask for CKB, not a token." });
    const amount = parsed.invoice.amount ? fromHexQuantity(parsed.invoice.amount) : 0n;
    if (amount <= 0n || amount > GIFT_BASE) return reply.status(400).send({ error: "amount", message: `Ask for at most ${GIFT_BASE / CKB} CKB.` });
    given.set(norm(pubkey), Date.now());
    try {
      const sent = await rpc<{ payment_hash: string; status: string }>(hubRpcUrl, "send_payment", { invoice });
      return { status: sent.status, paymentHash: sent.payment_hash };
    } catch (e) {
      given.delete(norm(pubkey));
      return reply.status(502).send({ error: "payment", message: (e as Error).message });
    }
  });
}
