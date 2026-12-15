// Creates the local testnet Fiber nodes used for development and the demo video.
// Each node gets its own folder under infra/nodes/<name> with a config, a fresh
// CKB key (testnet only, never reused) and its own ports. Existing keys are kept,
// so running this twice is safe.
//
//   node scripts/setup-nodes.mjs
//
// Prints each node's CKB testnet address so it can be funded from the faucets.

import { ccc } from "@ckb-ccc/core";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = process.env.FNN_VERSION ?? "v0.10.1";
const template = join(root, "infra", "bin", version, "config", "testnet", "config.yml");

export const NODES = [
  { name: "hub", rpc: 8227, p2p: 8228, role: "Aldgate hub: routes payments, never holds a preimage" },
  { name: "ani", rpc: 8237, p2p: 8238, role: "member" },
  { name: "budi", rpc: 8247, p2p: 8248, role: "member" },
  { name: "citra", rpc: 8257, p2p: 8258, role: "round recipient" },
];

const client = new ccc.ClientPublicTestnet();

const out = [];
for (const node of NODES) {
  const dir = join(root, "infra", "nodes", node.name);
  mkdirSync(join(dir, "ckb"), { recursive: true });

  let config = readFileSync(template, "utf8");
  config = config
    .replace('listening_addr: "/ip4/0.0.0.0/tcp/8228"', `listening_addr: "/ip4/127.0.0.1/tcp/${node.p2p}"`)
    .replace(/listening_addr: "127\.0\.0\.1:8227"/, `listening_addr: "127.0.0.1:${node.rpc}"`)
    .replace('# announced_node_name: "my-fiber-node"', `announced_node_name: "aldgate-${node.name}"`);
  if (!config.includes(`127.0.0.1:${node.rpc}`)) throw new Error(`Could not set RPC port for ${node.name}`);
  writeFileSync(join(dir, "config.yml"), config);

  const keyPath = join(dir, "ckb", "key");
  if (!existsSync(keyPath)) {
    writeFileSync(keyPath, randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  const privKey = "0x" + readFileSync(keyPath, "utf8").trim();
  const signer = new ccc.SignerCkbPrivateKey(client, privKey);
  const address = await signer.getRecommendedAddress();
  out.push({ ...node, address });
}

writeFileSync(join(root, "infra", "nodes", "addresses.json"), JSON.stringify(out, null, 2));
for (const n of out) console.log(`${n.name.padEnd(6)} rpc ${n.rpc}  ${n.address}`);
