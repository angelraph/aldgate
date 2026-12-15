// The arisan round as a pure state machine, shared by the coordinator (which
// persists it) and the web app (which renders it). No I/O lives here.
//
// One round:
//   collecting  every member except the recipient has a hold invoice issued by
//               the recipient's node. Members pay; each payment becomes "locked"
//               once the recipient's node reports the invoice as Received.
//   ready       all contributions are locked. Nothing has moved yet.
//   settling    preimages released to the recipient's node, invoices settling.
//   settled     every contribution is Paid. The recipient has the pot.
//   cancelling  the window ran out (or the treasurer dissolved the round)
//               before everyone locked. Holds are being cancelled.
//   cancelled   every contribution is refunded or never paid.
//
// The recipient's own share never leaves their pocket, so a round of N members
// has N-1 contributions and a pot of (N-1) x share.

export type RoundStatus = "collecting" | "ready" | "settling" | "settled" | "cancelling" | "cancelled";

export type ContributionStatus =
  | "invoiced" // invoice issued, member has not paid
  | "paying" // member's node sent the payment, not yet held at the recipient
  | "locked" // recipient's node reports Received: money is held, not moved
  | "settled" // recipient settled it: Paid
  | "refunded" // hold cancelled, money back with the member
  | "lapsed" // member never paid before the round closed
  | "failed"; // payment attempt failed; member may try again while collecting

export interface Contribution {
  memberId: string;
  paymentHash: string;
  invoice: string;
  amountBase: bigint;
  status: ContributionStatus;
  updatedAt: number;
  error?: string;
}

export interface RoundState {
  number: number;
  recipientId: string;
  status: RoundStatus;
  opensAt: number;
  closesAt: number;
  contributions: Contribution[];
}

export type RoundEvent =
  | { type: "payment_sent"; memberId: string; at: number }
  | { type: "payment_failed"; memberId: string; at: number; error: string }
  | { type: "invoice_received"; paymentHash: string; at: number }
  | { type: "settle_started"; at: number }
  | { type: "invoice_paid"; paymentHash: string; at: number }
  | { type: "cancel_started"; at: number; reason: "window_closed" | "treasurer" }
  | { type: "invoice_cancelled"; paymentHash: string; at: number };

export class RoundTransitionError extends Error {}

const TERMINAL_CONTRIBUTIONS: ContributionStatus[] = ["settled", "refunded", "lapsed"];

function updateContribution(
  round: RoundState,
  match: (c: Contribution) => boolean,
  change: (c: Contribution) => Contribution,
): RoundState {
  let found = false;
  const contributions = round.contributions.map((c) => {
    if (!match(c)) return c;
    found = true;
    return change(c);
  });
  if (!found) throw new RoundTransitionError("No matching contribution in this round");
  return { ...round, contributions };
}

export function lockedCount(round: RoundState): number {
  return round.contributions.filter((c) => c.status === "locked" || c.status === "settled").length;
}

export function potBase(round: RoundState): bigint {
  return round.contributions.reduce((sum, c) => sum + c.amountBase, 0n);
}

export function lockedBase(round: RoundState): bigint {
  return round.contributions
    .filter((c) => c.status === "locked" || c.status === "settled")
    .reduce((sum, c) => sum + c.amountBase, 0n);
}

export function isComplete(round: RoundState): boolean {
  return round.contributions.length > 0 && round.contributions.every((c) => c.status === "locked");
}

/** Apply one event. Throws RoundTransitionError on anything that should never happen. */
export function applyRoundEvent(round: RoundState, ev: RoundEvent): RoundState {
  switch (ev.type) {
    case "payment_sent": {
      if (round.status !== "collecting") throw new RoundTransitionError(`Round is ${round.status}, not collecting`);
      return updateContribution(
        round,
        (c) => c.memberId === ev.memberId,
        (c) => {
          if (c.status === "locked") return c; // a late duplicate report
          if (c.status !== "invoiced" && c.status !== "failed" && c.status !== "paying") {
            throw new RoundTransitionError(`Contribution is ${c.status}`);
          }
          const { error: _drop, ...rest } = c;
          return { ...rest, status: "paying", updatedAt: ev.at };
        },
      );
    }
    case "payment_failed": {
      return updateContribution(
        round,
        (c) => c.memberId === ev.memberId,
        (c) => (c.status === "paying" || c.status === "invoiced" ? { ...c, status: "failed", error: ev.error, updatedAt: ev.at } : c),
      );
    }
    case "invoice_received": {
      // A hold can land while we are already cancelling. Record it so the cancel
      // pass refunds it; never treat it as a reason to settle.
      const next = updateContribution(
        round,
        (c) => c.paymentHash === ev.paymentHash,
        (c) => (TERMINAL_CONTRIBUTIONS.includes(c.status) ? c : { ...c, status: "locked", updatedAt: ev.at }),
      );
      if (next.status === "collecting" && isComplete(next)) return { ...next, status: "ready" };
      return next;
    }
    case "settle_started": {
      if (round.status !== "ready") throw new RoundTransitionError(`Can only settle a ready round, this one is ${round.status}`);
      if (!isComplete(round)) throw new RoundTransitionError("Not every contribution is locked");
      return { ...round, status: "settling" };
    }
    case "invoice_paid": {
      if (round.status !== "settling" && round.status !== "settled") {
        throw new RoundTransitionError(`Invoice paid while round is ${round.status}`);
      }
      const next = updateContribution(
        round,
        (c) => c.paymentHash === ev.paymentHash,
        (c) => ({ ...c, status: "settled", updatedAt: ev.at }),
      );
      return next.contributions.every((c) => c.status === "settled") ? { ...next, status: "settled" } : next;
    }
    case "cancel_started": {
      if (round.status === "settling" || round.status === "settled") {
        throw new RoundTransitionError("Too late to cancel: settlement has started");
      }
      if (round.status === "cancelling" || round.status === "cancelled") return round;
      const contributions = round.contributions.map((c) =>
        c.status === "invoiced" || c.status === "failed" ? { ...c, status: "lapsed" as const, updatedAt: ev.at } : c,
      );
      const next: RoundState = { ...round, status: "cancelling", contributions };
      return allClosed(next) ? { ...next, status: "cancelled" } : next;
    }
    case "invoice_cancelled": {
      const next = updateContribution(
        round,
        (c) => c.paymentHash === ev.paymentHash,
        (c) => {
          if (c.status === "settled") throw new RoundTransitionError("A settled contribution cannot be refunded");
          return { ...c, status: c.status === "invoiced" || c.status === "failed" ? "lapsed" : "refunded", updatedAt: ev.at };
        },
      );
      return next.status === "cancelling" && allClosed(next) ? { ...next, status: "cancelled" } : next;
    }
  }
}

function allClosed(round: RoundState): boolean {
  return round.contributions.every((c) => c.status === "refunded" || c.status === "lapsed");
}

/** Contributions whose hold must be cancelled on the recipient's node. */
export function holdsToCancel(round: RoundState): Contribution[] {
  if (round.status !== "cancelling") return [];
  return round.contributions.filter((c) => c.status === "locked" || c.status === "paying");
}

/** Contributions whose preimage should be released to the recipient's node. */
export function holdsToSettle(round: RoundState): Contribution[] {
  if (round.status !== "settling") return [];
  return round.contributions.filter((c) => c.status === "locked");
}

/** Should the coordinator start cancelling now? Leaves a safety margin before the window ends. */
export function shouldAutoCancel(round: RoundState, now: number, marginMs = 5 * 60 * 1000): boolean {
  return round.status === "collecting" && now >= round.closesAt - marginMs;
}
