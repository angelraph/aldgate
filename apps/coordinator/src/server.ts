// Aldgate coordinator HTTP + WebSocket API.
//
//   COORDINATOR_SECRET   required, seals preimages and the kocok seed
//   DATABASE_URL         Postgres; without it PGlite stores data in DATA_DIR
//   DATA_DIR             default ./data
//   HUB_RPC_URL          hub node RPC used to read invoices (parse_invoice)
//   ALDGATE_CHAIN        "testnet" (default) or "mainnet"
//   ASSET                "ckb", "rusd" (testnet) or "usdi" (mainnet)
//   HUB_WSS              public websocket address of the hub, for browser wallets
//   PORT                 default 8787
//   WEB_ORIGIN           allowed CORS origin(s), comma separated
//   HUB_WITNESS          "off" to skip the hub lock check (default on with HUB_RPC_URL)
//   ATTESTOR_SECRET      seeds the Ed25519 attestor key (defaults to COORDINATOR_SECRET)
//   PLATFORM_FEES        "on" to invoice the platform fee from the hub node
//   JIT_INBOUND          "on" to let the hub open inbound channels for recipients

import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import rateLimit from "@fastify/rate-limit";
import { z } from "zod";
import { assetInfo, fromHexQuantity, network, parseChain, setChain, type AssetName, type FiberScript } from "@aldgate/fiber";
import { openDb } from "./db.js";
import { Vault, newId } from "./crypto.js";
import { events as eventsTable, surveys } from "./schema.js";
import { sql } from "drizzle-orm";
import { AppError, Service, type Actor, type InvoiceInspector } from "./service.js";
import { Attestor, hubWitness, rpcFeeNode } from "./witness.js";
import { hubLiquidity } from "./liquidity.js";
import { registerDemoRoom, type DemoRoomOptions } from "./bots.js";
import { registerTopup } from "./topup.js";
import { hubOpenQueue, registerHubQueue, sweepStuckOpens } from "./hubQueue.js";
import { registerRouteHints } from "./routehints.js";
import { registerPush } from "./push.js";

export function hubInspector(url: string): InvoiceInspector {
  return {
    async parse(invoice) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "parse_invoice", params: [{ invoice }] }),
      });
      const body = (await res.json()) as {
        result?: { invoice: { amount?: string; data: { payment_hash: string; attrs: Record<string, unknown>[] } } };
        error?: { message: string };
      };
      if (!body.result) throw new Error(body.error?.message ?? "parse_invoice failed");
      const inv = body.result.invoice;
      const attr = <T>(k: string) => inv.data.attrs.find((a) => k in a)?.[k] as T | undefined;
      const udt = attr<FiberScript>("udt_script") ?? null;
      const payee = attr<string>("payee_public_key") ?? null;
      const expiry = attr<string>("expiry_time");
      return {
        paymentHash: inv.data.payment_hash,
        amountBase: inv.amount ? fromHexQuantity(inv.amount) : 0n,
        payeePubkey: payee ? payee.replace(/^0x/, "") : null,
        udt: typeof udt === "string" ? decodeUdt(udt) : udt,
        expirySeconds: expiry ? Number(fromHexQuantity(expiry)) : null,
      };
    },
  };
}

/** parse_invoice returns udt_script as molecule-encoded hex. Decode the Script table. */
export function decodeUdt(hex: string): FiberScript | null {
  const b = Buffer.from(hex.replace(/^0x/, ""), "hex");
  if (b.length < 16) return null;
  const off = (i: number) => b.readUInt32LE(4 + i * 4);
  const codeHash = b.subarray(off(0), off(1));
  const hashType = b[off(1)];
  const argsRaw = b.subarray(off(2));
  const argsLen = argsRaw.readUInt32LE(0);
  const args = argsRaw.subarray(4, 4 + argsLen);
  return {
    code_hash: `0x${codeHash.toString("hex")}`,
    hash_type: hashType === 1 ? "type" : hashType === 0 ? "data" : hashType === 2 ? "data1" : "data2",
    args: `0x${args.toString("hex")}`,
  } as FiberScript;
}

const json = (v: unknown) =>
  JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

