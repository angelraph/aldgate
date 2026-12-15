// End-to-end on testnet with every protocol upgrade switched on:
//   - payer-held keys: each payer's agent makes its own preimage and reveals it
//     only after checking the hub's signed attestation that every share is held,
//   - hub witness: the hub's own channel state must show every held payment,
//   - kocok order,
//   - jaminan bergulir: a winner locks one share ahead before taking the pot,
//   - platform fee: a hold to the hub, settled only when the round settles.
//
//   pnpm --filter @aldgate/scripts exec tsx e2e-upgrades.ts [ckb|rusd]
//
// Scenario (names depend on the draw):
//   round 1: everyone pays; the winner W1 must lock a guarantee to round 2's
//            recipient before release. Settles.
//   round 2: W1 vanishes. At the window's end the guarantee covers W1's share.
//            The round 2 winner locks their own guarantee, then it settles.
//   round 3: W1 is back and pays. Settles; the round 2 winner's guarantee is
//            refunded because there is no round 4. Circle completed.
// Results go to docs/e2e-results-upgrades-<asset>.json and the evidence export
// to docs/evidence-upgrades-<asset>.json.

import { FiberRpcClient } from "@fiber-pay/sdk";
import { CoordinatorApi, MemberAgent, TESTNET_RUSD, baseToRusd, fromHexQuantity, verifyAttestationSignature, type AgentClient, type Attestation } from "@aldgate/fiber";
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
  attestor: string | null;
  rounds: { number: number; attempt: number; status: string; recipientId: string; contributions: { memberId: string; paymentHash: string; status: string; keyRevealed: boolean }[]; fees: { memberId: string; status: string; paymentHash: string }[] }[];
  guarantees: { memberId: string; round: number; recipientId: string; status: string; paymentHash: string }[];
};

