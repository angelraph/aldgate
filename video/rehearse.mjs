// Full rehearsal on testnet with the mainnet-style settings: three brand-new
// wallets started at the same time (fresh engine download, hub open queue),
// a monthly circle with the longest window (12 days, so holds near Fiber's
// limit), and all three rounds paid and settled from browser nodes.
import { chromium } from "playwright";
import fs from "node:fs";

const SITE = "https://aldgate-five.vercel.app";
const API = "https://91-90-80-176.sslip.io";
const DIR = "profiles-rehearse";
const t0 = Date.now();
const log = (...a) => { const l = `${new Date().toISOString().slice(11, 19)} +${Math.round((Date.now() - t0) / 1000)}s ${a.join(" ")}`; console.log(l); fs.appendFileSync("rehearse.log", l + "\n"); };
const btn = (p, re) => p.locator("button:visible", { hasText: re }).first();
const mainText = (p) => p.evaluate(() => document.querySelector("main")?.innerText ?? "").catch(() => "");
async function waitText(p, re, ms = 120000) {
  const s = Date.now();
  while (Date.now() - s < ms) { const t = await mainText(p); if (re.test(t)) return t; await p.waitForTimeout(1500); }
  throw new Error(`timeout waiting for ${re}`);
}
async function setInput(p, sel, i, value) {
  await p.evaluate(([sel, i, value]) => {
    const e = document.querySelectorAll(sel)[i];
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, value);
    e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true }));
  }, [sel, i, value]);
}
// The circle as the server sees it; retries a busy or failed answer.
const circle = async (id) => {
  for (let i = 0; ; i++) {
    const c = await fetch(`${API}/circles/${id}`).then((r) => r.json()).catch(() => null);
    if (c?.rounds && c?.members) return c;
    if (i >= 10) throw new Error("circle lookup kept failing");
    await new Promise((r) => setTimeout(r, 3000));
  }
};
const RESUME = process.env.RESUME;

if (!RESUME) fs.rmSync(DIR, { recursive: true, force: true });
const savedPw = RESUME ? JSON.parse(fs.readFileSync(`${DIR}/pw.json`, "utf8")) : {};
const people = ["Ani", "Budi", "Citra"].map((who, i) => ({ who, phone: `08120000${3000 + i}`, pw: savedPw[who] ?? `rehearse-${who.toLowerCase()}-${Date.now().toString(36)}` }));
for (const m of people) {
  m.ctx = await chromium.launchPersistentContext(`${DIR}/${m.who}`, { viewport: { width: 1440, height: 900 } });
  await m.ctx.addInitScript(() => { try { localStorage.setItem("aldgate-lang", "en"); } catch {} });
  m.page = m.ctx.pages()[0] ?? await m.ctx.newPage();
  m.page.on("pageerror", (e) => log(m.who, "pageerror", String(e).slice(0, 160)));
}
const unlock = async (m) => {
  const p = m.page;
  await p.waitForTimeout(2500);
  const u = btn(p, /Use a password/); if (await u.count()) await u.click();
  const inp = p.locator("input[type=password]").first();
  if (await inp.count()) { await inp.fill(m.pw); await btn(p, /Start the node/).click(); }
  try { await waitText(p, /running in this tab|Your Fiber node is on/, 700000); }
  catch (e) { log(m.who, "page says:", ((await mainText(p)).match(/[^\n]*(did not start|still downloading|rror|another Aldgate tab)[^\n]*/) ?? ["nothing"])[0]); throw e; }
};

