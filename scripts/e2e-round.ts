// End-to-end: a whole arisan on testnet, through the real coordinator API and
// the same MemberAgent the browser app runs, with real Fiber nodes.
//
//   pnpm --filter @aldgate/scripts exec tsx e2e-round.ts [ckb|rusd]
//
// Members: citra (treasurer, first in the fixed order), ani, budi. All pay
// through the hub. Scenario:
//   round 1, attempt 1: only ani pays, treasurer cancels -> ani refunded
//   round 1, attempt 2: everyone pays -> settles to citra
//   round 2: settles to ani
//   round 3: settles to budi -> circle completed, ledger chain verified
// Results with every payment hash go to docs/e2e-results-<asset>.json.

import { FiberRpcClient } from "@fiber-pay/sdk";
import { CoordinatorApi, MemberAgent, TESTNET_RUSD, baseToRusd, fromHexQuantity, type AgentClient } from "@aldgate/fiber";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildServer } from "../apps/coordinator/src/server.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const asset = (process.argv[2] ?? "ckb") as "ckb" | "rusd";
const orderMode = (process.argv[3] ?? "fixed") as "fixed" | "kocok";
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
  const ch = channels.find((x) => (udt ? x.funding_udt_type_script?.args === udt.args : x.funding_udt_type_script === null) && String(x.state.state_name).includes("READY"));
  return ch ? fromHexQuantity(ch.local_balance) : 0n;
}

