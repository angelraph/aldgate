// One schema, two drivers. With DATABASE_URL set we use real Postgres (the
// server). Without it we use PGlite, Postgres compiled to WASM, stored in a
// local folder, so development and tests need no database server.

import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzleLite } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import * as schema from "./schema.js";

export type Db = ReturnType<typeof drizzleLite<typeof schema>>;

const MIGRATION = `
create table if not exists circles (
  id text primary key,
  name text not null,
  share_base bigint not null,
  share_idr bigint not null,
  size integer not null,
  order_mode text not null,
  window_seconds integer not null,
  status text not null,
  invite_code text not null,
  seed_commitment text not null,
  seed_enc text not null,
  seed_revealed text,
  current_round integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists circles_invite on circles(invite_code);

create table if not exists members (
  id text primary key,
  circle_id text not null references circles(id),
  display_name text not null,
  phone_masked text not null,
  phone_hash text not null,
  node_pubkey text not null,
  join_nonce text not null,
  token_hash text not null,
  is_treasurer boolean not null default false,
  position integer,
  payout_round integer,
  stall_name text,
  joined_at timestamptz not null default now()
);
create unique index if not exists members_circle_phone on members(circle_id, phone_hash);
create index if not exists members_circle on members(circle_id);

create table if not exists rounds (
  id text primary key,
  circle_id text not null references circles(id),
  number integer not null,
  attempt integer not null default 1,
  recipient_id text not null references members(id),
  status text not null,
  opens_at timestamptz,
  closes_at timestamptz,
  draw_digest text,
  draw_entropy jsonb,
  draw_eligible jsonb,
  settled_at timestamptz
);
create unique index if not exists rounds_circle_number on rounds(circle_id, number, attempt);

create table if not exists contributions (
  id text primary key,
  round_id text not null references rounds(id),
  member_id text not null references members(id),
  payment_hash text not null,
  preimage_enc text not null,
  invoice text,
  amount_base bigint not null,
  status text not null,
  payer_status text,
  receiver_status text,
  error text,
  updated_at timestamptz not null default now()
);
create unique index if not exists contributions_hash on contributions(payment_hash);
create unique index if not exists contributions_round_member on contributions(round_id, member_id);

create table if not exists events (
  id text primary key,
  circle_id text not null references circles(id),
  seq integer not null,
  type text not null,
  payload jsonb not null,
  at timestamptz not null default now(),
  prev_hash text not null,
  hash text not null
);
create unique index if not exists events_circle_seq on events(circle_id, seq);

create table if not exists spends (
  id text primary key,
  circle_id text not null references circles(id),
  from_member_id text not null references members(id),
  to_member_id text not null references members(id),
  amount_base bigint not null,
  payment_hash text not null,
  invoice text not null,
  memo text,
  status text not null,
  created_at timestamptz not null default now()
);

create table if not exists surveys (
  id text primary key,
  answers jsonb not null,
  created_at timestamptz not null default now()
);
`;

export async function openDb(opts: { url?: string; dataDir?: string } = {}): Promise<{ db: Db; close: () => Promise<void> }> {
  if (opts.url) {
    const pool = new pg.Pool({ connectionString: opts.url });
    await pool.query(MIGRATION);
    const db = drizzlePg(pool, { schema }) as unknown as Db;
    return { db, close: () => pool.end() };
  }
  const lite = new PGlite(opts.dataDir); // undefined = in-memory, used by tests
  await lite.exec(MIGRATION);
  const db = drizzleLite(lite, { schema });
  return { db, close: () => lite.close() };
}
