// Arisan lelang end to end on testnet: sealed bids decide who takes the pot
// early, and the winner's discount is taken off every payer's share.
//
//   pnpm --filter @aldgate/scripts exec tsx e2e-lelang.ts [ckb|rusd]
//
// Scenario:
//   round 1: Ani bids 0.6, Budi bids 1.0 (sealed). Budi wins, each of the two
//            payers pays 0.5 less. Payer-held keys, hub witness on.
//   round 2: Ani and Citra are left. Nobody bids, so the draw decides.
//   round 3: the last member takes the last pot without bidding.
// Results go to docs/e2e-results-lelang-<asset>.json and the evidence export
// to docs/evidence-lelang-<asset>.json.

import { FiberRpcClient } from "@fiber-pay/sdk";
import { CoordinatorApi, MemberAgent, TESTNET_RUSD, baseToRusd, fromHexQuantity, type AgentClient } from "@aldgate/fiber";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildServer } from "../apps/coordinator/src/server.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const asset = (process.argv[2] ?? "ckb") as "ckb" | "rusd";
const udt = asset === "rusd" ? TESTNET_RUSD : null;
const nodes: { name: string; rpc: number }[] = JSON.parse(readFileSync(join(root, "infra/nodes/addresses.json"), "utf8"));
const rpc = (name: string) => new FiberRpcClient({ url: `http://127.0.0.1:${nodes.find((n) => n.name === name)!.rpc}`, timeout: 60_000 });

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hex32 = () => "0x" + randomBytes(32).toString("hex");
const fmt = (b: bigint) => `${baseToRusd(b)} ${asset.toUpperCase()}`;

async function hubSideBalance(name: string) {
  const c = rpc(name);
  const hubPk = (await rpc("hub").nodeInfo()).pubkey;
  const { channels } = await c.listChannels({ pubkey: hubPk } as never);
  const ch = channels.find((x) => (udt ? x.funding_udt_type_script?.args === udt.args : x.funding_udt_type_script === null) && String(x.state.state_name).toUpperCase().includes("READY"));
  return ch ? fromHexQuantity(ch.local_balance) : 0n;
}

type View = {
  status: string;
  shareBase: string;
  bidding: null | { round: number; phase: "commit" | "reveal" | null; maxDiscountBase: string; bids: { memberId: string; status: string }[] };
  rounds: { number: number; attempt: number; status: string; recipientId: string; discountBase: string; contributions: { memberId: string; amountBase: string; status: string }[] }[];
};

