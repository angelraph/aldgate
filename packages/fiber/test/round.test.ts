import { describe, expect, it } from "vitest";
import {
  applyRoundEvent,
  holdsToCancel,
  holdsToSettle,
  lockedBase,
  potBase,
  RoundTransitionError,
  shouldAutoCancel,
  type RoundState,
} from "../src/round.js";

const share = 100_000_000n;

function freshRound(): RoundState {
  return {
    number: 1,
    recipientId: "ani",
    status: "collecting",
    opensAt: 0,
    closesAt: 60 * 60 * 1000,
    contributions: ["budi", "citra", "dewi"].map((m) => ({
      memberId: m,
      paymentHash: `0x${m}`,
      invoice: `fibt-${m}`,
      amountBase: share,
      status: "invoiced" as const,
      updatedAt: 0,
    })),
  };
}

function payAndLock(r: RoundState, m: string, at = 1): RoundState {
  r = applyRoundEvent(r, { type: "payment_sent", memberId: m, at });
  return applyRoundEvent(r, { type: "invoice_received", paymentHash: `0x${m}`, at });
}

describe("happy path", () => {
  it("becomes ready only when every member is locked, then settles", () => {
    let r = freshRound();
    expect(potBase(r)).toBe(3n * share);
    r = payAndLock(r, "budi");
    r = payAndLock(r, "citra");
    expect(r.status).toBe("collecting");
    expect(lockedBase(r)).toBe(2n * share);
    r = payAndLock(r, "dewi");
    expect(r.status).toBe("ready");

    r = applyRoundEvent(r, { type: "settle_started", at: 2 });
    expect(holdsToSettle(r).map((c) => c.memberId)).toEqual(["budi", "citra", "dewi"]);
    for (const m of ["budi", "citra"]) r = applyRoundEvent(r, { type: "invoice_paid", paymentHash: `0x${m}`, at: 3 });
    expect(r.status).toBe("settling");
    r = applyRoundEvent(r, { type: "invoice_paid", paymentHash: "0xdewi", at: 3 });
    expect(r.status).toBe("settled");
  });

  it("refuses to settle an incomplete round", () => {
    let r = payAndLock(freshRound(), "budi");
    expect(() => applyRoundEvent(r, { type: "settle_started", at: 2 })).toThrow(RoundTransitionError);
  });

  it("lets a member retry after a failed payment", () => {
    let r = applyRoundEvent(freshRound(), { type: "payment_sent", memberId: "budi", at: 1 });
    r = applyRoundEvent(r, { type: "payment_failed", memberId: "budi", at: 2, error: "no route" });
    expect(r.contributions[0]!.status).toBe("failed");
    r = payAndLock(r, "budi", 3);
    expect(r.contributions[0]!.status).toBe("locked");
    expect(r.contributions[0]!.error).toBeUndefined();
  });
});

describe("short round", () => {
  it("cancels held payments and marks unpaid members as lapsed", () => {
    let r = payAndLock(freshRound(), "budi");
    r = applyRoundEvent(r, { type: "payment_sent", memberId: "citra", at: 1 });
    r = applyRoundEvent(r, { type: "cancel_started", at: 5, reason: "window_closed" });
    expect(r.status).toBe("cancelling");
    expect(holdsToCancel(r).map((c) => c.memberId).sort()).toEqual(["budi", "citra"]);
    expect(r.contributions.find((c) => c.memberId === "dewi")!.status).toBe("lapsed");

    r = applyRoundEvent(r, { type: "invoice_cancelled", paymentHash: "0xbudi", at: 6 });
    expect(r.status).toBe("cancelling");
    r = applyRoundEvent(r, { type: "invoice_cancelled", paymentHash: "0xcitra", at: 6 });
    expect(r.status).toBe("cancelled");
    expect(r.contributions.map((c) => c.status)).toEqual(["refunded", "refunded", "lapsed"]);
  });

  it("a hold landing during cancel is recorded and still refunded, never settled", () => {
    let r = applyRoundEvent(freshRound(), { type: "payment_sent", memberId: "budi", at: 1 });
    r = applyRoundEvent(r, { type: "cancel_started", at: 5, reason: "treasurer" });
    r = applyRoundEvent(r, { type: "invoice_received", paymentHash: "0xbudi", at: 6 });
    expect(r.status).toBe("cancelling");
    expect(holdsToCancel(r).map((c) => c.memberId)).toEqual(["budi"]);
    expect(() => applyRoundEvent(r, { type: "settle_started", at: 7 })).toThrow(RoundTransitionError);
  });

  it("cannot cancel once settlement has started", () => {
    let r = freshRound();
    for (const m of ["budi", "citra", "dewi"]) r = payAndLock(r, m);
    r = applyRoundEvent(r, { type: "settle_started", at: 2 });
    expect(() => applyRoundEvent(r, { type: "cancel_started", at: 3, reason: "treasurer" })).toThrow(RoundTransitionError);
  });

  it("starts the auto-cancel five minutes before the window closes", () => {
    const r = freshRound();
    expect(shouldAutoCancel(r, r.closesAt - 6 * 60 * 1000)).toBe(false);
    expect(shouldAutoCancel(r, r.closesAt - 4 * 60 * 1000)).toBe(true);
  });
});