export async function buildServer(opts: {
  secret: string;
  databaseUrl?: string;
  dataDir?: string;
  hubRpcUrl?: string;
  /** Abandon hub channel opens stuck before funding (default on with hubRpcUrl). */
  hubSweep?: boolean;
  asset?: AssetName;
  chain?: "testnet" | "mainnet";
  /** Public websocket address of the hub that browser wallets open channels to. */
  hubWss?: string;
  webOrigin?: string;
  sweepMs?: number;
  logger?: boolean;
  /** Require the hub to confirm every lock (default on when hubRpcUrl is set). */
  witness?: boolean;
  attestorSecret?: string;
  /** Invoice the platform fee from the hub node. */
  fees?: boolean;
  /** Let the hub open inbound channels for recipients (just-in-time). */
  jitInbound?: boolean;
  cancelMarginMs?: number;
  /** Testnet only: let the hub give new browser wallets a small test balance (default on). */
  topup?: boolean;
  /** Judge room with bot members on real nodes. */
  demoRoom?: Omit<DemoRoomOptions, "asset">;
}) {
  const { db, close } = await openDb({ url: opts.databaseUrl, dataDir: opts.dataDir });
  const subscribers = new Map<string, Set<(msg: string) => void>>();
  if (opts.chain) setChain(opts.chain);
  const info = assetInfo(opts.asset ?? (network().chain === "mainnet" ? "ckb" : "rusd"));
  const asset = info.script;
  // The hub that forwards every share is the second witness, and (in the
  // demo) also Aldgate's own node that invoices the platform fee.
  const witnessOn = opts.hubRpcUrl && opts.witness !== false;
  const service = new Service({
    db,
    vault: new Vault(opts.secret),
    inspector: opts.hubRpcUrl ? hubInspector(opts.hubRpcUrl) : undefined,
    witness: witnessOn ? hubWitness(opts.hubRpcUrl!) : undefined,
    attestor: witnessOn ? new Attestor(opts.attestorSecret ?? opts.secret) : undefined,
    // A hub that is down at boot must not stop the API from serving; fees resume on the next start.
    feeNode: opts.hubRpcUrl && opts.fees
      ? await rpcFeeNode(opts.hubRpcUrl, asset).catch((e) => { console.error(`fee node unavailable: ${(e as Error).message}`); return undefined; })
      : undefined,
    liquidity: opts.hubRpcUrl && opts.jitInbound ? hubLiquidity(opts.hubRpcUrl, asset) : undefined,
    cancelMarginMs: opts.cancelMarginMs,
    asset,
    assetSymbol: info.symbol,
    assetDecimals: info.decimals,
    notify: (circleId, kind, data) => {
      const msg = JSON.stringify({ circleId, kind, ...data, at: new Date().toISOString() });
      for (const send of subscribers.get(circleId) ?? []) send(msg);
    },
  });

  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 64 * 1024 });
  await app.register(cors, {
    origin: opts.webOrigin ? opts.webOrigin.split(",").map((s) => s.trim()) : true,
  });
  await app.register(rateLimit, { max: 300, timeWindow: "1 minute" });
  await app.register(websocket);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) return reply.status(err.status).send({ error: err.code, message: err.message });
    if (err instanceof z.ZodError) {
      return reply.status(400).send({ error: "invalid", message: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) app.log.error(err);
    return reply.status(status).send({ error: "error", message: status >= 500 ? "Something went wrong" : (err as Error).message });
  });

  const actor = (req: FastifyRequest): Promise<Actor> =>
    service.authenticate(req.headers.authorization?.replace(/^Bearer\s+/i, ""));
  const ok = (reply: FastifyReply, v: unknown) => reply.send(json(v));

  const memberInput = z.object({
    displayName: z.string().min(1).max(40),
    phone: z.string().min(6).max(24),
    nodePubkey: z.string(),
    joinNonce: z.string(),
    stallName: z.string().max(40).optional(),
  });

  app.get("/health", async () => ({ ok: true, chain: network().chain, asset: info.name }));

  // What a browser wallet needs to join this Aldgate network.
  let hubPubkey: string | null = null;
  app.get("/network", async (_req, reply) => {
    if (!hubPubkey && opts.hubRpcUrl) {
      hubPubkey = await fetch(opts.hubRpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "node_info", params: [] }),
      })
        .then((r) => r.json() as Promise<{ result?: { pubkey?: string; node_id?: string } }>)
        .then((j) => j.result?.pubkey ?? j.result?.node_id ?? null)
        .catch(() => null);
    }
    const n = network();
    return reply.header("cache-control", "public, max-age=60").send({
      chain: n.chain,
      currency: n.currency,
      asset: { name: info.name, symbol: info.symbol, decimals: info.decimals, script: info.script },
      hubWss: opts.hubWss ?? null,
      hubPubkey,
      explorer: n.explorer,
    });
  });

  app.post("/circles", async (req, reply) => {
    const b = z.object({
      name: z.string().min(1).max(60),
      shareIdr: z.coerce.bigint(),
      size: z.number().int(),
      orderMode: z.enum(["fixed", "kocok", "lelang"]),
      windowSeconds: z.number().int(),
      keyMode: z.enum(["payer", "coordinator"]).optional(),
      guarantee: z.boolean().optional(),
      feeIdr: z.coerce.bigint().optional(),
      cadence: z.enum(["week", "month"]).optional(),
      firstMeetAt: z.coerce.date().optional(),
      treasurer: memberInput,
    }).parse(req.body);
    return ok(reply, await service.createCircle(b));
  });

  app.get<{ Params: { code: string } }>("/invites/:code", async (req, reply) =>
    ok(reply, await service.circleByInvite(req.params.code)));

  app.post<{ Params: { code: string } }>("/invites/:code/join", async (req, reply) =>
    ok(reply, await service.joinCircle(req.params.code, memberInput.parse(req.body))));

  // Public numbers for the website's live counters, computed from the ledger.
  app.get("/stats", async (_req, reply) => {
    const rows = await db
      .select({ type: eventsTable.type, n: sql<number>`count(*)::int` })
      .from(eventsTable)
      .groupBy(eventsTable.type);
    const n = (t: string) => rows.find((r) => r.type === t)?.n ?? 0;
    const settle = await db.execute(sql`
      select percentile_cont(0.5) within group (order by extract(epoch from s.at - o.at)) as med
      from events s join events o on o.circle_id = s.circle_id and o.type = 'round_opened'
        and (o.payload->>'round') = (s.payload->>'round')
        and o.seq = (select max(seq) from events x where x.circle_id = s.circle_id and x.type = 'round_opened' and x.seq < s.seq)
      where s.type = 'round_settled'`);
    const med = Number((settle as unknown as { rows?: { med: number | null }[] }).rows?.[0]?.med ?? 0);
    return reply.header("cache-control", "public, max-age=3").send({
      roundsSettled: n("round_settled"),
      sharesSettled: n("share_settled"),
      sharesRefunded: n("share_refunded"),
      ledgerEvents: rows.reduce((a, r) => a + r.n, 0),
      medianSettleSeconds: Math.round(med * 10) / 10,
    });
  });

  const surveyInput = z.object({
    role: z.enum(["member", "treasurer", "never", "other"]),
    groups: z.enum(["0", "1", "2-3", "4+"]),
    share: z.enum(["<100k", "100-500k", "500k-1m", ">1m"]),
    problems: z.array(z.enum(["treasurer_ran", "late_payers", "early_winner_quit", "record_disputes", "cash_hassle", "none"])).max(6),
    wouldUse: z.number().int().min(1).max(5),
    worry: z.string().max(400).optional(),
    region: z.string().max(60).optional(),
  });
  app.post("/survey", { config: { rateLimit: { max: 5, timeWindow: "1 hour" } } }, async (req, reply) => {
    const answers = surveyInput.parse(req.body);
    await db.insert(surveys).values({ id: newId("sv"), answers });
    return reply.status(201).send({ ok: true });
  });
  app.get("/survey/summary", async (_req, reply) => {
    const rows = await db.select({ answers: surveys.answers }).from(surveys);
    const count = (k: string) => {
      const m: Record<string, number> = {};
      for (const r of rows) {
        const v = (r.answers as Record<string, unknown>)[k];
        for (const x of Array.isArray(v) ? v : [v]) m[String(x)] = (m[String(x)] ?? 0) + 1;
      }
      return m;
    };
    return reply.send({ responses: rows.length, role: count("role"), problems: count("problems"), wouldUse: count("wouldUse") });
  });

  app.get("/me", async (req, reply) => {
    const a = await actor(req);
    return ok(reply, { ...a, circle: await service.circleView(a.circleId, a), mine: await service.myContribution(a) });
  });

  app.get<{ Params: { id: string } }>("/circles/:id", async (req, reply) => {
    let viewer: Actor | undefined;
    if (req.headers.authorization) viewer = await actor(req);
    return ok(reply, await service.circleView(req.params.id, viewer));
  });

  app.get<{ Params: { id: string } }>("/circles/:id/ledger", async (req, reply) =>
    ok(reply, await service.ledger(req.params.id)));

  app.post("/circle/start", async (req, reply) => {
    await service.startCircle(await actor(req));
    return ok(reply, { ok: true });
  });
  app.post("/round/open", async (req, reply) => {
    await service.openRound(await actor(req));
    return ok(reply, { ok: true });
  });
  app.post("/round/cancel", async (req, reply) => {
    await service.cancelRound(await actor(req), "treasurer");
    return ok(reply, { ok: true });
  });

  // Recipient node
  app.get("/round/invoice-requests", async (req, reply) => ok(reply, await service.invoiceRequests(await actor(req))));
  app.post<{ Params: { id: string } }>("/contributions/:id/invoice", async (req, reply) => {
    const { invoice } = z.object({ invoice: z.string().min(10).max(4000) }).parse(req.body);
    await service.submitInvoice(await actor(req), req.params.id, invoice);
    return ok(reply, { ok: true });
  });
  app.post<{ Params: { id: string } }>("/contributions/:id/receiver-status", async (req, reply) => {
    const { status } = z.object({ status: z.enum(["Open", "Received", "Paid", "Cancelled", "Expired"]) }).parse(req.body);
    await service.receiverStatus(await actor(req), req.params.id, status);
    return ok(reply, { ok: true });
  });
  app.post("/round/release", async (req, reply) => ok(reply, await service.release(await actor(req))));
  app.get("/round/cancel-list", async (req, reply) => ok(reply, await service.cancelList(await actor(req))));

  // Payer node
  app.get("/round/mine", async (req, reply) => ok(reply, await service.myContribution(await actor(req))));
  app.post<{ Params: { id: string } }>("/contributions/:id/payer-status", async (req, reply) => {
    const b = z.object({ status: z.enum(["Created", "Inflight", "Success", "Failed"]), error: z.string().optional() }).parse(req.body);
    await service.payerStatus(await actor(req), req.params.id, b.status, b.error);
    return ok(reply, { ok: true });
  });
  // Payer key mode: the payer's node commits its hash, and reveals the key only
  // after the signed hub attestation shows every share locked.
  app.post<{ Params: { id: string } }>("/contributions/:id/hash", async (req, reply) => {
    const { paymentHash } = z.object({ paymentHash: z.string() }).parse(req.body);
    await service.submitHash(await actor(req), req.params.id, paymentHash);
    return ok(reply, { ok: true });
  });
  app.post<{ Params: { id: string } }>("/contributions/:id/preimage", async (req, reply) => {
    const { preimage } = z.object({ preimage: z.string() }).parse(req.body);
    await service.revealPreimage(await actor(req), req.params.id, preimage);
    return ok(reply, { ok: true });
  });
  app.get<{ Params: { id: string } }>("/circles/:id/attestation", async (req, reply) =>
    ok(reply, { attestor: service.attestorKey, attestation: await service.attestation(req.params.id) }));
  app.get("/attestor", async () => ({ publicKey: service.attestorKey, scheme: "ed25519", message: "aldgate-attest-v1|round|attempt|recipient|sorted hashes|at" }));

  // Jaminan bergulir
  const status5 = z.enum(["Open", "Received", "Paid", "Cancelled", "Expired"]);
  app.get("/guarantees/requests", async (req, reply) => ok(reply, await service.guaranteeRequests(await actor(req))));
  app.get("/guarantees/actions", async (req, reply) => ok(reply, await service.guaranteeActions(await actor(req))));
  app.get("/guarantees/mine", async (req, reply) => ok(reply, await service.myGuarantees(await actor(req))));
  app.post<{ Params: { id: string } }>("/guarantees/:id/invoice", async (req, reply) => {
    const { invoice } = z.object({ invoice: z.string().min(10).max(4000) }).parse(req.body);
    await service.submitGuaranteeInvoice(await actor(req), req.params.id, invoice);
    return ok(reply, { ok: true });
  });
  app.post<{ Params: { id: string } }>("/guarantees/:id/receiver-status", async (req, reply) => {
    const { status } = z.object({ status: status5 }).parse(req.body);
    await service.guaranteeReceiverStatus(await actor(req), req.params.id, status);
    return ok(reply, { ok: true });
  });
  app.post<{ Params: { id: string } }>("/guarantees/:id/payer-status", async (req, reply) => {
    const { status } = z.object({ status: z.enum(["Created", "Inflight", "Success", "Failed"]) }).parse(req.body);
    await service.guaranteePayerStatus(await actor(req), req.params.id, status);
    return ok(reply, { ok: true });
  });

  // Arisan lelang
  app.post("/bids/commit", async (req, reply) => {
    const { commitment } = z.object({ commitment: z.string() }).parse(req.body);
    await service.commitBid(await actor(req), commitment);
    return ok(reply, { ok: true });
  });
  app.post("/bids/close", async (req, reply) => {
    await service.closeBids(await actor(req));
    return ok(reply, { ok: true });
  });
  app.post("/bids/reveal", async (req, reply) => {
    const b = z.object({ discountBase: z.coerce.bigint(), salt: z.string() }).parse(req.body);
    await service.revealBid(await actor(req), b.discountBase, b.salt);
    return ok(reply, { ok: true });
  });
  app.post("/bids/finish", async (req, reply) => {
    await service.finishBids(await actor(req));
    return ok(reply, { ok: true });
  });

  // Proof and reputation
  app.get<{ Params: { id: string } }>("/circles/:id/evidence", async (req, reply) =>
    reply.header("content-disposition", `inline; filename="aldgate-${req.params.id}.json"`).send(json(await service.evidence(req.params.id))));
  app.get<{ Params: { pubkey: string } }>("/rapor/:pubkey", async (req, reply) => ok(reply, await service.rapor(req.params.pubkey)));

  // Spending inside the circle
  app.post("/spends", async (req, reply) => {
    const b = z.object({ fromMemberId: z.string(), invoice: z.string().min(10).max(4000), memo: z.string().max(80).optional() }).parse(req.body);
    return ok(reply, await service.requestSpend(await actor(req), b));
  });
  app.post<{ Params: { id: string } }>("/spends/:id/result", async (req, reply) => {
    const { status } = z.object({ status: z.enum(["paid", "failed"]) }).parse(req.body);
    await service.spendResult(await actor(req), req.params.id, status);
    return ok(reply, { ok: true });
  });

  // Live updates: ws://host/ws?circle=<id>. Public, carries only "changed" pings;
  // clients refetch what they are allowed to see.
  app.get("/ws", { websocket: true }, (socket, req) => {
    const circleId = (req.query as { circle?: string }).circle;
    if (!circleId) return socket.close(1008, "circle required");
    const send = (m: string) => socket.send(m);
    const set = subscribers.get(circleId) ?? new Set();
    set.add(send);
    subscribers.set(circleId, set);
    socket.send(JSON.stringify({ circleId, kind: "hello" }));
    const ping = setInterval(() => socket.ping(), 25_000);
    socket.on("close", () => {
      clearInterval(ping);
      set.delete(send);
    });
  });

  const timer = setInterval(() => service.sweep().catch((e) => app.log.error(e)), opts.sweepMs ?? 15_000);
  app.addHook("onClose", async () => {
    clearInterval(timer);
    await close();
  });
  if (opts.demoRoom) registerDemoRoom(app, service, { ...opts.demoRoom, asset });
  if (opts.hubRpcUrl) registerRouteHints(app, opts.hubRpcUrl);
  registerPush(app, {
    db,
    dataDir: opts.dataDir,
    webUrl: (opts.webOrigin ?? "").split(",").map((s) => s.trim()).find((s) => s.startsWith("https://")) ?? "https://aldgate-five.vercel.app",
    authenticate: (t) => service.authenticate(t),
  });
  const openQueue = opts.hubRpcUrl ? hubOpenQueue(opts.hubRpcUrl) : undefined;
  if (openQueue) registerHubQueue(app, openQueue);
  if (opts.hubRpcUrl && opts.hubSweep !== false) {
    const stop = sweepStuckOpens(opts.hubRpcUrl, (m) => app.log.warn(m));
    app.addHook("onClose", async () => stop());
  }
  if (opts.hubRpcUrl && network().chain === "testnet" && opts.topup !== false) registerTopup(app, opts.hubRpcUrl, opts.dataDir, openQueue);
  return { app, service };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop()!);
