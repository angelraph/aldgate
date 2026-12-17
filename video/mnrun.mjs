// Keeps Budi and Citra's mainnet wallets online for the proof run.
// Commands go in mncmd.txt (one per line): "join CODE", "shots", "stop".
import { chromium } from "playwright";
import fs from "node:fs";
const SITE = "https://aldgate-mainnet.vercel.app";
const pws = JSON.parse(fs.readFileSync("profiles-mainnet/pw.json", "utf8"));
const log = (...a) => { const l = new Date().toISOString().slice(11, 19) + " " + a.join(" "); console.log(l); fs.appendFileSync("mnrun.log", l + "\n"); };
const btn = (p, re) => p.locator("button:visible", { hasText: re }).first();
const text = (p) => p.evaluate(() => document.querySelector("main")?.innerText ?? "");
const phones = { Budi: "081234500002", Citra: "081234500003" };
const done = new Set();
fs.writeFileSync("mncmd.txt", fs.existsSync("mncmd.txt") ? fs.readFileSync("mncmd.txt", "utf8") : "");

async function unlock(p, who) {
  await p.waitForTimeout(2500);
  for (let attempt = 0; attempt < 4; attempt++) {
    if (/running in this tab|Your Fiber node is on/.test(await text(p))) return;
    if (!/\/dompet/.test(p.url()) && !(await p.locator("input[type=password]").count()) && !(await btn(p, /Use a password|Start the node/).count())) return;
    const u = btn(p, /Use a password/); if (await u.count()) await u.click();
    const inp = p.locator("input[type=password]").first();
    if (await inp.count()) { await inp.fill(pws[who]); await btn(p, /Start the node/).click(); }
    try { await p.waitForFunction(() => /running in this tab|Your Fiber node is on/.test(document.body.innerText), null, { timeout: 120000 }); return; }
    catch { log(who, "start retry", attempt); await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForTimeout(2500); }
  }
  throw new Error(who + " node did not start");
}

const m = {};
for (const who of ["Budi", "Citra"]) {
  const ctx = await chromium.launchPersistentContext(`profiles-mainnet/${who}`, { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => localStorage.setItem("aldgate-lang", "en"));
  const p = ctx.pages()[0] ?? await ctx.newPage();
  p.on("console", (msg) => { const t = msg.text(); if (!/Failed to load resource|%c(INFO|TRACE|DEBUG)/.test(t)) fs.appendFileSync("mnconsole.log", `${new Date().toISOString().slice(11, 19)} ${who} ${msg.type()} ${t.slice(0, 400)}\n`); });
  m[who] = { ctx, p, who, circle: process.env.CIRCLE ? `${SITE}/l/${process.env.CIRCLE}` : null };
  await p.goto(SITE + "/dompet", { waitUntil: "domcontentloaded" });
  await unlock(p, who);
  log(who, "node running");
}

// open channels (skipped with NO_OPEN=1)
if (!process.env.NO_OPEN) await Promise.all(Object.values(m).map(async ({ p, who }) => {
  await p.waitForTimeout(8000);
  const ob = btn(p, /Open a 150 CKB channel/);
  if (await ob.count()) { await p.screenshot({ path: `public/shots/mn_${who.toLowerCase()}_open.png` }); await ob.click(); log(who, "channel open clicked"); }
  else log(who, "no open button:", (await text(p)).match(/Spendable over Fiber\s*\n?\s*[\d.,]+ CKB/)?.[0]);
}));

if (process.env.CIRCLE) for (const x of Object.values(m)) if (x.who !== process.env.NOT_JOINED) { await x.p.goto(x.circle, { waitUntil: "domcontentloaded" }); await unlock(x.p, x.who); log(x.who, "on circle page"); }
let last = 0;
for (;;) {
  const cmds = fs.readFileSync("mncmd.txt", "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
  for (const c of cmds) {
    if (done.has(c)) continue;
    done.add(c);
    const [op, arg] = c.split(/\s+/);
    if (op === "stop") { log("stop"); for (const x of Object.values(m)) await x.ctx.close(); process.exit(0); }
    if (op === "join") for (const x of Object.values(m).filter((y) => !c.split(/\s+/)[2] || y.who === c.split(/\s+/)[2])) {
      try {
        await x.p.goto(`${SITE}/gabung/${arg}`, { waitUntil: "domcontentloaded" }); await x.p.waitForTimeout(3000);
        const inputs = x.p.locator("main input:visible");
        await inputs.nth(0).fill(x.who); await inputs.nth(1).fill(phones[x.who]);
        await btn(x.p, /Join$/).click();
        await x.p.waitForURL(/\/l\/[^/]+$/, { timeout: 60000 });
        x.circle = x.p.url(); log(x.who, "joined", x.circle);
        await unlock(x.p, x.who);
      } catch (e) { log(x.who, "join failed", String(e).slice(0, 160)); }
    }
    if (op === "open") for (const x of Object.values(m).filter((y) => !arg || y.who === arg)) {
      await x.p.goto(SITE + "/dompet", { waitUntil: "domcontentloaded" }); await unlock(x.p, x.who); await x.p.waitForTimeout(8000);
      const ob = btn(x.p, /Open a 150 CKB channel/);
      if (await ob.count() && await ob.isEnabled()) { await ob.click(); log(x.who, "channel open clicked again"); } else log(x.who, "open button missing or disabled");
    }
    if (op === "shots") for (const x of Object.values(m)) await x.p.screenshot({ path: `public/shots/mn_${x.who.toLowerCase()}_${Date.now()}.png`, fullPage: true });
  }
  for (const x of Object.values(m)) {
    try {
      const t = await text(x.p);
      if (!/running in this tab|Your Fiber node is on/.test(t) && /Start the node/.test(t)) await unlock(x.p, x.who);
      const pay = btn(x.p, /Pay from browser wallet/);
      if (await pay.count() && await pay.isEnabled()) { await pay.click(); log(x.who, "paid share"); await x.p.waitForTimeout(5000); }
    } catch (e) { log(x.who, "loop error", String(e).slice(0, 160)); }
  }
  if (Date.now() - last > 60000) {
    last = Date.now();
    for (const x of Object.values(m)) {
      const t = await text(x.p);
      log(x.who, (x.circle ? "circle " : "wallet ") + (t.match(/Spendable over Fiber\s*\n?\s*[\d.,]+ CKB/)?.[0] ?? t.match(/\d\/\d shares locked/)?.[0] ?? t.slice(0, 80)).replace(/\n/g, " "));
    }
  }
  await new Promise((r) => setTimeout(r, 4000));
}
