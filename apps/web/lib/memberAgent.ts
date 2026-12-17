"use client";

// Runs the Aldgate member agent (packages/fiber MemberAgent) next to this
// browser's own Fiber node, for every circle saved in this browser.
//
// As payer it makes the unlock key here and keeps it in this browser; paying
// still waits for the member's tap. As recipient it issues the held invoices,
// reports what the node sees and settles the pot as soon as the round is
// complete, so a recipient who was offline collects simply by opening Aldgate.

import { useEffect, useRef, useState } from "react";
import { CoordinatorApi, MemberAgent, setChain, type AgentClient, type KeyStore } from "@aldgate/fiber";
import { API, sessions, type Session } from "./app";
import { aldgateNetwork, currentNode, ensureHub, useBrowserNode } from "./browserNode";
import { CHAIN } from "./chain";

// The shared package reads the chain from process.env, which Next only inlines
// for literal process.env.NEXT_PUBLIC_* reads, so in the browser it always saw
// testnet and wrote "Fibt" invoices that a mainnet node refuses. Tell it here.
setChain(CHAIN);

/** Payer keys live in this browser only. Losing them just means the round refunds. */
class LocalKeys implements KeyStore {
  constructor(private circleId: string) {}
  private key(id: string) { return `aldgate:key:${this.circleId}:${id}`; }
  get(id: string) { return localStorage.getItem(this.key(id)) ?? undefined; }
  set(id: string, p: string) { localStorage.setItem(this.key(id), p); }
}

type Entry = { agent: MemberAgent; session: Session };
const agents = new Map<string, Entry>();
const log: { at: string; circle: string; msg: string }[] = [];
const logListeners = new Set<() => void>();

function agentFor(s: Session, asset: AgentOptionsAsset): MemberAgent | null {
  const node = currentNode();
  if (!node || !API) return null;
  const have = agents.get(s.circleId);
  if (have && have.session.token === s.token) return have.agent;
  const agent = new MemberAgent({
    api: new CoordinatorApi(API, s.token),
    node: node as unknown as AgentClient,
    asset,
    autoSettle: true,
    autoPay: false,
    autoGuarantee: true,
    autoFee: true,
    keys: new LocalKeys(s.circleId),
    log: (msg) => {
      log.unshift({ at: new Date().toISOString(), circle: s.circleName, msg });
      log.length = Math.min(log.length, 50);
      for (const l of logListeners) l();
    },
  });
  agents.set(s.circleId, { agent, session: s });
  return agent;
}

type AgentOptionsAsset = ConstructorParameters<typeof MemberAgent>[0]["asset"];

/** Step every saved circle's agent once. Errors are logged, never thrown. */
export async function stepAll() {
  const net = await aldgateNetwork();
  const asset = (net?.asset.script ?? null) as AgentOptionsAsset;
  const n = currentNode();
  if (n && sessions().length) await ensureHub(n).catch(() => undefined);
  for (const s of sessions()) {
    const a = agentFor(s, asset);
    if (!a) return;
    await a.step().catch((e) => log.unshift({ at: new Date().toISOString(), circle: s.circleName, msg: (e as Error).message }));
  }
}

/** Pay this member's share in one circle from the browser node. */
export async function payShare(circleId: string, contributionId: string) {
  const net = await aldgateNetwork();
  const s = sessions().find((x) => x.circleId === circleId);
  if (!s) throw new Error("Not a member of this circle in this browser");
  const a = agentFor(s, (net?.asset.script ?? null) as AgentOptionsAsset);
  if (!a) throw new Error("Open your wallet first");
  const sent = await a.pay(contributionId);
  await a.step().catch(() => undefined);
  return sent;
}

/** Keep the agents running while the node is up. Mount once per screen. */
export function useAgents(intervalMs = 4000) {
  const { phase } = useBrowserNode();
  const [, bump] = useState(0);
  const running = useRef(false);
  useEffect(() => {
    const l = () => bump((x) => x + 1);
    logListeners.add(l);
    return () => { logListeners.delete(l); };
  }, []);
  useEffect(() => {
    if (phase !== "running") return;
    let alive = true;
    const tick = async () => {
      if (running.current || !alive) return;
      running.current = true;
      try { await stepAll(); } finally { running.current = false; }
    };
    tick();
    const t = setInterval(tick, intervalMs);
    return () => { alive = false; clearInterval(t); };
  }, [phase, intervalMs]);
  return { running: phase === "running", log };
}