if (isMain) {
  const secret = process.env.COORDINATOR_SECRET;
  if (!secret) {
    console.error("Set COORDINATOR_SECRET (at least 16 characters)");
    process.exit(1);
  }
  const { app } = await buildServer({
    secret,
    databaseUrl: process.env.DATABASE_URL,
    dataDir: process.env.DATA_DIR ?? "./data",
    hubRpcUrl: process.env.HUB_RPC_URL,
    chain: parseChain(process.env.ALDGATE_CHAIN),
    asset: process.env.ASSET as AssetName | undefined,
    hubWss: process.env.HUB_WSS,
    webOrigin: process.env.WEB_ORIGIN,
    witness: process.env.HUB_WITNESS !== "off",
    attestorSecret: process.env.ATTESTOR_SECRET,
    fees: process.env.PLATFORM_FEES === "on",
    jitInbound: process.env.JIT_INBOUND === "on",
    // DEMO_NODES={"bots":[{"name":"citra","rpcUrl":"..."},...],"judge":{"name":"hub","rpcUrl":"..."}}
    demoRoom: process.env.DEMO_NODES
      ? { selfUrl: `http://127.0.0.1:${process.env.PORT ?? 8787}`, ...JSON.parse(process.env.DEMO_NODES) }
      : undefined,
    logger: true,
  });
  await app.listen({ host: process.env.HOST ?? "0.0.0.0", port: Number(process.env.PORT ?? 8787) });
}
