// Web push for members.
//
// Arisan lives on phones. Nobody keeps a tab open for a week waiting for their
// turn, so the coordinator tells them when something needs them:
//   - a round starts collecting: "time to pay" to every payer
//   - all shares are locked: "your pot is ready, open Aldgate to receive it"
//     to the recipient (their browser node settles when the page opens)
//   - a round pays out or is refunded: everyone
//   - six hours before a window closes: payers who have not locked yet
//   - the treasurer presses "Ingatkan" on someone
//
// It reads the circle's own event log, so no money path is touched. Keys and
// subscriptions are files in the data dir. A push says what happened and links
// to the circle; it never carries an amount someone could act on blindly.

import fs from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { and, asc, eq, gte, inArray } from "drizzle-orm";
import webpush, { type PushSubscription } from "web-push";
import { z } from "zod";
import type { Db } from "./db.js";
import { circles, contributions, events, members, rounds } from "./schema.js";

type Text = { id: string; en: string };
type Note = { title: Text; body: Text; url: string; tag: string };
type Actor = { memberId: string; circleId: string; isTreasurer: boolean };

const REMIND_BEFORE_MS = 6 * 3600_000;
const subSchema = z.object({
  endpoint: z.string().url().max(1000),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

export function registerPush(app: FastifyInstance, o: {
  db: Db;
  dataDir?: string;
  webUrl: string;
  authenticate: (token: string | undefined) => Promise<Actor>;
}) {
  // Without a data dir (tests) everything stays in memory.
  const dir = o.dataDir;
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const file = (name: string) => (dir ? path.join(dir, name) : null);
  const keyFile = file("vapid.json");
  const subFile = file("push-subs.json");
  const stateFile = file("push-state.json");

  let keys: { publicKey: string; privateKey: string };
  if (keyFile && fs.existsSync(keyFile)) keys = JSON.parse(fs.readFileSync(keyFile, "utf8"));
  else {
    keys = webpush.generateVAPIDKeys();
    if (keyFile) fs.writeFileSync(keyFile, JSON.stringify(keys), { mode: 0o600 });
  }
  webpush.setVapidDetails("https://github.com/angelraph/aldgate", keys.publicKey, keys.privateKey);

  const read = <T>(f: string | null, d: T): T => {
    if (!f) return d;
    try { return JSON.parse(fs.readFileSync(f, "utf8")) as T; } catch { return d; }
  };
  const subs = read<Record<string, PushSubscription[]>>(subFile, {});
  const state = read<{ lastAt: string; seenAtLast: string[]; reminded: string[]; nudged: Record<string, number> }>(stateFile, {
    lastAt: new Date().toISOString(), seenAtLast: [], reminded: [], nudged: {},
  });
  state.seenAtLast ??= [];
  const save = () => {
    if (!subFile || !stateFile) return;
    fs.writeFileSync(subFile, JSON.stringify(subs), { mode: 0o600 });
    fs.writeFileSync(stateFile, JSON.stringify({ ...state, reminded: state.reminded.slice(-2000) }));
  };

  const send = async (memberIds: string[], note: Note) => {
    let changed = false;
    for (const id of memberIds) {
      const list = subs[id] ?? [];
      for (const s of [...list]) {
        try {
          await webpush.sendNotification(s, JSON.stringify(note), { TTL: 24 * 3600, urgency: "high" });
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          // 404/410: the browser dropped this subscription.
          if (code === 404 || code === 410) {
            subs[id] = (subs[id] ?? []).filter((x) => x.endpoint !== s.endpoint);
            changed = true;
          } else app.log.warn({ code }, "push failed");
        }
      }
    }
    if (changed) save();
  };

  const link = (circleId: string) => `${o.webUrl}/l/${circleId}`;

  app.get("/push/key", async () => ({ publicKey: keys.publicKey }));

  app.post("/push/subscribe", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req) => {
    const actor = await o.authenticate(req.headers.authorization?.replace(/^Bearer\s+/i, ""));
    const sub = subSchema.parse((req.body as { subscription?: unknown })?.subscription);
    const list = (subs[actor.memberId] ?? []).filter((s) => s.endpoint !== sub.endpoint);
    subs[actor.memberId] = [...list, sub as PushSubscription].slice(-5);
    save();
    return { ok: true };
  });

  app.post("/push/unsubscribe", async (req) => {
    const actor = await o.authenticate(req.headers.authorization?.replace(/^Bearer\s+/i, ""));
    const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(req.body);
    subs[actor.memberId] = (subs[actor.memberId] ?? []).filter((s) => s.endpoint !== endpoint);
    save();
    return { ok: true };
  });

  // The treasurer's "Ingatkan" button. Once every 10 minutes per member.
  app.post("/push/remind/:memberId", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const actor = await o.authenticate(req.headers.authorization?.replace(/^Bearer\s+/i, ""));
    const { memberId } = req.params as { memberId: string };
    const [m] = await o.db.select().from(members).where(eq(members.id, memberId));
    if (!actor.isTreasurer || !m || m.circleId !== actor.circleId) {
      return reply.status(403).send({ error: "forbidden", message: "Only the treasurer of this circle can send reminders." });
    }
    const last = state.nudged[memberId] ?? 0;
    if (Date.now() - last < 10 * 60_000) return { sent: false, reason: "recent", hasDevice: (subs[memberId] ?? []).length > 0 };
    state.nudged[memberId] = Date.now();
    save();
    const [c] = await o.db.select().from(circles).where(eq(circles.id, actor.circleId));
    await send([memberId], {
      title: { id: `Pengingat dari bendahara ${c?.name ?? ""}`.trim(), en: `Reminder from the ${c?.name ?? ""} treasurer`.trim() },
      body: { id: "Setoranmu belum terkunci. Buka Aldgate dan bayar dari dompetmu.", en: "Your share is not locked yet. Open Aldgate and pay from your wallet." },
      url: link(actor.circleId),
      tag: `remind-${memberId}`,
    });
    return { sent: true, hasDevice: (subs[memberId] ?? []).length > 0 };
  });

  const roundOf = async (circleId: string, number: unknown) => {
    const list = await o.db.select().from(rounds)
      .where(and(eq(rounds.circleId, circleId), eq(rounds.number, Number(number))));
    return list.sort((a, b) => b.attempt - a.attempt)[0];
  };
  const memberIdsOf = async (circleId: string) =>
    (await o.db.select({ id: members.id }).from(members).where(eq(members.circleId, circleId))).map((m) => m.id);

  const onEvent = async (circleId: string, type: string, payload: Record<string, unknown>) => {
    const [c] = await o.db.select().from(circles).where(eq(circles.id, circleId));
    if (!c) return;
    const name = c.name;
    const url = link(circleId);
    if (type === "collecting") {
      const r = await roundOf(circleId, payload.round);
      if (!r) return;
      const payers = (await memberIdsOf(circleId)).filter((id) => id !== r.recipientId);
      await send(payers, {
        title: { id: `${name}: waktunya setor`, en: `${name}: time to pay` },
        body: { id: `Putaran ${r.number} sudah dibuka. Setoranmu terkunci untuk penerima dan kembali sendiri kalau putaran tidak lengkap.`, en: `Round ${r.number} is open. Your share is locked for the recipient and comes back on its own if the round does not complete.` },
        url, tag: `collect-${r.id}`,
      });
    } else if (type === "round_ready") {
      const r = await roundOf(circleId, payload.round);
      if (!r) return;
      await send([r.recipientId], {
        title: { id: `${name}: pot kamu sudah terkumpul`, en: `${name}: your pot is ready` },
        body: { id: "Semua setoran sudah terkunci. Buka Aldgate untuk menerimanya ke dompetmu.", en: "Every share is locked. Open Aldgate to receive it into your wallet." },
        url, tag: `ready-${r.id}`,
      });
    } else if (type === "round_settled") {
      await send(await memberIdsOf(circleId), {
        title: { id: `${name}: putaran ${payload.round} lunas`, en: `${name}: round ${payload.round} paid out` },
        body: { id: "Semua setoran dilunasi bersama ke penerima giliran ini.", en: "Every share was paid out together to this round's recipient." },
        url, tag: `settled-${circleId}-${payload.round}`,
      });
    } else if (type === "round_cancelled") {
      await send(await memberIdsOf(circleId), {
        title: { id: `${name}: putaran ${payload.round} dibatalkan`, en: `${name}: round ${payload.round} cancelled` },
        body: { id: "Putaran tidak lengkap, jadi setiap setoran kembali ke pengirimnya. Tidak ada yang hilang.", en: "The round did not complete, so every share went back to its sender. Nothing was lost." },
        url, tag: `cancelled-${circleId}-${payload.round}`,
      });
    } else if (type === "circle_started") {
      await send(await memberIdsOf(circleId), {
        title: { id: `${name} sudah dimulai`, en: `${name} has started` },
        body: { id: "Bendahara memulai arisan. Kamu akan diberi tahu saat waktunya setor.", en: "The treasurer started the circle. You will be told when it is time to pay." },
        url, tag: `started-${circleId}`,
      });
    }
  };

  const remindLate = async () => {
    const open = await o.db.select().from(rounds).where(eq(rounds.status, "collecting"));
    const soon = open.filter((r) => r.closesAt && r.closesAt.getTime() - Date.now() < REMIND_BEFORE_MS && r.closesAt.getTime() > Date.now());
    if (soon.length === 0) return;
    const cs = await o.db.select().from(contributions).where(inArray(contributions.roundId, soon.map((r) => r.id)));
    for (const r of soon) {
      const late = cs.filter((x) => x.roundId === r.id && !["locked", "settled", "covered"].includes(x.status))
        .map((x) => x.memberId)
        .filter((id) => !state.reminded.includes(`${r.id}:${id}`));
      if (late.length === 0) continue;
      const [c] = await o.db.select().from(circles).where(eq(circles.id, r.circleId));
      const hours = Math.max(1, Math.round((r.closesAt!.getTime() - Date.now()) / 3600_000));
      await send(late, {
        title: { id: `${c?.name ?? "Arisan"}: tinggal ${hours} jam`, en: `${c?.name ?? "Circle"}: ${hours} hours left` },
        body: { id: "Setoranmu belum terkunci. Kalau putaran tidak lengkap, semua setoran kembali dan giliran diulang.", en: "Your share is not locked yet. If the round does not complete, every share goes back and the round is redone." },
        url: link(r.circleId), tag: `late-${r.id}`,
      });
      state.reminded.push(...late.map((id) => `${r.id}:${id}`));
      save();
    }
  };

  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      // >= plus the ids already seen at that instant, so two events written in
      // the same millisecond are never skipped or sent twice.
      const rows = await o.db.select().from(events).where(gte(events.at, new Date(state.lastAt))).orderBy(asc(events.at)).limit(500);
      const fresh = rows.filter((e) => !(e.at.toISOString() === state.lastAt && state.seenAtLast.includes(e.id)));
      for (const e of fresh) {
        await onEvent(e.circleId, e.type, e.payload as Record<string, unknown>).catch((err) => app.log.warn(err, "push event"));
        const at = e.at.toISOString();
        if (at !== state.lastAt) state.seenAtLast = [];
        state.lastAt = at;
        state.seenAtLast.push(e.id);
      }
      if (fresh.length) save();
      await remindLate();
    } catch (err) {
      app.log.warn(err, "push tick");
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void tick(), 5000);
  app.addHook("onClose", async () => clearInterval(timer));
}
