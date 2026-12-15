// Coordinator database. The coordinator stores who is in a circle and where each
// round stands. It never stores node keys and never holds funds. The only secret
// it keeps is the per-invoice preimage, encrypted at rest, which it releases to
// the recipient's node once every contribution in a round is locked.

import { bigint, boolean, integer, jsonb, pgTable, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";

export const circles = pgTable("circles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  // Share per member per round in RUSD base units (8 decimals).
  shareBase: bigint("share_base", { mode: "bigint" }).notNull(),
  // Rupiah the treasurer typed in, kept for display.
  shareIdr: bigint("share_idr", { mode: "bigint" }).notNull(),
  size: integer("size").notNull(),
  orderMode: text("order_mode", { enum: ["fixed", "kocok", "lelang"] }).notNull(),
  // "payer": each payer's own node makes and keeps its preimage (default).
  // "coordinator": the coordinator mints them (the original spike).
  keyMode: text("key_mode", { enum: ["payer", "coordinator"] }).notNull().default("payer"),
  // Jaminan bergulir: members who already got the pot keep one share locked ahead.
  guarantee: boolean("guarantee").notNull().default(false),
  // Platform fee per payer per round, paid as its own hold to the Aldgate node.
  feeBase: bigint("fee_base", { mode: "bigint" }).notNull().default(0n),
  // Arisan lelang: which round is being bid for, and the phase.
  bidRound: integer("bid_round"),
  bidPhase: text("bid_phase", { enum: ["commit", "reveal"] }),
  windowSeconds: integer("window_seconds").notNull(),
  // Optional schedule. With it, each round opens on its own windowSeconds
  // before its meeting, so the window closes as the members meet.
  cadence: text("cadence", { enum: ["week", "month"] }),
  firstMeetAt: timestamp("first_meet_at", { withTimezone: true }),
  status: text("status", { enum: ["forming", "active", "completed", "dissolved"] }).notNull(),
  inviteCode: text("invite_code").notNull(),
  seedCommitment: text("seed_commitment").notNull(),
  seedEnc: text("seed_enc").notNull(),
  seedRevealed: text("seed_revealed"),
  currentRound: integer("current_round").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("circles_invite").on(t.inviteCode)]);

export const members = pgTable("members", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").notNull().references(() => circles.id),
  displayName: text("display_name").notNull(),
  // Shown as +62 812-****-7890. The full number is only kept as a salted hash.
  phoneMasked: text("phone_masked").notNull(),
  phoneHash: text("phone_hash").notNull(),
  nodePubkey: text("node_pubkey").notNull(),
  // Random value the member's browser picked at join. Entropy for the round 1 draw.
  joinNonce: text("join_nonce").notNull(),
  tokenHash: text("token_hash").notNull(),
  isTreasurer: boolean("is_treasurer").notNull().default(false),
  // Fixed order position (1-based) or null until drawn.
  position: integer("position"),
  payoutRound: integer("payout_round"),
  // Optional stall name when this member also sells in the circle.
  stallName: text("stall_name"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("members_circle_phone").on(t.circleId, t.phoneHash),
  index("members_circle").on(t.circleId),
]);

export const rounds = pgTable("rounds", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").notNull().references(() => circles.id),
  number: integer("number").notNull(),
  // A round cancelled because someone did not pay can be reopened; each try is an attempt.
  attempt: integer("attempt").notNull().default(1),
  recipientId: text("recipient_id").notNull().references(() => members.id),
  status: text("status", {
    enum: ["scheduled", "invoicing", "collecting", "ready", "settling", "settled", "cancelling", "cancelled"],
  }).notNull(),
  opensAt: timestamp("opens_at", { withTimezone: true }),
  closesAt: timestamp("closes_at", { withTimezone: true }),
  // How the recipient was chosen, kept for the public verifier.
  drawDigest: text("draw_digest"),
  drawEntropy: jsonb("draw_entropy").$type<string[]>(),
  drawEligible: jsonb("draw_eligible").$type<string[]>(),
  // Lelang: the winning bid, taken off every payer's share in equal parts.
  discountBase: bigint("discount_base", { mode: "bigint" }).notNull().default(0n),
  settledAt: timestamp("settled_at", { withTimezone: true }),
}, (t) => [uniqueIndex("rounds_circle_number").on(t.circleId, t.number, t.attempt)]);

