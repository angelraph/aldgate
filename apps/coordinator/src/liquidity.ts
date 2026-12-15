// Just-in-time inbound ("jalur disiapkan").
//
// A recipient can only receive the pot if the hub's side of their channel holds
// at least that much. A new member usually has a channel they funded
// themselves, so everything sits on their side and nothing can flow in. When a
// round opens, the coordinator asks the hub how much it can push towards the
// recipient. If that is short, the hub opens a channel to the recipient,
// funded by the hub, sized to the pot plus a margin. Payers keep retrying
// until the channel is ready, all inside the collection window.

import type { FiberScript } from "@aldgate/fiber";
import { rpc } from "./witness.js";

export interface InboundState {
  /** What the hub can send to this node right now over ready channels. */
  readyBase: bigint;
  /** A hub-funded channel to this node is still opening. */
  opening: boolean;
}

export interface LiquidityProvider {
  inbound(nodePubkey: string): Promise<InboundState>;
  /** Open a hub-funded channel to the node. Returns the temporary channel id. */
  open(nodePubkey: string, amountBase: bigint): Promise<{ channel: string; fundedBase: bigint }>;
}

const norm = (k: string) => k.toLowerCase().replace(/^0x/, "");
const hex = (n: bigint) => "0x" + n.toString(16);

type Ch = { pubkey: string; local_balance: string; offered_tlc_balance?: string; state: { state_name: string }; funding_udt_type_script: { args: string } | null };

export function hubLiquidity(url: string, asset: FiberScript | null, opts: { minChannelBase?: bigint } = {}): LiquidityProvider {
  const sameAsset = (c: Ch) => (asset ? c.funding_udt_type_script?.args === asset.args : c.funding_udt_type_script === null);
  return {
    async inbound(nodePubkey) {
      const want = norm(nodePubkey);
      const { channels } = await rpc<{ channels: Ch[] }>(url, "list_channels", { include_closed: false });
      let readyBase = 0n;
      let opening = false;
      for (const c of channels) {
        if (norm(c.pubkey) !== want || !sameAsset(c)) continue;
        const state = String(c.state.state_name).toUpperCase();
        if (state.includes("READY")) readyBase += BigInt(c.local_balance) - BigInt(c.offered_tlc_balance ?? "0x0");
        else if (!state.includes("CLOSED") && !state.includes("SHUTTING")) opening = true;
      }
      return { readyBase, opening };
    },
    async open(nodePubkey, amountBase) {
      // CKB channels need room for the cell's own capacity, so never go below
      // the configured floor (default 200 CKB).
      const floor = opts.minChannelBase ?? 200_00000000n;
      const amount = amountBase > floor || asset ? amountBase : floor;
      await rpc(url, "connect_peer", { pubkey: nodePubkey }).catch(() => undefined);
      const r = await rpc<{ temporary_channel_id: string }>(url, "open_channel", {
        pubkey: nodePubkey,
        funding_amount: hex(amount),
        public: true,
        ...(asset ? { funding_udt_type_script: asset } : {}),
      });
      return { channel: r.temporary_channel_id, fundedBase: amount };
    },
  };
}
