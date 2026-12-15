// Judge room on testnet: a normal run (everyone pays, pot settles) and a
// vanish run (Budi never pays, every locked share is refunded).
//
//   pnpm --filter @aldgate/scripts exec tsx e2e-room.ts
// Results: docs/e2e-results-room-ckb.json

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { buildServer } from "../apps/coordinator/src/server.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nodes: { name: string; rpc: number }[] = JSON.parse(readFileSync(join(root, "infra/nodes/addresses.json"), "utf8"));
const url = (n: string) => `http://127.0.0.1:${nodes.find((x) => x.name === n)!.rpc}`;
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Room = { id: string; phase: string; log: { text: string }[]; circleId: string };

async function main() {
  const port = 8794;
  const base = `http://127.0.0.1:${port}`;
  const { app } = await buildServer({
    secret: "room-" + randomBytes(16).toString("hex"),
    asset: "ckb",
    hubRpcUrl: "http://127.0.0.1:8227",
    sweepMs: 3_000,
    demoRoom: {
      selfUrl: base,
      bots: [{ name: "citra", rpcUrl: url("citra") }, { name: "ani", rpcUrl: url("ani") }, { name: "budi", rpcUrl: url("budi") }],
      judge: { name: "hub", rpcUrl: url("hub") },
      vanishAfterMs: 20_000,
      keepMs: 5_000,
    },
  });
  await app.listen({ host: "127.0.0.1", port });
  const call = async <T>(method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`);
    return (await r.json()) as T;
  };
  const results: Record<string, unknown> = {};

  for (const vanish of [false, true]) {
    const t0 = Date.now();
    const room = await call<Room>("POST", "/demo/rooms", { vanish });
    log(`${vanish ? "vanish" : "normal"} room ${room.id} circle ${room.circleId}: ${room.phase}`);
    await sleep(4000);
    await call("POST", `/demo/rooms/${room.id}/pay`);
    const tPay = Date.now();
    const want = vanish ? "refunded" : "settled";
    let r = room;
    let seen = 0;
    while (Date.now() - t0 < 300_000) {
      r = await call<Room>("GET", `/demo/rooms/${room.id}`);
      for (const l of r.log.slice(seen)) log("  ", l.text);
      seen = r.log.length;
      if (r.phase === want || r.phase === "failed") break;
      await sleep(1500);
    }
    log(`${vanish ? "vanish" : "normal"} room ended ${r.phase}, ${Math.round((Date.now() - tPay) / 1000)} s after pay`);
    if (r.phase !== want) throw new Error(`room ended ${r.phase}`);
    results[vanish ? "vanish" : "normal"] = { circleId: r.circleId, phase: r.phase, secondsAfterPay: Math.round((Date.now() - tPay) / 1000), log: r.log };
    // Let the room finish and be dropped before the next one.
    await sleep(70_000);
  }
  writeFileSync(join(root, "docs/e2e-results-room-ckb.json"), JSON.stringify(results, null, 2));
  await app.close();
  log("e2e room passed");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
