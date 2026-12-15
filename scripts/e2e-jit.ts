// Just-in-time inbound on testnet. Ani's channel has less hub-side room than
// one pot, so a pot to Ani would fail to route. With JIT on, opening the round
// makes the hub open a hub-funded channel to Ani; once it is ready the payers
// pay and the round settles.
//
//   pnpm --filter @aldgate/scripts exec tsx e2e-jit.ts
// Results: docs/e2e-results-jit-ckb.json and docs/evidence-jit-ckb.json.

import { FiberRpcClient } from "@fiber-pay/sdk";
import { CoordinatorApi, MemberAgent, baseToRusd, fromHexQuantity, type AgentClient } from "@aldgate/fiber";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildServer } from "../apps/coordinator/src/server.js";
import { hubLiquidity } from "../apps/coordinator/src/liquidity.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nodes: { name: string; rpc: number }[] = JSON.parse(readFileSync(join(root, "infra/nodes/addresses.json"), "utf8"));
const rpc = (name: string) => new FiberRpcClient({ url: `http://127.0.0.1:${nodes.find((n) => n.name === name)!.rpc}`, timeout: 60_000 });
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hex32 = () => "0x" + randomBytes(32).toString("hex");
const fmt = (b: bigint) => `${baseToRusd(b)} CKB`;

async function main() {
  const port = 8793;
  const { app } = await buildServer({
    secret: "e2e-" + randomBytes(16).toString("hex"),
    asset: "ckb",
    hubRpcUrl: "http://127.0.0.1:8227",
    sweepMs: 3_000,
    jitInbound: true,
    cancelMarginMs: 60_000,
  });
  await app.listen({ host: "127.0.0.1", port });
  const anon = new CoordinatorApi(`http://127.0.0.1:${port}`);
  const pk = async (n: string) => (await rpc(n).nodeInfo()).pubkey as string;
  const lp = hubLiquidity("http://127.0.0.1:8227", null);
  const aniPk = await pk("ani");
  const before = await lp.inbound(aniPk);
  log(`hub can push ${fmt(before.readyBase)} to ani before the round`);

  const created = await anon.call<{ circleId: string; memberId: string; token: string }>("POST", "/circles", {
    name: "Arisan Jalur Baru",
    shareIdr: "82500",
    size: 3,
    orderMode: "fixed",
    keyMode: "payer",
    windowSeconds: 1200,
    treasurer: { displayName: "Ani", phone: "0812-0000-0001", nodePubkey: aniPk, joinNonce: hex32() },
  });
  const aniApi = anon.withToken(created.token);
  const invite = (await aniApi.call<{ inviteCode: string }>("GET", `/circles/${created.circleId}`)).inviteCode;
  const join_ = async (name: string, phone: string) => {
    const j = await anon.call<{ token: string }>("POST", `/invites/${invite}/join`, { displayName: name, phone, nodePubkey: await pk(name.toLowerCase()), joinNonce: hex32() });
    return anon.withToken(j.token);
  };
  const apis: Record<string, CoordinatorApi> = { ani: aniApi, budi: await join_("Budi", "0812-0000-0002"), citra: await join_("Citra", "0812-0000-0003") };
  log("circle", created.circleId);

  type View = { rounds: { number: number; status: string; recipientId: string }[] };
  type Ev = { type: string; payload: Record<string, unknown> };
  const events = async () => (await anon.call<{ events: Ev[] }>("GET", `/circles/${created.circleId}/ledger`)).events;

  await aniApi.call("POST", "/circle/start");
  await aniApi.call("POST", "/round/open");
  const opening = (await events()).find((e) => e.type === "inbound_opening");
  if (!opening) throw new Error("hub did not open inbound");
  log(`round 1 open; hub is opening a ${fmt(BigInt(String(opening.payload.amountBase)))} channel to ani (pot ${fmt(BigInt(String(opening.payload.potBase)))})`);

  const t0 = Date.now();
  while (!(await events()).some((e) => e.type === "inbound_ready")) {
    if (Date.now() - t0 > 900_000) throw new Error("Timed out waiting for the channel");
    await sleep(5000);
  }
  const readySecs = Math.round((Date.now() - t0) / 1000);
  log(`channel ready after ${readySecs} s; hub can now push ${fmt((await lp.inbound(aniPk)).readyBase)}`);

  const agents = Object.entries(apis).map(([name, api]) => new MemberAgent({ api, node: rpc(name) as unknown as AgentClient, asset: null, autoSettle: true, autoPay: true, log: (m, d) => log(`[${name}] ${m}`, d ? JSON.stringify(d) : "") }));
  const end = Date.now() + 300_000;
  let v: View = await aniApi.call<View>("GET", `/circles/${created.circleId}`);
  while (Date.now() < end && v.rounds.find((r) => r.number === 1)?.status !== "settled") {
    for (const a of agents) await a.step().catch((e) => log("agent error", (e as Error).message));
    v = await aniApi.call<View>("GET", `/circles/${created.circleId}`);
    await sleep(1500);
  }
  if (v.rounds.find((r) => r.number === 1)?.status !== "settled") throw new Error("round 1 did not settle");
  log("round 1 settled to ani over the new channel");

  const evidence = await anon.call<{ ledger: { events: Ev[]; verified: { ok: boolean } } }>("GET", `/circles/${created.circleId}/evidence`);
  writeFileSync(join(root, "docs/e2e-results-jit-ckb.json"), JSON.stringify({ circleId: created.circleId, inboundBefore: before.readyBase.toString(), opening: opening.payload, channelReadySeconds: readySecs, settled: true, at: new Date().toISOString() }, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 2));
  writeFileSync(join(root, "docs/evidence-jit-ckb.json"), JSON.stringify(evidence, null, 2));
  await app.close();
  log(`e2e jit passed; ${evidence.ledger.events.length} ledger events, chain verified: ${evidence.ledger.verified.ok}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
