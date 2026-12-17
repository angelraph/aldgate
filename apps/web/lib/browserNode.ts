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
  /** While starting: "engine" = downloading the Fiber engine, "node" = starting it. */
  step: "" | "engine" | "node";
  /** Another tab of this browser is running the wallet's node. */
  otherTab: boolean;
  info: NodeInfo | null;
  error: string;
};

let state: State = { phase: "idle", step: "", otherTab: false, info: null, error: "" };
let node: BrowserNode | null = null;
let sdk: Sdk | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

// @fiber-pay/sdk 0.3.3 writes the testnet Fiber contracts into the node config
// whatever the network, so a mainnet node waits forever for cells that do not
// exist there. On mainnet, swap in the official mainnet deployment (fiber-scripts
// deployment/mainnet/migrations/2025-02-28-114908.json, as the mainnet hub uses).
const MAINNET_SCRIPTS: [string, string][] = [
  ["0x6c67887fe201ee0c7853f1682c0b77c0e6214044c156c7558269390a8afa6d7c", "0xe45b1f8f21bff23137035a3ab751d75b36a981deec3e7820194b9c042967f4f1"],
  ["0x3cb7c0304fe53f75bb5727e2484d0beae4bd99d979813c6fc97c3cca569f10f6", "0x64818d82a372312fb007c480391e1b9759d21b2c7f7959b9c177d72cdc243394"],
  ["0x740dee83f87c6f309824d8fd3fbdd3c8380ee6fc9acc90b1a748438afcdf81d8", "0x2d45c4d3ed3e942f1945386ee82a5d1b7e4bb16d7fe1ab015421174ab747406c"],
  ["0xf7e458887495cf70dd30d1543cad47dc1dfe9d874177bf19291e4db478d5751b", "0xdb16e6dcb17f670e5fb7c556d81e522ec5edb069ad2fa3e898e7ccea6c26a39f"],
  ["0x5a5288769cecde6451cb5d301416c297a6da43dc3ac2f3253542b4082478b19b", "0x95006eee7b4c0c8ad66e0514c88ed0ae43fc8db27793427de86a348ec720b9d6"],
];

function useMainnetScripts(m: Sdk) {
  const cb = m.ConfigBuilder as unknown as { build: (c: { network: string }) => string; __aldgate?: true };
  if (cb.__aldgate) return;
  const build = cb.build.bind(cb);
  cb.build = (c) => {
    let yaml = build(c);
    if (c.network === "mainnet") for (const [from, to] of MAINNET_SCRIPTS) yaml = yaml.split(from).join(to);
    return yaml;
  };
  cb.__aldgate = true;
}

export function loadSdk(): Promise<Sdk> {
  if (sdk) return Promise.resolve(sdk);
  return import("@fiber-pay/sdk/browser").then((m) => {
    useMainnetScripts(m);
    return (sdk = m);
  });
}

// The Fiber engine (fiber-js, about 16 MB with its WASM inlined) is the slow
// part of a first start: on a slow line it can take minutes to download. Fetch
// it as soon as a wallet screen opens, so it is usually there before the member
// presses Start, and never count its download against the start timeout.
type FiberFactory = () => unknown;
let engine: Promise<FiberFactory> | null = null;
let engineReady = false;

// The same file from the npm mirror: many connections get it far faster than
// from our host (16 MB in about 15 s against several minutes in our tests). It
// runs only if its SHA-256 matches the exact fiber-js 0.10.1 file we build
// with; on any failure the copy bundled with the site is used instead.
const ENGINE_CDN = "https://cdn.jsdelivr.net/npm/@nervosnetwork/fiber-js@0.10.1/dist/index.js";
const ENGINE_SHA256 = "5873d2c131a855c75656fe745fc9a9b0d8b30be040d18ba9a76a12c23b816fad";
async function engineFromCdn(): Promise<unknown> {
  const ctl = new AbortController();
  const stall = setTimeout(() => ctl.abort(), 120_000);
  try {
    const res = await fetch(ENGINE_CDN, { signal: ctl.signal, mode: "cors" });
    if (!res.ok) throw new Error(`mirror ${res.status}`);
    const buf = await res.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), (b) => b.toString(16).padStart(2, "0")).join("");
    if (hash !== ENGINE_SHA256) throw new Error("mirror file does not match");
    const url = URL.createObjectURL(new Blob([buf], { type: "text/javascript" }));
    try { return await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url); }
    finally { URL.revokeObjectURL(url); }
  } finally { clearTimeout(stall); }
}