try {
  let id, a;
  const [ani, budi, citra] = people;
  if (RESUME) {
    id = RESUME; a = ani.page;
    log("resuming circle", id);
  } else {
  // 1. three fresh wallets at the same moment
  await Promise.all(people.map(async (m, i) => {
    await new Promise((r) => setTimeout(r, i * 60000));
    await m.page.goto(SITE + "/dompet", { waitUntil: "domcontentloaded" });
    const s = Date.now();
    await unlock(m);
    log(m.who, "node started in", Math.round((Date.now() - s) / 1000), "s");
    await m.page.waitForTimeout(4000);
    await btn(m.page, /Get 200 test CKB/).click();
    let sawQueue = false;
    const s2 = Date.now();
    while (Date.now() - s2 < 600000) {
      const t = await mainText(m.page);
      if (/another member first/.test(t) && !sawQueue) { sawQueue = true; log(m.who, "waited in the hub queue"); }
      if (/Done: the hub sent you test CKB|Your channel with the hub is ready/.test(t)) break;
      const step = (t.match(/[^\n]*(Step [12] of 2|Connecting to the Aldgate hub|still opening|another member first)[^\n]*/) ?? [""])[0];
      if (step !== m.lastStep) { m.lastStep = step; log(m.who, "top-up:", step.slice(0, 120)); }
      const err = t.match(/[^\n]*(out of test CKB|used up|empty right now|cannot reach)[^\n]*/);
      if (err) throw new Error(m.who + " top-up refused: " + err[0]);
      await m.page.waitForTimeout(3000);
    }
    if (!/Done: the hub sent you test CKB|Your channel with the hub is ready/.test(await mainText(m.page))) throw new Error(m.who + " was not funded after 10 minutes");
    log(m.who, "funded in", Math.round((Date.now() - s2) / 1000), "s");
  }));

  // 2. the treasurer creates a monthly circle with the 12 day window
  a = ani.page;
  fs.writeFileSync(`${DIR}/pw.json`, JSON.stringify(Object.fromEntries(people.map((m) => [m.who, m.pw]))));
  await a.goto(SITE + "/buat", { waitUntil: "domcontentloaded" }); await a.waitForTimeout(3000);
  await setInput(a, "main input", 0, "Rehearsal monthly 12d");
  await setInput(a, "main input", 2, "3");
  await btn(a, /Draw$/).click().catch(() => {});
  await btn(a, /Month$/).click();
  await setInput(a, "main input", 3, new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10));
  await setInput(a, "main input", 4, "12");
  await setInput(a, "main input", 5, "Ani");
  await setInput(a, "main input", 6, ani.phone);
  await a.waitForTimeout(800);
  await btn(a, /Create on CKB testnet/).click();
  await a.waitForURL(/\/bendahara/, { timeout: 60000 });
  await a.waitForTimeout(2000);
  id = a.url().match(/\/l\/([^/]+)/)[1];
  const code = (await mainText(a)).match(/\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/)[1];
  const c0 = await circle(id);
  log("circle", id, code, "window", c0.windowSeconds / 86400, "days, cadence", c0.cadence);

  for (const m of [budi, citra]) {
    await m.page.goto(`${SITE}/gabung/${code}`, { waitUntil: "domcontentloaded" }); await m.page.waitForTimeout(2500);
    await setInput(m.page, "main input", 0, m.who);
    await setInput(m.page, "main input", 1, m.phone);
    await btn(m.page, /Join$/).click();
    await m.page.waitForURL(/\/l\/[^/]+$/, { timeout: 60000 });
    log(m.who, "joined");
  }

  // The treasurer starts the circle from the treasurer screen (Ani's first tab).
  await a.goto(`${SITE}/l/${id}/bendahara`, { waitUntil: "domcontentloaded" });
  await waitText(a, /Start the circle/, 60000);
  await btn(a, /Start the circle/).click();
  await waitText(a, /Open now/, 120000);
  log("circle started");
  }

  // 3. three rounds. Treasurer controls stay in Ani's first tab; her wallet runs in a second tab on the circle page.
  const tp = a;
  let walletTab = null;
  const startC = await circle(id);
  const firstR = Math.max(1, startC.rounds.findIndex((x) => !["settled", "refunded"].includes(x.status)) + 1);
  for (let r = firstR; r <= 3; r++) {
    const before = await circle(id);
    const open = before.rounds[r - 1] && !["scheduled", "settled", "refunded"].includes(before.rounds[r - 1].status);
    log(`round ${r} is`, before.rounds[r - 1]?.status, open ? "(already open)" : "(opening it)");
    if (!open) {
      await tp.goto(`${SITE}/l/${id}/bendahara`, { waitUntil: "domcontentloaded" });
      await waitText(tp, /Open now/, 180000);
      await btn(tp, /Open now/).click();
    } else if (tp.url().includes("bendahara") === false) {
      await tp.goto(`${SITE}/l/${id}/bendahara`, { waitUntil: "domcontentloaded" });
    }
    if (r === firstR) {
      await waitText(tp, /preparing invoices|collecting|Collecting/, 60000).catch(() => {});
      walletTab = await ani.ctx.newPage();
      ani.page = walletTab;
      for (const m of people) { await m.page.goto(`${SITE}/l/${id}`, { waitUntil: "domcontentloaded" }); await unlock(m); log(m.who, "wallet on, on the circle page"); }
      await tp.reload({ waitUntil: "domcontentloaded" }); await tp.waitForTimeout(6000);
      log("treasurer tab warns that the wallet runs in another tab:", /running in another Aldgate tab/.test(await mainText(tp)));
    }
    const rs = Date.now();
    let c = await circle(id);
    const round = c.rounds[r - 1];
    const rec = c.members.find((x) => x.id === round.recipientId).displayName;
    log(`round ${r} opened, recipient`, rec);
    const payers = people.filter((m) => m.who !== rec);
    const memberId = (cc, who) => cc.members.find((y) => y.displayName === who).id;
    await Promise.all(payers.map(async (m) => {
      const already = (await circle(id)).rounds[r - 1].contributions.find((x) => x.memberId === memberId(c, m.who));
      if (already && ["locked", "paying", "settled"].includes(already.status)) { log(m.who, `already paid round ${r} (${already.status})`); return; }
      await waitText(m.page, /Pay from browser wallet/, 240000);
      for (let attempt = 1; attempt <= 4; attempt++) {
        await btn(m.page, /Pay from browser wallet/).click().catch(() => {});
        await m.page.waitForTimeout(8000);
        c = await circle(id);
        const mine = c.rounds[r - 1].contributions.find((x) => x.memberId === c.members.find((y) => y.displayName === m.who).id);
        if (mine && ["locked", "paying", "settled"].includes(mine.status)) { log(m.who, `paid round ${r} (${mine.status}) attempt ${attempt}`); return; }
        const err = (await mainText(m.page)).match(/[^\n]*(rror|failed|Failed)[^\n]*/);
        log(m.who, `round ${r} pay attempt ${attempt} not locked yet`, err ? err[0].slice(0, 140) : "");
        if (!(await btn(m.page, /Pay from browser wallet/).count())) {
          // locking may just be slow; wait before trying again
          await m.page.waitForTimeout(15000);
          c = await circle(id);
          const again = c.rounds[r - 1].contributions.find((x) => x.memberId === c.members.find((y) => y.displayName === m.who).id);
          if (again && ["locked", "paying", "settled"].includes(again.status)) { log(m.who, `paid round ${r} (${again.status})`); return; }
        }
      }
      throw new Error(`${m.who} could not pay round ${r}`);
    }));
    while (Date.now() - rs < 600000) {
      c = await circle(id);
      if (c.rounds[r - 1].status === "settled") break;
      await a.waitForTimeout(4000);
    }
    log(`round ${r}:`, c.rounds[r - 1].status, "in", Math.round((Date.now() - rs) / 1000), "s; guarantees", JSON.stringify((c.guarantees ?? []).map((g) => g.status)));
    if (c.rounds[r - 1].status !== "settled") throw new Error(`round ${r} did not settle: ${c.rounds[r - 1].status}`);
  }
  await a.waitForTimeout(60000);
  const end = await circle(id);
  log("END circle", end.status, "rounds", end.rounds.map((x) => x.status).join(","), "guarantees", JSON.stringify((end.guarantees ?? []).map((g) => g.status)));
} catch (e) {
  log("FAILED", (e.stack ?? String(e)).slice(0, 600));
  process.exitCode = 1;
} finally {
  for (const m of people) await m.ctx.close().catch(() => {});
}

