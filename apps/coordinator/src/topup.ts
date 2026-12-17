// Testnet top-up: a new member can try Aldgate with no faucet and no captcha.
//
// Accepting a channel costs the member about 99 CKB of reserve on chain, so a
// small faucet first sends the new wallet 200 test CKB (see faucet.ts). Then
// the hub opens a channel to the browser node, and once it is ready pays a
// small amount of test CKB over Fiber. The member's own node then has a
// balance it can pay shares from, and inbound room to receive a pot.
//
// Testnet only, one top-up per node key, and a daily cap for the whole hub.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { fromHexQuantity, network } from "@aldgate/fiber";
import { rpc } from "./witness.js";
import { Faucet } from "./faucet.js";
import type { HubOpenQueue } from "./hubQueue.js";

const CKB = 100_000_000n;
/** The channel the hub opens to the member. */
const CHANNEL_BASE = 400n * CKB;
/** What the hub sends over it: enough for a few circle shares. */
const GIFT_BASE = 200n * CKB;
// Each new wallet can use two slots (reserve on chain, then the gift). The faucet balance is the real limit.
const DAILY_CAP = Number(process.env.TOPUP_DAILY_CAP ?? 100);

const norm = (k: string) => k.toLowerCase().replace(/^0x/, "");
const hex = (n: bigint) => `0x${n.toString(16)}`;

type Ch = { channel_id: string; pubkey: string; local_balance: string; offered_tlc_balance?: string; state: { state_name: string }; funding_udt_type_script: unknown };

const SECP_TESTNET = "0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8";
/** On-chain CKB a new wallet gets, so it can put in its channel reserve (about 99 CKB). */
const RESERVE_CKB = 200;

