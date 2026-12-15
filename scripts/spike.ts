// Go/no-go spike for Aldgate, run against the four local testnet nodes.
//
//   pnpm --filter @aldgate/scripts exec tsx spike.ts [ckb|rusd]
//
// Topology:   ani ──┐
//                   ├──> hub ──> citra (recipient)
//             budi ─┘
//
// Proves, with real testnet payments:
//   1. a hold payment from a member reaches the recipient through the hub and
//      waits as Received,
//   2. settle releases it (recipient balance goes up, payer sees Success),
//   3. cancel on a Received hold refunds the payer,
//   4. two holds held at the same time settle together.
// Every payment hash is written to docs/spike-results.json for the write-up.

import { FiberRpcClient } from "@fiber-pay/sdk";
import {
  TESTNET_RUSD,
  baseToRusd,
  cancelHold,
  createHoldInvoice,
  fromHexQuantity,
  newPreimage,
  payAndWaitHeld,
  rusdToBase,
  settleHold,
  toHexQuantity,
  waitForInvoice,
  type FiberScript,
} from "@aldgate/fiber";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const asset = (process.argv[2] ?? "ckb") as "ckb" | "rusd";
const udt: FiberScript | undefined = asset === "rusd" ? TESTNET_RUSD : undefined;

type NodeInfo = { name: string; rpc: number; p2p: number; address: string };
const nodes: NodeInfo[] = JSON.parse(readFileSync(join(root, "infra/nodes/addresses.json"), "utf8"));
const client = (name: string) => {
  const n = nodes.find((x) => x.name === name)!;
  return new FiberRpcClient({ url: `http://127.0.0.1:${n.rpc}`, timeout: 60_000 });
};
const hub = client("hub");
const ani = client("ani");
const budi = client("budi");
const citra = client("citra");

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const results: Record<string, unknown> = { asset, startedAt: new Date().toISOString() };

// Amounts. CKB channels need at least the node's auto-accept minimum (100 CKB)
// plus the 99+1 CKB reserve. RUSD channels need 181 CKB reserve per side, which
// the node takes from its own CKB, and the RUSD amount is separate.
const FUND = asset === "rusd" ? rusdToBase("20") : 500n * 100_000_000n;
const HUB_TO_CITRA = asset === "rusd" ? rusdToBase("40") : 1000n * 100_000_000n;
const SHARE = asset === "rusd" ? rusdToBase("1") : 10n * 100_000_000n;
const fmt = (v: bigint) => (asset === "rusd" ? `${baseToRusd(v)} RUSD` : `${baseToRusd(v)} CKB`);

async function pubkey(c: FiberRpcClient) {
  return (await c.nodeInfo()).pubkey as string;
}

async function ensurePeer(from: FiberRpcClient, toName: string) {
  const to = nodes.find((n) => n.name === toName)!;
  const pk = await pubkey(client(toName));
  const peers = await from.listPeers();
  if (peers.peers.some((p: { pubkey: string }) => p.pubkey === pk)) return pk;
  await from.connectPeer({ address: `/ip4/127.0.0.1/tcp/${to.p2p}`, pubkey: pk, save: true });
  for (let i = 0; i < 20; i++) {
    const again = await from.listPeers();
    if (again.peers.some((p: { pubkey: string }) => p.pubkey === pk)) return pk;
    await sleep(1000);
  }
  throw new Error(`Could not connect to ${toName}`);
}

function sameAsset(ch: { funding_udt_type_script: FiberScript | null }) {
  if (!udt) return ch.funding_udt_type_script === null;
  const s = ch.funding_udt_type_script;
  return !!s && s.code_hash === udt.code_hash && s.args === udt.args;
}

async function readyChannel(c: FiberRpcClient, peer: string) {
  const { channels } = await c.listChannels({ pubkey: peer } as never);
  return channels.find((ch) => sameAsset(ch) && String(ch.state.state_name).toUpperCase().includes("READY"));
}

async function ensureChannel(from: FiberRpcClient, fromName: string, toName: string, amount: bigint) {
  const peer = await ensurePeer(from, toName);
  const existing = await readyChannel(from, peer);
  if (existing) {
    log(`${fromName} -> ${toName}: channel ready (${fmt(fromHexQuantity(existing.local_balance))} local)`);
    return existing;
  }
  const { channels } = await from.listChannels({ pubkey: peer } as never);
  if (!channels.some(sameAsset)) {
    log(`${fromName} -> ${toName}: opening ${fmt(amount)} channel`);
    await from.openChannel({
      pubkey: peer,
      funding_amount: toHexQuantity(amount),
      public: true,
      ...(udt ? { funding_udt_type_script: udt } : {}),
    });
  } else {
    log(`${fromName} -> ${toName}: channel pending, waiting`);
  }
  for (let i = 0; i < 180; i++) {
    const ch = await readyChannel(from, peer);
    if (ch) {
      log(`${fromName} -> ${toName}: ready`);
      return ch;
    }
    await sleep(5000);
  }
  throw new Error(`${fromName} -> ${toName} channel never became ready`);
}

