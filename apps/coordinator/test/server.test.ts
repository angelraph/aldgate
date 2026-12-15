import { describe, expect, it } from "vitest";
import { TESTNET_RUSD } from "@aldgate/fiber";
import { decodeUdt } from "../src/server.js";

describe("decodeUdt", () => {
  it("reads the molecule Script that parse_invoice returns for RUSD", () => {
    const hex =
      "0x550000001000000030000000310000001142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a0120000000878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b";
    expect(decodeUdt(hex)).toEqual(TESTNET_RUSD);
  });
});

describe("public endpoints", () => {
  it("serves stats and accepts a survey", async () => {
    const { buildServer } = await import("../src/server.js");
    const { app } = await buildServer({ secret: "test-secret-0123456789abcdef", asset: "ckb", sweepMs: 60_000 });
    try {
      const stats = await app.inject({ method: "GET", url: "/stats" });
      expect(stats.statusCode).toBe(200);
      expect(stats.json()).toMatchObject({ roundsSettled: 0, sharesSettled: 0, sharesRefunded: 0, medianSettleSeconds: 0 });

      const bad = await app.inject({ method: "POST", url: "/survey", payload: { role: "x" } });
      expect(bad.statusCode).toBe(400);

      const good = await app.inject({
        method: "POST", url: "/survey",
        payload: { role: "member", groups: "2-3", share: "100-500k", problems: ["late_payers", "treasurer_ran"], wouldUse: 4, region: "Malang" },
      });
      expect(good.statusCode).toBe(201);
      const sum = await app.inject({ method: "GET", url: "/survey/summary" });
      expect(sum.json()).toMatchObject({ responses: 1, role: { member: 1 }, problems: { late_payers: 1, treasurer_ran: 1 } });
    } finally {
      await app.close();
    }
    // Loading the whole server and starting PGlite is slow when other test files run beside it.
  }, 120_000);
});