async function main() {
  const port = 8790;
  const { app } = await buildServer({ secret: "e2e-" + randomBytes(16).toString("hex"), asset, hubRpcUrl: "http://127.0.0.1:8227", sweepMs: 3_000 });
  await app.listen({ host: "127.0.0.1", port });
  const base = `http://127.0.0.1:${port}`;
  const anon = new CoordinatorApi(base);
  const results: Record<string, unknown> = { asset, orderMode, startedAt: new Date().toISOString(), steps: [] as unknown[] };
  const steps = results.steps as unknown[];

  // Share: 82,500 IDR at the reference rate = 5 units.
  const pk = async (n: string) => (await rpc(n).nodeInfo()).pubkey as string;
  const created = await anon.call<{ circleId: string; memberId: string; token: string }>("POST", "/circles", {
    name: "Arisan Demo RT 05",
    shareIdr: "82500",
    size: 3,
    orderMode,
    windowSeconds: 900,
    treasurer: { displayName: "Citra", phone: "0812-0000-0003", nodePubkey: await pk("citra"), joinNonce: hex32() },
  });
  const citraApi = anon.withToken(created.token);
  const view = await citraApi.call<{ inviteCode: string }>("GET", `/circles/${created.circleId}`);
  log("circle", created.circleId, "invite", view.inviteCode);
  results.circleId = created.circleId;
  const joinMember = async (name: string, phone: string) => {
    const j = await anon.call<{ token: string; memberId: string }>("POST", `/invites/${view.inviteCode}/join`, {
      displayName: name[0]!.toUpperCase() + name.slice(1), phone, nodePubkey: await pk(name), joinNonce: hex32(),
    });
    return { ...j, api: anon.withToken(j.token) };
  };
  const ani = await joinMember("ani", "0812-0000-0001");
  const budi = await joinMember("budi", "0812-0000-0002");

  const mk = (name: string, api: CoordinatorApi, autoPay: boolean) =>
    new MemberAgent({ api, node: rpc(name) as unknown as AgentClient, asset: udt, autoSettle: true, autoPay, log: (m, d) => log(`[${name}] ${m}`, d ? JSON.stringify(d) : "") });
  const agents = { citra: mk("citra", citraApi, true), ani: mk("ani", ani.api, true), budi: mk("budi", budi.api, true) };
  const runAll = async (which = Object.values(agents)) => {
    for (const a of which) await a.step().catch((e) => log("agent error", (e as Error).message));
  };
  const until = async (label: string, check: () => Promise<boolean>, which?: MemberAgent[], timeoutMs = 180_000) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      await runAll(which);
      if (await check()) return;
      await sleep(1500);
    }
    throw new Error(`Timed out: ${label}`);
  };
  const circle = () => citraApi.call<{ status: string; rounds: { number: number; attempt: number; status: string; recipientId: string; contributions: { memberId: string; paymentHash: string; status: string }[] }[] }>("GET", `/circles/${created.circleId}`);
  const latest = async () => {
    const c = await circle();
    return c.rounds[c.rounds.length - 1]!;
  };

  await citraApi.call("POST", "/circle/start");

  // ---- Round 1, attempt 1: one payer pays, the other does not, then the
  // treasurer cancels and the payer is refunded. Who is who depends on the draw.
  const ids: Record<string, string> = { citra: created.memberId, ani: ani.memberId, budi: budi.memberId };
  const apis: Record<string, CoordinatorApi> = { citra: citraApi, ani: ani.api, budi: budi.api };
  const nameOf = (id: string) => Object.entries(ids).find(([, v]) => v === id)![0];
  {
    const r1 = await latest();
    const recipient = nameOf(r1.recipientId);
    const [payer, missing] = Object.keys(ids).filter((n) => n !== recipient) as [string, string];
    const before = { [payer]: await hubSideBalance(payer) };
    await citraApi.call("POST", "/round/open");
    log(`round 1 attempt 1 open, recipient ${recipient}, ${missing} will not pay`);
    const partial = [mk(recipient, apis[recipient]!, true), mk(payer, apis[payer]!, true)];
    await until(`${payer} locked`, async () => (await latest()).contributions.some((c) => c.memberId === ids[payer] && c.status === "locked"), partial);
    log(`${payer}'s share is locked; cancelling the round`);
    await citraApi.call("POST", "/round/cancel");
    await until("round cancelled", async () => (await circle()).rounds.some((r) => r.number === 1 && r.attempt === 1 && r.status === "cancelled"), partial);
    const c = await circle();
    const r = c.rounds.find((x) => x.number === 1 && x.attempt === 1)!;
    await sleep(2000);
    const after = await hubSideBalance(payer);
    const refunded = before[payer] === after;
    log(`${payer} ${fmt(before[payer]!)} -> ${fmt(after)} (refunded: ${refunded})`);
    steps.push({ step: "round1_attempt1_cancelled", recipient, payer, missing, contributions: r.contributions, balances: { before: before[payer]!.toString(), after: after.toString() }, refunded });
    if (!refunded) throw new Error(`${payer} was not refunded`);
  }

  // ---- Rounds 1 (attempt 2), 2 and 3: everyone pays, each settles to its recipient.
  for (const n of [1, 2, 3]) {
    const r0 = await latest();
    const recipientName = nameOf(r0.recipientId);
    const before = await hubSideBalance(recipientName);
    await citraApi.call("POST", "/round/open");
    log(`round ${n} attempt ${r0.attempt} open, recipient ${recipientName}`);
    await until(`round ${n} settled`, async () => (await circle()).rounds.some((x) => x.number === n && x.status === "settled"));
    await sleep(2000);
    const after = await hubSideBalance(recipientName);
    const c = await circle();
    const r = c.rounds.find((x) => x.number === n && x.status === "settled")!;
    log(`round ${n}: ${recipientName} ${fmt(before)} -> ${fmt(after)}`);
    steps.push({ step: `round${n}_settled`, recipient: recipientName, attempt: r.attempt, received: (after - before).toString(), contributions: r.contributions });
  }

  const final = await circle();
  const ledger = await anon.call<{ events: { type: string }[]; verified: { ok: boolean } }>("GET", `/circles/${created.circleId}/ledger`);
  log(`circle ${final.status}, ${ledger.events.length} ledger events, chain verified: ${ledger.verified.ok}`);
  results.circleStatus = final.status;
  results.ledger = ledger;
  results.finishedAt = new Date().toISOString();
  writeFileSync(join(root, `docs/e2e-results-${asset}.json`), JSON.stringify(results, null, 2));
  await app.close();
  if (final.status !== "completed" || !ledger.verified.ok) process.exit(1);
  log("e2e passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