export function registerTopup(app: FastifyInstance, hubRpcUrl: string, dataDir = "./data", queue?: HubOpenQueue) {
  const faucet = new Faucet(dataDir);
  const funded = new Map<string, string>();
  const given = new Map<string, number>();
  // A channel can take a few minutes to show up in list_channels; never open twice.
  const openedAt = new Map<string, number>();
  let day = new Date().toISOString().slice(0, 10);
  let today = 0;

  let hubLock: { code_hash: string; hash_type: string; args: string } | null = null;
  const hubBalance = async (): Promise<bigint | null> => {
    try {
      if (!hubLock) {
        // node_info takes no params, so call it directly rather than through rpc()
        const r = await fetch(hubRpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "node_info", params: [] }) });
        hubLock = ((await r.json()) as { result: { default_funding_lock_script: NonNullable<typeof hubLock> } }).result.default_funding_lock_script;
      }
      return await faucet.client.getBalance([{ codeHash: hubLock.code_hash, hashType: hubLock.hash_type as "type", args: hubLock.args }]);
    } catch {
      return null; // unknown: do not block the top-up on a failed lookup
    }
  };
  const hubChannelTo = async (pubkey: string) => {
    const { channels } = await rpc<{ channels: Ch[] }>(hubRpcUrl, "list_channels", { pubkey: `0x${norm(pubkey)}` });
    const mine = channels.filter((c) => norm(c.pubkey) === norm(pubkey) && c.funding_udt_type_script === null);
    const ready = mine.find((c) => String(c.state.state_name).toUpperCase().includes("READY"));
    const opening = mine.some((c) => { const s = String(c.state.state_name).toUpperCase(); return !s.includes("READY") && !s.includes("CLOSED") && !s.includes("SHUTTING"); });
    return { ready, opening };
  };

  const pubkeyInput = z.object({ pubkey: z.string().regex(/^(0x)?0[23][0-9a-fA-F]{64}$/) });
  const lockInput = z.object({ code_hash: z.literal(SECP_TESTNET), hash_type: z.literal("type"), args: z.string().regex(/^0x[0-9a-fA-F]{40}$/) });

  app.get("/testnet/faucet", async () => ({ address: await faucet.address(), balanceCkb: Number((await faucet.balance()) / CKB) }));

  // Step 1: open (or find) the hub's channel to this node.
  // Wallets poll this every 5 s while a channel opens; several people behind one
  // office or campus IP must not lock each other out.
  app.post("/testnet/topup", { config: { rateLimit: { max: 90, timeWindow: "1 minute" } } }, async (req, reply) => {
    if (network().chain !== "testnet") return reply.status(404).send({ error: "not_found", message: "Top-ups exist on testnet only" });
    const { pubkey, lock } = pubkeyInput.extend({ lock: lockInput.optional() }).parse(req.body);
    const { ready, opening } = await hubChannelTo(pubkey);
    if (ready) return { status: "ready", channelId: ready.channel_id, giftBase: GIFT_BASE.toString(), alreadyGiven: given.has(norm(pubkey)) };
    if (opening) return { status: "opening" };
    // Accepting a channel needs about 99 CKB on chain from the wallet itself.
    const sent = funded.get(norm(pubkey));
    if (sent) {
      if (!(await faucet.committed(sent))) return { status: "funding", txHash: sent };
    } else if (lock) {
      const have = await faucet.client.getBalance([{ codeHash: lock.code_hash, hashType: "type", args: lock.args }]).catch(() => 0n);
      if (have < 150n * CKB) {
        const d0 = new Date().toISOString().slice(0, 10);
        if (d0 !== day) { day = d0; today = 0; }
        if (today >= DAILY_CAP) return reply.status(429).send({ error: "cap", message: "Today's test top-ups are used up. Try the Nervos faucet, or come back tomorrow." });
        try {
          const hash = await faucet.send(lock, RESERVE_CKB);
          funded.set(norm(pubkey), hash);
          today++;
          return { status: "funding", txHash: hash };
        } catch (e) {
          return reply.status(503).send({ error: "faucet", message: `The test faucet is empty right now. (${(e as Error).message})` });
        }
      }
    }
    const last = openedAt.get(norm(pubkey));
    if (last && Date.now() - last < 3 * 60_000) {
      // An open that left no channel after 100 s went into a dead session (the
      // browser slept or reloaded). Drop it so the browser's reconnect is fresh.
      if (Date.now() - last > 100_000) {
        await rpc(hubRpcUrl, "disconnect_peer", { pubkey: `0x${norm(pubkey)}` }).catch(() => undefined);
        openedAt.delete(norm(pubkey)); // the next poll, after the browser reconnects, opens again
      }
      return { status: "opening" };
    }
    const d = new Date().toISOString().slice(0, 10);
    if (d !== day) { day = d; today = 0; }
    if (today >= DAILY_CAP) return reply.status(429).send({ error: "cap", message: "Today's test top-ups are used up. Try the Nervos faucet, or come back tomorrow." });
    // A hub without enough CKB on chain fails the open in the background and the
    // member would wait for nothing: say so at once.
    const hubFree = await hubBalance();
    if (hubFree !== null && hubFree < CHANNEL_BASE + 2n * CKB) {
      app.log.error({ hubFree: String(hubFree) }, "testnet hub is low on CKB");
      return reply.status(503).send({ error: "hub_empty", message: "The Aldgate hub is out of test CKB right now. Please try again a little later." });
    }
    // Opens take turns, so two members at once do not both reach for the same hub cell.
    if (queue) {
      const slot = await queue.ask(pubkey);
      if (!slot.granted) return { status: "queued", ahead: slot.ahead };
    }
    await rpc(hubRpcUrl, "connect_peer", { pubkey: `0x${norm(pubkey)}` }).catch(() => undefined);
    try {
      await rpc(hubRpcUrl, "open_channel", { pubkey: `0x${norm(pubkey)}`, funding_amount: hex(CHANNEL_BASE), public: true });
    } catch (e) {
      return reply.status(409).send({ error: "not_connected", message: `The hub cannot reach your node yet: connect to the hub first. (${(e as Error).message})` });
    }
    openedAt.set(norm(pubkey), Date.now());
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
      // A channel that just opened needs a little time before the hub's
      // router sees it; keep trying for a minute instead of failing the member.
      for (let attempt = 0; ; attempt++) {
        try {
          const sent = await rpc<{ payment_hash: string; status: string }>(hubRpcUrl, "send_payment", { invoice });
          return { status: sent.status, paymentHash: sent.payment_hash };
        } catch (e) {
          if (attempt >= 12 || !/path|route/i.test((e as Error).message)) throw e;
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    } catch (e) {
      given.delete(norm(pubkey));
      return reply.status(502).send({ error: "payment", message: (e as Error).message });
    }
  });
}