async function main() {
  const port = 8792;
  const { app } = await buildServer({
    secret: "e2e-" + randomBytes(16).toString("hex"),
    asset,
    hubRpcUrl: "http://127.0.0.1:8227",
    sweepMs: 3_000,
    cancelMarginMs: 60_000,
  });
  await app.listen({ host: "127.0.0.1", port });
  const anon = new CoordinatorApi(`http://127.0.0.1:${port}`);
  const results: Record<string, unknown> = { asset, scenario: "lelang", startedAt: new Date().toISOString(), steps: [] as unknown[] };
  const steps = results.steps as unknown[];
  const pk = async (n: string) => (await rpc(n).nodeInfo()).pubkey as string;

  const created = await anon.call<{ circleId: string; memberId: string; token: string }>("POST", "/circles", {
    name: "Arisan Lelang Pasar Minggu",
    shareIdr: "82500",
    size: 3,
    orderMode: "lelang",
    keyMode: "payer",
    windowSeconds: 240,
    treasurer: { displayName: "Citra", phone: "0812-0000-0003", nodePubkey: await pk("citra"), joinNonce: hex32() },
  });
  const citraApi = anon.withToken(created.token);
  const invite = (await citraApi.call<{ inviteCode: string }>("GET", `/circles/${created.circleId}`)).inviteCode;
  log("circle", created.circleId, "invite", invite);
  results.circleId = created.circleId;
  const join_ = async (name: string, phone: string) => {
    const j = await anon.call<{ token: string; memberId: string }>("POST", `/invites/${invite}/join`, {
      displayName: name[0]!.toUpperCase() + name.slice(1), phone, nodePubkey: await pk(name), joinNonce: hex32(),
    });
    return { ...j, api: anon.withToken(j.token) };
  };
  const ani = await join_("ani", "0812-0000-0001");
  const budi = await join_("budi", "0812-0000-0002");
  const ids: Record<string, string> = { citra: created.memberId, ani: ani.memberId, budi: budi.memberId };
  const apis: Record<string, CoordinatorApi> = { citra: citraApi, ani: ani.api, budi: budi.api };
  const nameOf = (id: string) => Object.entries(ids).find(([, v]) => v === id)![0];

  // Bids in base units (1 CKB = 1e8). Round 1 only; later rounds nobody bids.
  const bids: Record<string, bigint> = { ani: 60_000_000n, budi: 100_000_000n };
  const mk = (name: string) =>
    new MemberAgent({
      api: apis[name]!, node: rpc(name) as unknown as AgentClient, asset: udt, autoSettle: true, autoPay: true,
      bid: (round, max) => (round === 1 && bids[name] ? (bids[name]! > max ? max : bids[name]!) : null),
      log: (m, d) => log(`[${name}] ${m}`, d ? JSON.stringify(d) : ""),
    });
  const agents = ["citra", "ani", "budi"].map(mk);
  const runAll = async () => {
    for (const a of agents) await a.step().catch((e) => log("agent error", (e as Error).message));
  };
  const circle = () => citraApi.call<View>("GET", `/circles/${created.circleId}`);
  const until = async (label: string, check: (v: View) => boolean, timeoutMs = 300_000) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      await runAll();
      const v = await circle();
      if (check(v)) return v;
      await sleep(1500);
    }
    throw new Error(`Timed out: ${label}`);
  };
  const latestOf = (v: View, n: number) => v.rounds.filter((r) => r.number === n).sort((a, b) => b.attempt - a.attempt)[0];

  await citraApi.call("POST", "/circle/start");

  for (let n = 1; n <= 3; n++) {
    let v = await circle();
    if (v.bidding && v.bidding.round === n) {
      log(`round ${n}: bidding open, max discount ${fmt(BigInt(v.bidding.maxDiscountBase))}`);
      const expected = n === 1 ? 2 : 0;
      v = await until(`round ${n} bids sealed`, (x) => (x.bidding?.bids.length ?? 0) >= expected, 60_000);
      log(`round ${n}: ${v.bidding!.bids.length} sealed bid(s): ${v.bidding!.bids.map((b) => nameOf(b.memberId)).join(", ") || "none"}`);
      await citraApi.call("POST", "/bids/close");
      if (expected > 0) v = await until(`round ${n} bids revealed`, (x) => !x.bidding || x.bidding.bids.every((b) => b.status !== "committed"), 60_000);
      await citraApi.call("POST", "/bids/finish").catch(() => undefined);
    }
    v = await until(`round ${n} scheduled`, (x) => !!latestOf(x, n), 60_000);
    const r = latestOf(v, n)!;
    const winner = nameOf(r.recipientId);
    log(`round ${n}: recipient ${winner}, discount ${fmt(BigInt(r.discountBase))}`);
    const before = await hubSideBalance(winner);
    await citraApi.call("POST", "/round/open");
    v = await until(`round ${n} open`, (x) => (latestOf(x, n)?.contributions.length ?? 0) > 0, 60_000);
    const amounts = latestOf(v, n)!.contributions.map((c) => `${nameOf(c.memberId)} ${fmt(BigInt(c.amountBase))}`);
    log(`round ${n}: shares ${amounts.join(", ")} (full share ${fmt(BigInt(v.shareBase))})`);
    v = await until(`round ${n} settled`, (x) => latestOf(x, n)!.status === "settled");
    await sleep(2500);
    const after = await hubSideBalance(winner);
    log(`round ${n}: ${winner} ${fmt(before)} -> ${fmt(after)}`);
    steps.push({ step: `round${n}_settled`, recipient: winner, discountBase: r.discountBase, received: (after - before).toString(), contributions: latestOf(v, n)!.contributions });
    if (n === 1 && (winner !== "budi" || r.discountBase !== "100000000")) throw new Error("highest sealed bid did not win");
  }

  await sleep(5000);
  const final = await circle();
  const evidence = await anon.call<{ ledger: { events: { type: string }[]; verified: { ok: boolean } } }>("GET", `/circles/${created.circleId}/evidence`);
  log(`circle ${final.status}; ${evidence.ledger.events.length} ledger events, chain verified: ${evidence.ledger.verified.ok}`);
  results.circleStatus = final.status;
  results.ledger = evidence.ledger;
  results.finishedAt = new Date().toISOString();
  writeFileSync(join(root, `docs/e2e-results-lelang-${asset}.json`), JSON.stringify(results, null, 2));
  writeFileSync(join(root, `docs/evidence-lelang-${asset}.json`), JSON.stringify(evidence, null, 2));
  await app.close();
  if (final.status !== "completed" || !evidence.ledger.verified.ok) process.exit(1);
  log("e2e lelang passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
