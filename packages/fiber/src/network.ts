// One place that knows which CKB network Aldgate runs on. Everything else asks
// here: invoice currency, stablecoin script, bootnodes, CKB RPC and explorer.
// The values come from the fnn v0.10.1 release configs (config/testnet and
// config/mainnet) and the CKB xUDT token list.

import type { FiberScript } from "./rusd.js";

export type Chain = "testnet" | "mainnet";
export type AssetName = "ckb" | "rusd" | "usdi";

export interface AssetInfo {
  name: AssetName;
  symbol: string;
  decimals: number;
  /** null means plain CKB, no UDT. */
  script: FiberScript | null;
}

export interface NetworkInfo {
  chain: Chain;
  /** Fiber invoice currency code. */
  currency: "Fibt" | "Fibb";
  /** CKB address prefix. */
  addressPrefix: "ckt" | "ckb";
  ckbRpc: string;
  explorer: string;
  /** Public Fiber peers a browser node can reach over secure websockets. */
  wssBootnodes: string[];
  assets: Partial<Record<AssetName, AssetInfo>>;
}

const CKB: AssetInfo = { name: "ckb", symbol: "CKB", decimals: 8, script: null };

export const NETWORKS: Record<Chain, NetworkInfo> = {
  testnet: {
    chain: "testnet",
    currency: "Fibt",
    addressPrefix: "ckt",
    ckbRpc: "https://testnet.ckbapp.dev/",
    explorer: "https://testnet.explorer.nervos.org",
    wssBootnodes: [
      "/dns4/thrall.fiber.channel/tcp/443/wss/p2p/Qmes1EBD4yNo9Ywkfe6eRw9tG1nVNGLDmMud1xJMsoYFKy",
    ],
    assets: {
      ckb: CKB,
      rusd: {
        name: "rusd",
        symbol: "RUSD",
        decimals: 8,
        script: {
          code_hash: "0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a",
          hash_type: "type",
          args: "0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b",
        },
      },
    },
  },
  mainnet: {
    chain: "mainnet",
    currency: "Fibb",
    addressPrefix: "ckb",
    ckbRpc: "https://mainnet.ckbapp.dev/",
    explorer: "https://explorer.nervos.org",
    wssBootnodes: [],
    assets: {
      ckb: CKB,
      usdi: {
        name: "usdi",
        symbol: "USDI",
        decimals: 6,
        script: {
          code_hash: "0xbfa35a9c38a676682b65ade8f02be164d48632281477e36f8dc2f41f79e56bfc",
          hash_type: "type",
          args: "0xd591ebdc69626647e056e13345fd830c8b876bb06aa07ba610479eb77153ea9f",
        },
      },
    },
  },
};

export function parseChain(value: string | undefined | null): Chain {
  return value === "mainnet" ? "mainnet" : "testnet";
}

function envChain(): Chain {
  const env = typeof process !== "undefined" ? process.env : undefined;
  return parseChain(env?.ALDGATE_CHAIN ?? env?.NEXT_PUBLIC_CHAIN);
}

let current: Chain = envChain();

/** The network this process runs on. Set once at startup. */
export function network(): NetworkInfo {
  return NETWORKS[current];
}

export function setChain(chain: Chain): void {
  current = chain;
}

/** Look up an asset on the current network, or throw if that network has no such asset. */
export function assetInfo(name: AssetName, chain: Chain = current): AssetInfo {
  const a = NETWORKS[chain].assets[name];
  if (!a) {
    const have = Object.keys(NETWORKS[chain].assets).join(", ");
    throw new Error(`${name.toUpperCase()} is not available on ${chain} (have: ${have})`);
  }
  return a;
}

/** Explorer link for a transaction on the current network. */
export function txUrl(txHash: string, chain: Chain = current): string {
  return `${NETWORKS[chain].explorer}/transaction/${txHash}`;
}