export function preloadEngine(): Promise<FiberFactory> {
  engine ??= engineFromCdn()
    .catch(() => import("@nervosnetwork/fiber-js"))
    .then((mod) => {
      const m = mod as unknown as { Fiber?: new () => unknown; default?: { Fiber?: new () => unknown } };
      const Fiber = m.Fiber ?? m.default?.Fiber;
      if (!Fiber) throw new Error("Fiber engine missing");
      engineReady = true;
      return () => new Fiber();
    })
    .catch((e) => { engine = null; throw e; });
  return engine;
}
export function engineLoaded() {
  return engineReady;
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
  if (!starting) {
    if (otherTabHasNode) {
      const msg = opts.lang === "en"
        ? "Your wallet is already running in another Aldgate tab. Use that tab, or close it and press Start here."
        : "Dompetmu sudah menyala di tab Aldgate lain. Pakai tab itu, atau tutup dulu lalu tekan Mulai di sini.";
      set({ error: msg });
      return Promise.reject(new Error(msg));
    }
    set({ phase: "starting", step: engineReady ? "node" : "engine", error: "" });
  }
  // One start at a time; a second tap waits for the first.
  const failed = opts.lang === "en"
    ? "The node did not start. Close other Aldgate tabs, reload this page, and try again."
    : "Node tidak menyala. Tutup tab Aldgate lain, muat ulang halaman ini, lalu coba lagi.";
  const slowLine = opts.lang === "en"
    ? "The Fiber engine is still downloading. Check your connection; the page keeps what it has, so pressing Start again continues."
    : "Mesin Fiber masih diunduh. Periksa koneksimu; yang sudah terunduh tetap tersimpan, jadi tekan Mulai lagi untuk melanjutkan.";
  // The engine download gets its own generous limit; the 90 seconds count only once it is here.
  starting ??= withTimeout(preloadEngine(), 600_000, slowLine)
    .then((factory) => withTimeout(startOnce(opts, factory), 90_000, failed))
    .catch((e) => { set({ phase: "idle", step: "", error: (e as Error).message }); throw e; })
    .finally(() => { starting = null; });
  return starting;
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

async function startOnce(opts: { password?: string; usePassword: boolean; lang?: string }, wasmFactory: FiberFactory): Promise<NodeInfo> {
  set({ phase: "starting", step: "node", error: "" });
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
    const n = new m.FiberBrowserNode({ network: CHAIN, credential, wasmFactory: wasmFactory as never, nodeConfig: { logLevel: localStorage.getItem("aldgate:debug") ? "info" : "error" } });
    const info = await n.start(opts.usePassword ? { password: opts.password } : {});
    node = n;
    activeCredential = credential;
    if (process.env.NODE_ENV !== "production") (window as unknown as { __aldgateNode: unknown }).__aldgateNode = n;
    saveNodeKey(info.pubkey);
    holdTabLock();
    set({ phase: "running", info });
    return info;
  }
}

let activeCredential: { getCkbSecretKey(): Promise<Uint8Array | undefined> } | null = null;

/**
 * Send every CKB this wallet holds on chain (not in a channel) to `address`.
 * Closing a channel only returns the channel's coins; whatever stayed at the
 * top-up address needs an ordinary transfer, which the Fiber node cannot make.
 * Signed here with the wallet's own CKB key, which never leaves the browser.
 */
export async function sendAllOnChain(address: string): Promise<{ txHash: string; ckb: number }> {
  if (!node || !activeCredential) throw new Error("Start the wallet first.");
  const key = await activeCredential.getCkbSecretKey();
  if (!key) throw new Error("This wallet has no on-chain key.");
  const { ccc } = await import("@ckb-ccc/core");
  const client = CHAIN === "mainnet" ? new ccc.ClientPublicMainnet() : new ccc.ClientPublicTestnet();
  const signer = new ccc.SignerCkbPrivateKey(client, ccc.hexFrom(key));
  const to = await ccc.Address.fromString(address.trim(), client);
  const tx = ccc.Transaction.from({ outputs: [{ lock: to.script }], outputsData: ["0x"] });
  await tx.completeInputsAll(signer);
  if (tx.inputs.length === 0) throw new Error("Nothing on chain to send.");
  await tx.completeFeeChangeToOutput(signer, 0, 1000);
  const txHash = await signer.sendTransaction(tx);
  return { txHash, ckb: Number(tx.outputs[0]!.capacity) / 1e8 };
}

export async function stopNode() {
  await node?.stop().catch(() => undefined);
  node = null;
  activeCredential = null;
  releaseTabLock?.();
  releaseTabLock = null;
  set({ phase: "idle", info: null });
}

// Only one Fiber node per browser can use the wallet's storage. The tab whose
// node is running holds a Web Lock for as long as it lives (the browser frees
// it when that tab closes or the node stops); every other tab watches the lock
// and says so instead of starting a second node that would hang.
const TAB_LOCK = "aldgate-wallet-node";
let otherTabHasNode = false;
let releaseTabLock: (() => void) | null = null;

function holdTabLock() {
  if (typeof navigator === "undefined" || !navigator.locks || releaseTabLock) return;
  navigator.locks.request(TAB_LOCK, () => new Promise<void>((resolve) => { releaseTabLock = resolve; })).catch(() => undefined);
}

async function checkOtherTab() {
  if (typeof navigator === "undefined" || !navigator.locks) return;
  const q = await navigator.locks.query().catch(() => null);
  const held = !!q?.held?.some((l) => l.name === TAB_LOCK);
  const mine = !!releaseTabLock;
  const before = otherTabHasNode;
  otherTabHasNode = held && !mine && !node;
  if (before !== otherTabHasNode) set({ otherTab: otherTabHasNode, ...(otherTabHasNode ? {} : { error: "" }) });
}

if (typeof window !== "undefined") {
  void checkOtherTab();
  setInterval(() => void checkOtherTab(), 3000);
  window.addEventListener("focus", () => void checkOtherTab());
}

/** The node state outside React. */
export function nodeState(): State {
  return state;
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
