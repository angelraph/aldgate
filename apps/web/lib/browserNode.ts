"use client";

// The member's own Fiber node, running in this browser tab (fiber-js WASM via
// @fiber-pay/sdk). One node per tab, shared by every screen: the wallet page
// starts it, the circle screens pay and settle with it. It keeps running while
// the member moves between pages and stops when the tab closes.
//
// Keys are unlocked with a passkey (WebAuthn PRF) or, where the browser has no
// PRF, a local password. Nothing leaves the browser except Fiber peer traffic.

import { useSyncExternalStore } from "react";
import { saveNodeKey, API } from "./app";

type Sdk = typeof import("@fiber-pay/sdk/browser");
export type BrowserNode = InstanceType<Sdk["FiberBrowserNode"]>;
export type NodeInfo = Awaited<ReturnType<BrowserNode["nodeInfo"]>>;

export const WALLET_ID = "aldgate-wallet";
export { CHAIN } from "./chain";
import { CHAIN } from "./chain";

/** What the Aldgate server says about its network: the hub to open a channel with, and the asset. */
export type NetworkInfo = {
  chain: "testnet" | "mainnet";
  currency: string;
  asset: { name: string; symbol: string; decimals: number; script: { code_hash: `0x${string}`; hash_type: "type" | "data" | "data1" | "data2"; args: `0x${string}` } | null };
  hubWss: string | null;
  hubPubkey: string | null;
  explorer: string;
};

type State = {
  phase: "idle" | "starting" | "running" | "error";
  info: NodeInfo | null;
  error: string;
};

let state: State = { phase: "idle", info: null, error: "" };
let node: BrowserNode | null = null;
let sdk: Sdk | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function loadSdk(): Promise<Sdk> {
  if (sdk) return Promise.resolve(sdk);
  return import("@fiber-pay/sdk/browser").then((m) => (sdk = m));
}

export function currentNode(): BrowserNode | null {
  return state.phase === "running" ? node : null;
}

export function sdkNow(): Sdk | null {
  return sdk;
}

/** Start (or unlock) this browser's node. Safe to call twice. */
let starting: Promise<NodeInfo> | null = null;

export function startNode(opts: { password?: string; usePassword: boolean; lang?: string }): Promise<NodeInfo> {
  if (node && state.phase === "running" && state.info) return Promise.resolve(state.info);
  // One start at a time; a second tap waits for the first.
  starting ??= withTimeout(startOnce(opts), 90_000, opts.lang === "en"
    ? "The node did not start. Close other Aldgate tabs, reload this page, and try again."
    : "Node tidak menyala. Tutup tab Aldgate lain, muat ulang halaman ini, lalu coba lagi.")
    .catch((e) => { set({ phase: "idle", error: (e as Error).message }); throw e; })
    .finally(() => { starting = null; });
  return starting;
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

async function startOnce(opts: { password?: string; usePassword: boolean; lang?: string }): Promise<NodeInfo> {
  set({ phase: "starting", error: "" });
  const m = await loadSdk();
  {
    let credential;
    if (opts.usePassword) {
      if (!opts.password || opts.password.length < 8) throw new Error(opts.lang === "en" ? "Use at least 8 characters." : "Pakai minimal 8 karakter.");
      credential = new m.PasswordCredentialProvider(WALLET_ID);
    } else {
      const pk = new m.PasskeyCredentialProvider(WALLET_ID);
      if (!pk.isConfigured()) await pk.register("Aldgate");
      credential = pk;
    }
    const n = new m.FiberBrowserNode({ network: CHAIN, credential, nodeConfig: { logLevel: localStorage.getItem("aldgate:debug") ? "info" : "error" } });
    const info = await n.start(opts.usePassword ? { password: opts.password } : {});
    node = n;
    if (process.env.NODE_ENV !== "production") (window as unknown as { __aldgateNode: unknown }).__aldgateNode = n;
    saveNodeKey(info.pubkey);
    set({ phase: "running", info });
    return info;
  }
}

export async function stopNode() {
  await node?.stop().catch(() => undefined);
  node = null;
  set({ phase: "idle", info: null });
}

export function useBrowserNode(): State {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => state,
    () => state,
  );
}

