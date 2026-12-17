// The judge room: a live arisan with bot members on real Fiber nodes.
//
// A visitor presses "Mulai" and gets a 4 member circle on testnet: Citra
// (treasurer, takes this round's pot), Ani and Budi are bots that pay on their
// own, and the fourth seat is the visitor's, paid from a labelled demo wallet
// (Aldgate's hub node) when they press "Bayar". With "someone vanishes" on,
// Budi never pays; when the short demo window ends, Citra closes the round and
// every share that was locked goes back to its payer.
//
// One room runs at a time because the bots share nodes. A second visitor gets
// the room that is already running and can watch it.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { CoordinatorApi, MemberAgent, type AgentClient, type FiberScript } from "@aldgate/fiber";
import { FiberRpcClient } from "@fiber-pay/sdk";
import type { Service } from "./service.js";

export interface DemoNode {
  name: string;
  rpcUrl: string;
}

export interface DemoRoomOptions {
  /** This coordinator's own base URL, used by the bot agents. */
  selfUrl: string;
  /** Citra (treasurer and recipient), Ani, Budi. */
  bots: [DemoNode, DemoNode, DemoNode];
  /** The visitor's seat. Labelled as a demo wallet in the UI. */
  judge: DemoNode;
  asset: FiberScript | null;
  /** IDR per share; 16500 is about 1 CKB at the demo rate. */
  shareIdr?: string;
  /** How long the vanish demo waits for the missing payer. */
  vanishAfterMs?: number;
  /** Rooms are dropped this long after they finish. */
  keepMs?: number;
}

type Phase = "starting" | "waiting_you" | "collecting" | "settling" | "settled" | "refunding" | "refunded" | "failed";

interface Room {
  id: string;
  circleId: string;
  vanish: boolean;
  phase: Phase;
  createdAt: number;
  judgePaidAt: number | null;
  finishedAt: number | null;
  log: { at: string; text: string; en: string }[];
  agents: MemberAgent[];
  judgeOpts: { autoPay: boolean };
  treasurer: CoordinatorApi;
}

const hex32 = () => "0x" + randomBytes(32).toString("hex");

