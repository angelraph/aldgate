// Route hints for payments between members.
//
// Members reach each other through the hub. A channel that opened a few
// minutes ago is not yet known to a browser node's router (gossip takes time),
// so a payment to a new member fails with "no path found". The hub knows its
// own channels, so it can tell the payer the last hop: hub -> payee.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { rpc } from "./witness.js";

type HopHint = { pubkey: string; channel_outpoint: string; fee_rate: string; tlc_expiry_delta: string };
type Ch = { pubkey: string; channel_outpoint: string | null; state: { state_name: string }; enabled?: boolean; tlc_expiry_delta: string; tlc_fee_proportional_millionths: string };

const norm = (k: string) => k.toLowerCase().replace(/^0x/, "");

export function registerRouteHints(app: FastifyInstance, hubRpcUrl: string) {
  let hubPubkey: string | null = null;
  const cache = new Map<string, { at: number; hints: HopHint[] }>();

  const hintsFor = async (payee: string): Promise<HopHint[]> => {
    const key = norm(payee);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 30_000) return hit.hints;
    hubPubkey ??= norm((await rpc<{ pubkey: string }>(hubRpcUrl, "node_info", {})).pubkey);
    if (key === hubPubkey) return [];
    const { channels } = await rpc<{ channels: Ch[] }>(hubRpcUrl, "list_channels", { pubkey: `0x${key}` });
    const hints = channels
      .filter((c) => norm(c.pubkey) === key && c.channel_outpoint && String(c.state.state_name).toUpperCase().includes("READY"))
      .map((c) => ({ pubkey: `0x${hubPubkey}`, channel_outpoint: c.channel_outpoint!, fee_rate: c.tlc_fee_proportional_millionths, tlc_expiry_delta: c.tlc_expiry_delta }));
    cache.set(key, { at: Date.now(), hints });
    return hints;
  };

  app.post("/route/hints", { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { invoice } = z.object({ invoice: z.string().min(10).max(2000) }).parse(req.body);
    const parsed = await rpc<{ invoice: { data: { attrs: Record<string, unknown>[] } } }>(hubRpcUrl, "parse_invoice", { invoice }).catch(() => null);
    if (!parsed) return reply.status(400).send({ error: "invoice", message: "That is not a Fiber invoice." });
    const payee = parsed.invoice.data.attrs.find((a) => "payee_public_key" in a)?.payee_public_key as string | undefined;
    return { hints: payee ? await hintsFor(payee) : [] };
  });
}