async function localBalance(c: FiberRpcClient, peerName: string) {
  const ch = await readyChannel(c, await pubkey(client(peerName)));
  return ch ? fromHexQuantity(ch.local_balance) : 0n;
}

async function holdRound(label: string, payers: { name: string; c: FiberRpcClient }[], decide: "settle" | "cancel") {
  log(`--- ${label}: ${payers.map((p) => p.name).join(", ")} pay ${fmt(SHARE)} each, then ${decide}`);
  const citraBefore = await localBalance(citra, "hub");
  const payerBefore = await Promise.all(payers.map((p) => localBalance(p.c, "hub")));

  const holds = await Promise.all(
    payers.map(async (p) => {
      const { preimage, paymentHash } = await newPreimage();
      const { invoiceAddress } = await createHoldInvoice(citra as never, {
        amountBase: SHARE,
        paymentHash,
        expirySeconds: 3600,
        description: `Aldgate spike ${label} from ${p.name}`,
        asset: udt ?? null,
      });
      return { ...p, preimage, paymentHash, invoiceAddress };
    }),
  );

  const sent = await Promise.all(
    holds.map(async (h) => ({ ...h, pay: await payAndWaitHeld(h.c as never, h.invoiceAddress, { timeoutMs: 60_000 }) })),
  );
  for (const s of sent) log(`${s.name} payment ${s.pay.paymentHash} -> ${s.pay.status}${s.pay.error ? ` (${s.pay.error})` : ""}`);

  for (const h of holds) {
    const st = await waitForInvoice(citra as never, h.paymentHash, ["Received"], { timeoutMs: 90_000 });
    log(`citra sees ${h.paymentHash.slice(0, 18)}… as ${st}`);
  }

  const midCitra = await localBalance(citra, "hub");
  log(`while held, citra balance unchanged: ${midCitra === citraBefore} (${fmt(midCitra)})`);

  for (const h of holds) {
    if (decide === "settle") await settleHold(citra as never, h.paymentHash, h.preimage);
    else await cancelHold(citra as never, h.paymentHash);
  }

  const final = await Promise.all(
    holds.map(async (h) => {
      let status = "";
      for (let i = 0; i < 60; i++) {
        status = (await h.c.getPayment({ payment_hash: h.paymentHash })).status;
        if (status === "Success" || status === "Failed") break;
        await sleep(1000);
      }
      const inv = (await citra.getInvoice({ payment_hash: h.paymentHash })).status;
      return { payer: h.name, paymentHash: h.paymentHash, payerStatus: status, invoiceStatus: inv };
    }),
  );
  await sleep(2000);
  const citraAfter = await localBalance(citra, "hub");
  const payerAfter = await Promise.all(payers.map((p) => localBalance(p.c, "hub")));
  for (const f of final) log(`${f.payer}: payment ${f.payerStatus}, invoice ${f.invoiceStatus}`);
  log(`citra ${fmt(citraBefore)} -> ${fmt(citraAfter)}`);
  payers.forEach((p, i) => log(`${p.name} ${fmt(payerBefore[i]!)} -> ${fmt(payerAfter[i]!)}`));

  results[label] = {
    decide,
    share: SHARE.toString(),
    final,
    citraBefore: citraBefore.toString(),
    citraAfter: citraAfter.toString(),
    payersBefore: payerBefore.map(String),
    payersAfter: payerAfter.map(String),
  };
}

async function main() {
  for (const [name, c] of [["hub", hub], ["ani", ani], ["budi", budi], ["citra", citra]] as const) {
    const info = await c.nodeInfo();
    log(`${name} ${info.pubkey} v${info.version}`);
  }
  await ensureChannel(ani, "ani", "hub", FUND);
  await ensureChannel(budi, "budi", "hub", FUND);
  await ensureChannel(hub, "hub", "citra", HUB_TO_CITRA);
  log("waiting 5s for channel updates to reach the payers' graphs");
  await sleep(5_000);

  await holdRound("settle_one", [{ name: "ani", c: ani }], "settle");
  await holdRound("cancel_one", [{ name: "budi", c: budi }], "cancel");
  await holdRound("settle_two", [{ name: "ani", c: ani }, { name: "budi", c: budi }], "settle");

  results.finishedAt = new Date().toISOString();
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, `docs/spike-results-${asset}.json`), JSON.stringify(results, null, 2));
  log("done, results in docs/spike-results-" + asset + ".json");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