export function registerDemoRoom(app: FastifyInstance, service: Service, o: DemoRoomOptions) {
  const rooms = new Map<string, Room>();
  let current: Room | null = null;
  const vanishAfter = o.vanishAfterMs ?? 25_000;
  const keepMs = o.keepMs ?? 10 * 60_000;
  const anon = new CoordinatorApi(o.selfUrl);
  const node = (n: DemoNode) => new FiberRpcClient({ url: n.rpcUrl, timeout: 60_000 }) as unknown as AgentClient;
  const pubkeys = new Map<string, string>();
  const pubkey = async (n: DemoNode) => {
    if (!pubkeys.has(n.name)) pubkeys.set(n.name, String((await (node(n) as unknown as FiberRpcClient).nodeInfo()).pubkey));
    return pubkeys.get(n.name)!;
  };
  // Every line carries both languages; the page shows the visitor's.
  const say = (r: Room, text: string, en: string = text) => {
    r.log.push({ at: new Date().toISOString(), text, en });
    if (r.log.length > 60) r.log.shift();
  };

  async function create(vanish: boolean): Promise<Room> {
    const [citra, ani, budi] = o.bots;
    const created = await anon.call<{ circleId: string; memberId: string; token: string }>("POST", "/circles", {
      name: vanish ? "Ruang Juri: ada yang menghilang" : "Ruang Juri",
      shareIdr: o.shareIdr ?? "16500",
      size: 4,
      orderMode: "fixed",
      keyMode: "payer",
      windowSeconds: 600,
      treasurer: { displayName: "Citra (bot)", phone: "0812-9000-0003", nodePubkey: await pubkey(citra), joinNonce: hex32() },
    });
    const treasurer = anon.withToken(created.token);
    const { inviteCode } = await treasurer.call<{ inviteCode: string }>("GET", `/circles/${created.circleId}`);
    const join = async (displayName: string, phone: string, n: DemoNode) =>
      anon.withToken((await anon.call<{ token: string }>("POST", `/invites/${inviteCode}/join`, { displayName, phone, nodePubkey: await pubkey(n), joinNonce: hex32() })).token);
    const aniApi = await join("Ani (bot)", "0812-9000-0001", ani);
    const budiApi = await join("Budi (bot)", "0812-9000-0002", budi);
    const youApi = await join("Kamu / You (demo)", "0812-9000-0009", o.judge);

    const room: Room = {
      id: "room_" + randomBytes(6).toString("hex"),
      circleId: created.circleId,
      vanish,
      phase: "starting",
      createdAt: Date.now(),
      judgePaidAt: null,
      finishedAt: null,
      log: [],
      agents: [],
      judgeOpts: { autoPay: false },
      treasurer,
    };
    const mk = (api: CoordinatorApi, n: DemoNode, label: string, opts: { autoPay: boolean }) => {
      const agentOpts = { api, node: node(n), asset: o.asset, autoSettle: true, autoPay: opts.autoPay, autoFee: false, autoGuarantee: false, log: (m: string) => {
        if (/paid|settled|cancel|reveal|refund/i.test(m)) say(room, `${label}: ${m}`);
      } };
      if (n === o.judge) room.judgeOpts = agentOpts;
      return new MemberAgent(agentOpts);
    };
    room.agents = [
      mk(treasurer, citra, "Citra", { autoPay: true }),
      mk(aniApi, ani, "Ani", { autoPay: true }),
      ...(vanish ? [] : [mk(budiApi, budi, "Budi", { autoPay: true })]),
      mk(youApi, o.judge, "Kamu", { autoPay: false }),
    ];
    await treasurer.call("POST", "/circle/start");
    await treasurer.call("POST", "/round/open");
    room.phase = "waiting_you";
    say(room, vanish ? "Putaran dibuka. Budi tidak akan membayar." : "Putaran dibuka. Citra menerima pot putaran ini.", vanish ? "Round opened. Budi will not pay." : "Round opened. Citra receives this round's pot.");
    rooms.set(room.id, room);
    return room;
  }

  async function tick(room: Room) {
    for (const a of room.agents) await a.step().catch(() => undefined);
    const view = await service.circleView(room.circleId);
    const r = view.rounds.filter((x) => x.number === 1).sort((a, b) => b.attempt - a.attempt).at(-1) ?? view.rounds[0];
    const first = view.rounds.find((x) => x.number === 1 && x.attempt === 1);
    if (!r || !first) return;
    const prev = room.phase;
    if (first.status === "settled") room.phase = "settled";
    else if (first.status === "cancelled") room.phase = "refunded";
    else if (first.status === "cancelling") room.phase = "refunding";
    else if (first.status === "settling" || first.status === "ready") room.phase = "settling";
    else if (room.judgePaidAt) room.phase = "collecting";
    if (prev !== room.phase) {
      const text: Partial<Record<Phase, [string, string]>> = {
        settling: ["Semua setoran terkunci dan disaksikan hub. Kunci dibuka.", "Every share is locked and witnessed by the hub. Keys released."],
        settled: ["Lunas. Pot sampai ke Citra.", "Settled. The pot reached Citra."],
        refunding: ["Budi tidak membayar. Putaran dibatalkan, setiap setoran dibuka kembali.", "Budi did not pay. The round is cancelled and every share is released."],
        refunded: ["Semua uang sudah kembali ke penyetornya.", "Every share is back with the person who paid it."],
      };
      const t = text[room.phase];
      if (t) say(room, t[0], t[1]);
    }
    if (["settled", "refunded"].includes(room.phase) && !room.finishedAt) room.finishedAt = Date.now();
    // Vanish demo: once the visitor paid and the wait is over, the treasurer
    // closes the round instead of making the visitor wait the full window.
    if (room.vanish && room.judgePaidAt && Date.now() - room.judgePaidAt > vanishAfter && ["invoicing", "collecting"].includes(first.status)) {
      await room.treasurer.call("POST", "/round/cancel").catch(() => undefined);
    }
    // Nobody pressed pay: close the room after five minutes.
    if (!room.judgePaidAt && Date.now() - room.createdAt > 5 * 60_000 && ["invoicing", "collecting"].includes(first.status)) {
      await room.treasurer.call("POST", "/round/cancel").catch(() => undefined);
    }
  }

  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      for (const room of rooms.values()) {
        if (room.finishedAt && Date.now() - room.finishedAt > keepMs) {
          rooms.delete(room.id);
          if (current === room) current = null;
          continue;
        }
        // Keep stepping a while after the finish so the refunds and settles complete.
        if (room.finishedAt && Date.now() - room.finishedAt > 60_000) continue;
        await tick(room).catch(() => { room.phase = room.phase === "starting" ? "failed" : room.phase; });
      }
    } finally {
      running = false;
    }
  }, 1500);
  app.addHook("onClose", async () => clearInterval(timer));

  const publicRoom = async (room: Room) => ({
    id: room.id,
    circleId: room.circleId,
    vanish: room.vanish,
    phase: room.phase,
    youPaid: !!room.judgePaidAt,
    log: room.log,
    circle: await service.circleView(room.circleId),
  });

  let creating: Promise<Room> | null = null;
  app.post("/demo/rooms", async (req, reply) => {
    const { vanish } = z.object({ vanish: z.boolean().default(false) }).parse(req.body ?? {});
    if (current && !(current.finishedAt && ["settled", "refunded", "failed"].includes(current.phase))) {
      return reply.status(409).send({ error: "busy", message: "Ruang lain sedang berjalan. Tonton dulu.", room: await publicRoom(current) });
    }
    try {
      creating ??= create(vanish);
      current = await creating;
    } finally {
      creating = null;
    }
    return reply.send(JSON.parse(JSON.stringify(await publicRoom(current), (_k, x) => (typeof x === "bigint" ? x.toString() : x))));
  });

  app.get("/demo/rooms/current", async (_req, reply) => {
    if (!current) return reply.send({ room: null });
    return reply.send(JSON.parse(JSON.stringify({ room: await publicRoom(current) }, (_k, x) => (typeof x === "bigint" ? x.toString() : x))));
  });

  app.get<{ Params: { id: string } }>("/demo/rooms/:id", async (req, reply) => {
    const room = rooms.get(req.params.id);
    if (!room) return reply.status(404).send({ error: "not_found", message: "Room not found" });
    return reply.send(JSON.parse(JSON.stringify(await publicRoom(room), (_k, x) => (typeof x === "bigint" ? x.toString() : x))));
  });

  app.post<{ Params: { id: string } }>("/demo/rooms/:id/pay", async (req, reply) => {
    const room = rooms.get(req.params.id);
    if (!room) return reply.status(404).send({ error: "not_found", message: "Room not found" });
    if (!room.judgePaidAt) {
      room.judgePaidAt = Date.now();
      room.judgeOpts.autoPay = true;
      say(room, "Kamu menekan Bayar. Setoranmu dikunci di Fiber.", "You pressed Pay. Your share is locked on Fiber.");
    }
    return reply.send({ ok: true });
  });
}
