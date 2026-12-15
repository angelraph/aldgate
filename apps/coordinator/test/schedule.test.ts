import { describe, expect, it, beforeAll } from "vitest";
import { randomBytes } from "node:crypto";
import type { Db } from "../src/db.js";
import { openDb } from "../src/db.js";
import { Vault } from "../src/crypto.js";
import { Service } from "../src/service.js";

const hex32 = () => "0x" + randomBytes(32).toString("hex");
const pubkey = () => "02" + randomBytes(32).toString("hex");

let db: Db;
beforeAll(async () => {
  db = (await openDb()).db;
}, 60_000);

describe("schedule", () => {
  it("opens each round on its own, one window before the meeting", async () => {
    let clock = new Date("2026-12-15T08:00:00Z");
    const svc = new Service({ db, vault: new Vault("test-secret-0123456789"), asset: null, now: () => clock });
    const firstMeet = new Date("2026-12-22T12:00:00Z");
    const created = await svc.createCircle({
      name: "Arisan jadwal", shareIdr: 100_000n, size: 3, orderMode: "fixed", windowSeconds: 2 * 86400,
      keyMode: "coordinator", cadence: "week", firstMeetAt: firstMeet,
      treasurer: { displayName: "Bu Sari", phone: "0812-2222-0001", nodePubkey: pubkey(), joinNonce: hex32() },
    });
    const t = await svc.authenticate(created.token);
    const code = (await svc.circleView(created.circleId, t)).inviteCode!;
    for (const i of [2, 3]) {
      await svc.joinCircle(code, { displayName: `A${i}`, phone: `0812-2222-000${i}`, nodePubkey: pubkey(), joinNonce: hex32() });
    }
    await svc.startCircle(t);

    let view = await svc.circleView(created.circleId, t);
    expect(view.cadence).toBe("week");
    expect(view.nextOpensAt).toBe("2026-12-20T12:00:00.000Z");

    // Not yet due: nothing opens.
    await svc.openScheduled();
    expect((await svc.currentRound(created.circleId))!.status).toBe("scheduled");

    // Due: the round opens and its window closes at the meeting.
    clock = new Date("2026-12-20T12:00:01Z");
    await svc.openScheduled();
    const r = (await svc.currentRound(created.circleId))!;
    expect(r.status).not.toBe("scheduled");
    expect(r.closesAt!.getTime()).toBe(clock.getTime() + 2 * 86400_000);
    view = await svc.circleView(created.circleId, t);
    expect(view.nextOpensAt).toBeNull();
  });

  it("rejects a schedule without a date, and a weekly window over 6 days", async () => {
    const svc = new Service({ db, vault: new Vault("test-secret-0123456789"), asset: null });
    const treasurer = { displayName: "X", phone: "0812-3333-0001", nodePubkey: pubkey(), joinNonce: hex32() };
    await expect(svc.createCircle({ name: "a", shareIdr: 100_000n, size: 3, orderMode: "fixed", windowSeconds: 86400, cadence: "month", treasurer }))
      .rejects.toThrow(/first meeting/);
    await expect(svc.createCircle({ name: "a", shareIdr: 100_000n, size: 3, orderMode: "fixed", windowSeconds: 7 * 86400, cadence: "week", firstMeetAt: new Date(Date.now() + 9 * 86400_000), treasurer }))
      .rejects.toThrow(/6 days/);
  });
});

describe("push endpoints", () => {
  it("serves a key, needs a member token to subscribe, and only lets the treasurer remind", async () => {
    const { buildServer } = await import("../src/server.js");
    const { app, service } = await buildServer({ secret: "test-secret-0123456789abcdef", asset: "ckb", sweepMs: 60_000 });
    try {
      const key = await app.inject({ method: "GET", url: "/push/key" });
      expect(key.json().publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);

      const sub = { endpoint: "https://push.example.test/abc", keys: { p256dh: "BNc", auth: "xyz" } };
      const anon = await app.inject({ method: "POST", url: "/push/subscribe", payload: { subscription: sub } });
      expect(anon.statusCode).toBe(401);

      const c = await service.createCircle({
        name: "Push", shareIdr: 100_000n, size: 2, orderMode: "fixed", windowSeconds: 3600,
        treasurer: { displayName: "T", phone: "0812-4444-0001", nodePubkey: pubkey(), joinNonce: hex32() },
      });
      const t = await service.authenticate(c.token);
      const code = (await service.circleView(c.circleId, t)).inviteCode!;
      const j = await service.joinCircle(code, { displayName: "M", phone: "0812-4444-0002", nodePubkey: pubkey(), joinNonce: hex32() });

      const ok = await app.inject({ method: "POST", url: "/push/subscribe", headers: { authorization: `Bearer ${j.token}` }, payload: { subscription: sub } });
      expect(ok.statusCode).toBe(200);

      const notT = await app.inject({ method: "POST", url: `/push/remind/${c.memberId}`, headers: { authorization: `Bearer ${j.token}` } });
      expect(notT.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  }, 120_000);
});