let netPromise: Promise<NetworkInfo | null> | null = null;
/** The Aldgate server's network, cached for the session. */
export function aldgateNetwork(): Promise<NetworkInfo | null> {
  if (!API) return Promise.resolve(null);
  netPromise ??= fetch(`${API}/network`).then((r) => (r.ok ? (r.json() as Promise<NetworkInfo>) : null)).catch(() => null);
  return netPromise;
}

// The WASM node panics if a second session to the hub opens while the first
// is still registered (its gossip actor is registered twice). That happens when
// two callers dial at once, or when we dial while the node is already
// reconnecting by itself after a drop. So: one dial at a time, and after a drop
// give the node a few seconds to come back on its own before dialling.
let dialing: Promise<`0x${string}`> | null = null;
let hubSeen = false;

/** Connect to the Aldgate hub (or a public peer) and return its pubkey once the peer shows up. */
export function connectHub(n: BrowserNode, fallbackPeer?: string): Promise<`0x${string}`> {
  dialing ??= dialHub(n, fallbackPeer).finally(() => { dialing = null; });
  return dialing;
}

async function dialHub(n: BrowserNode, fallbackPeer?: string): Promise<`0x${string}`> {
  const net = await aldgateNetwork();
  const addr = net?.hubWss ?? fallbackPeer;
  if (!addr) throw new Error("No hub address");
  const peerId = addr.split("/p2p/")[1];
  const findHub = async () => {
    const list = (await n.listPeers()).peers;
    return list.find((x) => (net?.hubPubkey && String(x.pubkey).replace(/^0x/, "") === net.hubPubkey.replace(/^0x/, "")) || (peerId && String(x.address).includes(peerId)));
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const already = await findHub();
  if (already) { hubSeen = true; return already.pubkey as `0x${string}`; }
  if (hubSeen) {
    // A drop: the old session may still be closing, or the node may be redialling.
    for (let i = 0; i < 5; i++) {
      await sleep(2000);
      const back = await findHub();
      if (back) return back.pubkey as `0x${string}`;
    }
  }
  await n.connectPeer({ address: addr });
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    const p = await findHub();
    if (p) { hubSeen = true; return p.pubkey as `0x${string}`; }
    await sleep(1500);
  }
  throw new Error("The hub did not answer");
}

/** Reconnect to the hub if the link dropped (sleep, network change, server restart). Cheap when connected. */
export async function ensureHub(n: BrowserNode): Promise<void> {
  const net = await aldgateNetwork();
  if (!net?.hubPubkey) return;
  const want = net.hubPubkey.replace(/^0x/, "");
  const peers = (await n.listPeers()).peers;
  if (!peers.some((p) => String(p.pubkey).replace(/^0x/, "") === want)) {
    await connectHub(n).catch(() => undefined);
    return;
  }
  await resyncStuck(n, want).catch(() => undefined);
}

// After a page reload the browser and the hub can disagree about a channel
// that was still opening (one side waits for signatures, the other for
// "ready"). Reconnecting makes both sides replay the handshake, which settles
// it. Only done once a channel has been stuck for a full minute, and at most
// once a minute.
const stuckSince = new Map<string, number>();
let lastResync = 0;
async function resyncStuck(n: BrowserNode, hub: string) {
  const now = Date.now();
  const chans = (await n.listChannels({})).channels as { channel_id: string; pubkey?: string; state: { state_name: unknown } }[];
  let stuck = false;
  for (const c of chans) {
    const s = String(c.state.state_name).toUpperCase();
    const opening = s.startsWith("AWAITING") || s.startsWith("NEGOTIATING") || s.includes("COLLABORATING") || s.includes("SIGNING");
    const toHub = !c.pubkey || String(c.pubkey).replace(/^0x/, "") === hub;
    if (!opening || !toHub) {
      stuckSince.delete(c.channel_id);
      continue;
    }
    const since = stuckSince.get(c.channel_id) ?? now;
    stuckSince.set(c.channel_id, since);
    if (now - since > 60_000) stuck = true;
  }
  if (!stuck || now - lastResync < 60_000) return;
  lastResync = now;
  await n.disconnectPeer({ pubkey: `0x${hub}` } as Parameters<typeof n.disconnectPeer>[0]).catch(() => undefined);
  await new Promise((r) => setTimeout(r, 1500));
  await connectHub(n);
}

export const isReady =(c: { state: { state_name: unknown } }) => ["ChannelReady", "CHANNEL_READY"].includes(String(c.state.state_name));