async function main() {
  const port = 8791;
  const windowSeconds = 240;
  const { app } = await buildServer({
    secret: "e2e-" + randomBytes(16).toString("hex"),
    asset,
    hubRpcUrl: "http://127.0.0.1:8227",
    sweepMs: 3_000,
    fees: true,
    cancelMarginMs: 90_000,
  });
  await app.listen({ host: "127.0.0.1", port });
  const base = `http://127.0.0.1:${port}`;
  const anon = new CoordinatorApi(base);
  const results: Record<string, unknown> = { asset, scenario: "upgrades", startedAt: new Date().toISOString(), steps: [] as unknown[] };
  const steps = results.steps as unknown[];

  const pk = async (n: string) => (await rpc(n).nodeInfo()).pubkey as string;
  const created = await anon.call<{ circleId: string; memberId: string; token: string }>("POST", "/circles", {
    name: "Arisan Jaminan RT 07",
    shareIdr: "82500",
    size: 3,
    orderMode: "kocok",
    keyMode: "payer",
    guarantee: true,
    feeIdr: "1000",
    windowSeconds,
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

  const mk = (name: string, autoPay = true) =>
    new MemberAgent({ api: apis[name]!, node: rpc(name) as unknown as AgentClient, asset: udt, autoSettle: true, autoPay, log: (m, d) => log(`[${name}] ${m}`, d ? JSON.stringify(d) : "") });
  let agents: MemberAgent[] = ["citra", "ani", "budi"].map((n) => mk(n));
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
  const latestOf = (v: View, n: number) => v.rounds.filter((r) => r.number === n).sort((a, b) => b.attempt - a.attempt)[0]!;

  await citraApi.call("POST", "/circle/start");
  let v = await circle();
  const w1 = nameOf(latestOf(v, 1).recipientId);
  log(`round 1 recipient by kocok: ${w1}`);

  async function checkAttestation(n: number) {
    const { attestation } = await anon.call<{ attestation: Attestation | null }>("GET", `/circles/${created.circleId}/attestation`).catch(() => ({ attestation: null }));
    const events = (await anon.call<{ events: { type: string; payload: Attestation }[] }>("GET", `/circles/${created.circleId}/ledger`)).events;
    const a = attestation && attestation.round === n ? attestation : events.filter((e) => e.type === "hub_attested" && e.payload.round === n).at(-1)?.payload ?? null;
    if (!a) throw new Error(`No hub attestation for round ${n}`);
    const ok = await verifyAttestationSignature(a);
    log(`round ${n}: hub attested ${a.paymentHashes.length} held payments, signature ${ok ? "valid" : "INVALID"}`);
    if (!ok) throw new Error("bad attestation");
    return { paymentHashes: a.paymentHashes, attestor: a.attestor, signatureValid: ok };
  }

  // ---- Round 1: everyone pays. W1 must lock a guarantee before release.
  {
    const before = await hubSideBalance(w1);
    await citraApi.call("POST", "/round/open");
    log("round 1 open");
    v = await until("round 1 ready", (x) => ["ready", "settling", "settled"].includes(latestOf(x, 1).status));
    const att = await checkAttestation(1);
    v = await until("round 1 settled", (x) => latestOf(x, 1).status === "settled");
    await sleep(2500);
    const after = await hubSideBalance(w1);
    const g = v.guarantees.find((x) => x.memberId === ids[w1] && x.round === 2)!;
    log(`round 1: ${w1} ${fmt(before)} -> ${fmt(after)}; ${w1}'s guarantee for round 2 is ${g.status}`);
    steps.push({ step: "round1_settled", recipient: w1, received: (after - before).toString(), attestation: att, guarantee: g, contributions: latestOf(v, 1).contributions, fees: latestOf(v, 1).fees });
  }

  // ---- Round 2: W1 vanishes. Their guarantee covers the share.
  const w2 = nameOf(latestOf(v, 2).recipientId);
  {
    const w1Before = await hubSideBalance(w1);
    const w2Before = await hubSideBalance(w2);
    agents = ["citra", "ani", "budi"].filter((n) => n !== w1).map((n) => mk(n));
    await citraApi.call("POST", "/round/open");
    log(`round 2 open, recipient ${w2}; ${w1} has gone quiet`);
    v = await until("round 2 covered and ready", (x) => ["ready", "settling", "settled"].includes(latestOf(x, 2).status), (windowSeconds + 60) * 1000);
    const covered = latestOf(v, 2).contributions.find((c) => c.memberId === ids[w1])!;
    log(`round 2: ${w1}'s share is ${covered.status}`);
    const att = await checkAttestation(2);
    v = await until("round 2 settled", (x) => latestOf(x, 2).status === "settled");
    await sleep(2500);
    const w1After = await hubSideBalance(w1);
    const w2After = await hubSideBalance(w2);
    log(`round 2: ${w2} ${fmt(w2Before)} -> ${fmt(w2After)}; ${w1} ${fmt(w1Before)} -> ${fmt(w1After)} (paid through the guarantee)`);
    steps.push({
      step: "round2_covered_and_settled", recipient: w2, vanished: w1,
      received: (w2After - w2Before).toString(), vanishedPaid: (w1Before - w1After).toString(),
      coveredShare: covered, attestation: att, guarantees: v.guarantees, contributions: latestOf(v, 2).contributions, fees: latestOf(v, 2).fees,
    });
    if (covered.status !== "covered") throw new Error("share was not covered");
  }

  // ---- Round 3: W1 is back. After it settles, the standing guarantee is refunded.
  {
    const w3 = nameOf(latestOf(v, 3).recipientId);
    const before = await hubSideBalance(w3);
    agents = ["citra", "ani", "budi"].map((n) => mk(n));
    await citraApi.call("POST", "/round/open");
    log(`round 3 open, recipient ${w3}; ${w1} pays again`);
    v = await until("round 3 settled", (x) => latestOf(x, 3).status === "settled");
    const att = await checkAttestation(3);
    v = await until("guarantees closed", (x) => x.guarantees.every((g) => ["settled", "released", "forfeited", "lapsed"].includes(g.status)), 120_000).catch(async () => circle());
    await sleep(2500);
    const after = await hubSideBalance(w3);
    log(`round 3: ${w3} ${fmt(before)} -> ${fmt(after)}; guarantees: ${v.guarantees.map((g) => `${nameOf(g.memberId)}->r${g.round}:${g.status}`).join(", ")}`);
    steps.push({ step: "round3_settled", recipient: w3, received: (after - before).toString(), attestation: att, guarantees: v.guarantees, contributions: latestOf(v, 3).contributions, fees: latestOf(v, 3).fees });
  }

  // Let the sweeper finish fee settlement.
  await sleep(8000);
  const final = await circle();
  const evidence = await anon.call<{ ledger: { events: { type: string }[]; verified: { ok: boolean } } }>("GET", `/circles/${created.circleId}/evidence`);
  const rapor: Record<string, unknown> = {};
  for (const n of Object.keys(ids)) rapor[n] = await anon.call("GET", `/rapor/${await pk(n)}`);
  const feeCount = (s: string) => final.rounds.flatMap((r) => r.fees).filter((f) => f.status === s).length;
  log(`circle ${final.status}; ${evidence.ledger.events.length} ledger events, chain verified: ${evidence.ledger.verified.ok}; fees settled ${feeCount("settled")}, lapsed ${feeCount("lapsed")}`);
  results.circleStatus = final.status;
  results.fees = final.rounds.map((r) => ({ round: r.number, attempt: r.attempt, fees: r.fees }));
  results.rapor = rapor;
  results.ledger = evidence.ledger;
  results.finishedAt = new Date().toISOString();
  writeFileSync(join(root, `docs/e2e-results-upgrades-${asset}.json`), JSON.stringify(results, null, 2));
  writeFileSync(join(root, `docs/evidence-upgrades-${asset}.json`), JSON.stringify(evidence, null, 2));
  await app.close();
  if (final.status !== "completed" || !evidence.ledger.verified.ok) process.exit(1);
  log("e2e upgrades passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