export const contributions = pgTable("contributions", {
  id: text("id").primaryKey(),
  roundId: text("round_id").notNull().references(() => rounds.id),
  memberId: text("member_id").notNull().references(() => members.id),
  // Null until the payer's node sends it (payer key mode).
  paymentHash: text("payment_hash"),
  // Null until revealed (payer key mode). Sealed at rest either way.
  preimageEnc: text("preimage_enc"),
  invoice: text("invoice"),
  amountBase: bigint("amount_base", { mode: "bigint" }).notNull(),
  status: text("status", {
    enum: ["awaiting_hash", "awaiting_invoice", "invoiced", "paying", "locked", "covered", "settled", "refunded", "lapsed", "failed"],
  }).notNull(),
  // Both sides must agree before a share counts as locked.
  payerStatus: text("payer_status"),
  receiverStatus: text("receiver_status"),
  error: text("error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("contributions_hash").on(t.paymentHash),
  uniqueIndex("contributions_round_member").on(t.roundId, t.memberId),
]);

// Jaminan bergulir. A member who has received the pot locks one share as a
// hold to the recipient of the next round. If they skip that round, the hold
// covers their share. Otherwise it is cancelled (refunded) once their next
// guarantee is locked, or forfeited to that round's recipient if they stop
// keeping one.
export const guarantees = pgTable("guarantees", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").notNull().references(() => circles.id),
  memberId: text("member_id").notNull().references(() => members.id),
  roundNumber: integer("round_number").notNull(),
  recipientId: text("recipient_id").notNull().references(() => members.id),
  paymentHash: text("payment_hash").notNull(),
  preimageEnc: text("preimage_enc").notNull(),
  invoice: text("invoice"),
  amountBase: bigint("amount_base", { mode: "bigint" }).notNull(),
  status: text("status", {
    enum: ["awaiting_invoice", "invoiced", "paying", "locked", "used", "settled", "releasing", "released", "renewing", "forfeiting", "forfeited", "lapsed", "failed"],
  }).notNull(),
  payerStatus: text("payer_status"),
  receiverStatus: text("receiver_status"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("guarantees_hash").on(t.paymentHash), index("guarantees_circle").on(t.circleId)]);

// Platform fee holds, invoiced by the Aldgate node. Settled only when the
// round settles, so Aldgate earns nothing from a round that failed.
export const fees = pgTable("fees", {
  id: text("id").primaryKey(),
  roundId: text("round_id").notNull().references(() => rounds.id),
  memberId: text("member_id").notNull().references(() => members.id),
  paymentHash: text("payment_hash").notNull(),
  preimageEnc: text("preimage_enc").notNull(),
  invoice: text("invoice").notNull(),
  amountBase: bigint("amount_base", { mode: "bigint" }).notNull(),
  status: text("status", { enum: ["invoiced", "held", "settled", "refunded", "lapsed"] }).notNull(),
}, (t) => [uniqueIndex("fees_hash").on(t.paymentHash)]);

// Arisan lelang sealed bids: a sha256 commitment first, the amount later.
export const bids = pgTable("bids", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").notNull().references(() => circles.id),
  roundNumber: integer("round_number").notNull(),
  memberId: text("member_id").notNull().references(() => members.id),
  commitment: text("commitment").notNull(),
  discountBase: bigint("discount_base", { mode: "bigint" }),
  status: text("status", { enum: ["committed", "revealed", "invalid"] }).notNull(),
}, (t) => [uniqueIndex("bids_round_member").on(t.circleId, t.roundNumber, t.memberId)]);

// Append-only, hash-chained ledger. Each event stores the hash of the previous
// event in the same circle, so any edit or deletion breaks the chain and the
// public ledger view shows it.
export const events = pgTable("events", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").notNull().references(() => circles.id),
  seq: integer("seq").notNull(),
  type: text("type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  prevHash: text("prev_hash").notNull(),
  hash: text("hash").notNull(),
}, (t) => [uniqueIndex("events_circle_seq").on(t.circleId, t.seq)]);

// In-network spending after a payout, e.g. the recipient paying a member's stall.
export const spends = pgTable("spends", {
  id: text("id").primaryKey(),
  circleId: text("circle_id").notNull().references(() => circles.id),
  fromMemberId: text("from_member_id").notNull().references(() => members.id),
  toMemberId: text("to_member_id").notNull().references(() => members.id),
  amountBase: bigint("amount_base", { mode: "bigint" }).notNull(),
  paymentHash: text("payment_hash").notNull(),
  invoice: text("invoice").notNull(),
  memo: text("memo"),
  status: text("status", { enum: ["invoiced", "paid", "failed"] }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Answers from the public /survei page. No names or numbers are asked for. */
export const surveys = pgTable("surveys", {
  id: text("id").primaryKey(),
  answers: jsonb("answers").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
