// One channel open at a time at the hub.
//
// The hub funds its side of a new channel from its on-chain cells. When two
// members open at the same moment, both funding transactions reach for the same
// cell and the second fails with "capacity not enough", leaving that member
// waiting for nothing. So opens take turns: a member asks for the slot, opens,
// and the next member gets it once the hub has no other channel still being
// funded (or after a few minutes, so a member who walked away cannot block it).

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { rpc } from "./witness.js";

const SLOT_MS = 3 * 60_000;
const norm = (k: string) => k.toLowerCase().replace(/^0x/, "");

type Ch = { pubkey: string; created_at?: string; state: { state_name: string } };

export function hubOpenQueue(hubRpcUrl: string) {
  let holder: { pubkey: string; at: number } | null = null;
  const waiting = new Map<string, number>(); // pubkey -> last ask, to show a place in line

  /** Channels the hub is still funding, with anyone but `pubkey`. */
  const busyWithOthers = async (pubkey: string) => {
    const { channels } = await rpc<{ channels: Ch[] }>(hubRpcUrl, "list_channels", {}).catch(() => ({ channels: [] as Ch[] }));
    // Only a recent open counts: a channel left half-open hours ago (a peer that
    // vanished mid-negotiation) must never block the line for everyone.
    const recent = Date.now() - SLOT_MS;
    return channels.some((c) => {
      const s = String(c.state.state_name).toUpperCase();
      const created = c.created_at ? Number(BigInt(c.created_at)) : 0;
      return norm(c.pubkey) !== pubkey && created > recent && !s.includes("READY") && !s.includes("CLOS") && !s.includes("SHUTDOWN");
    });
  };

  /** Ask for the slot. Granted means: open your channel now. */
  async function ask(pubkeyIn: string): Promise<{ granted: true } | { granted: false; ahead: number }> {
    const pubkey = norm(pubkeyIn);
    const now = Date.now();
    for (const [k, t] of waiting) if (now - t > 30_000) waiting.delete(k);
    if (holder && now - holder.at > SLOT_MS) holder = null;
    if (holder && holder.pubkey !== pubkey) {
      // The holder's channel may already be funded: free the slot early.
      if (!(await busyWithOthers(pubkey))) holder = null;
    }
    if (!holder || holder.pubkey === pubkey) {
      if (holder?.pubkey !== pubkey && (await busyWithOthers(pubkey))) {
        waiting.set(pubkey, now);
        return { granted: false, ahead: 1 };
      }
      holder = { pubkey, at: holder?.pubkey === pubkey ? holder.at : now };
      waiting.delete(pubkey);
      return { granted: true };
    }
    waiting.set(pubkey, now);
    return { granted: false, ahead: Math.max(1, [...waiting.keys()].indexOf(pubkey) + 1) };
  }

  return { ask };
}

export type HubOpenQueue = ReturnType<typeof hubOpenQueue>;

// A channel open that never finished its funding negotiation (the member closed
// the tab, lost signal, or the browser slept) keeps the hub's coins reserved for
// it, and while it does every other open fails with "capacity not enough". Fiber
// lets a channel be abandoned before its funding transaction is signed, so do
// that once it has sat for a few minutes. Nothing was sent on chain yet, so
// nobody loses anything; the member can simply open again.
const STUCK_STATES = ["NEGOTIATINGFUNDING", "COLLABORATINGFUNDINGTX"];
const STUCK_MS = 6 * 60_000;

export function sweepStuckOpens(hubRpcUrl: string, log: (msg: string) => void) {
  const sweep = async () => {
    const { channels } = await rpc<{ channels: (Ch & { channel_id: string })[] }>(hubRpcUrl, "list_channels", {}).catch(() => ({ channels: [] as (Ch & { channel_id: string })[] }));
    const now = Date.now();
    for (const c of channels) {
      const s = String(c.state.state_name).toUpperCase();
      const created = c.created_at ? Number(BigInt(c.created_at)) : 0;
      if (!STUCK_STATES.includes(s) || !created || now - created < STUCK_MS) continue;
      await rpc(hubRpcUrl, "abandon_channel", { channel_id: c.channel_id })
        .then(() => log(`abandoned stuck channel open ${c.channel_id} (${s}, ${Math.round((now - created) / 60_000)} min)`))
        .catch((e) => log(`could not abandon ${c.channel_id}: ${(e as Error).message}`));
    }
  };
  const t = setInterval(() => void sweep(), 60_000);
  t.unref?.();
  void sweep();
  return () => clearInterval(t);
}

export function registerHubQueue(app: FastifyInstance, queue: HubOpenQueue) {
  const input = z.object({ pubkey: z.string().regex(/^(0x)?0[23][0-9a-fA-F]{64}$/) });
  // Wallets poll this every few seconds while they wait their turn.
  app.post("/hub/open-slot", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req) => queue.ask(input.parse(req.body).pubkey));
}
