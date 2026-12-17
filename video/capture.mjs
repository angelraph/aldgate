// Captures every screen for the demo video from the live testnet site.
// Three isolated browser profiles (Ani, Budi, Citra) run a real circle round.
// Screenshots are 2x (2880x1620 for a 1440x810 viewport). Click targets are
// saved in CSS pixels so the video can animate a cursor onto them.
import { chromium } from "playwright";
import fs from "node:fs";

const SITE = "https://aldgate-five.vercel.app";
const MAIN = "https://aldgate-mainnet.vercel.app";
const API = "https://91-90-80-176.sslip.io";
const OUT = "public/shots";
const VW = 1440, VH = 810;
fs.mkdirSync(OUT, { recursive: true });
const metaFile = process.env.META ?? "public/shots/meta.json";
const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, "utf8")) : {};
const save = () => fs.writeFileSync(metaFile, JSON.stringify(meta, null, 1));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const only = process.argv[2]; // "pages" | "flow" | undefined (both)

const browser = await chromium.launch();
const openContexts = [];
// Wallet profiles are kept on disk, so a funded wallet survives a rerun.
async function profile(who) {
  const ctx = who
    ? await chromium.launchPersistentContext(`profiles/${who}`, { viewport: { width: VW, height: VH }, deviceScaleFactor: 2 })
    : await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => { try { localStorage.setItem("aldgate-lang", "en"); } catch {} });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => log("pageerror", String(e).slice(0, 160)));
  return page;
}

async function settle(page, ms = 1200) {
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(ms);
}

async function shot(page, name, opts = {}) {
  const file = `${OUT}/${name}.png`;
  if (opts.full) {
    await page.evaluate(async () => { // let lazy sections and counters appear
      for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(800);
  }
  await page.screenshot({ path: file, fullPage: !!opts.full, animations: "disabled", caret: "hide" });
  const h = opts.full ? await page.evaluate(() => document.documentElement.scrollHeight) : VH;
  const scrollY = opts.full ? 0 : await page.evaluate(() => window.scrollY);
  meta[name] = { url: page.url().replace(/^https?:\/\//, ""), full: !!opts.full, h, scrollY, click: opts.click ?? null, at: new Date().toISOString() };
  save();
  log("shot", name);
}

const btn = (page, re) => page.locator("button:visible", { hasText: re }).first();
async function center(page, loc) {
  await loc.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const b = await loc.boundingBox();
  return b ? { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), w: Math.round(b.width), h: Math.round(b.height) } : null;
}
async function waitText(page, re, timeout = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const txt = await page.evaluate(() => document.querySelector("main")?.innerText ?? "").catch(() => "");
    if (re.test(txt)) return txt;
    await page.waitForTimeout(1500);
  }
  throw new Error(`timeout waiting for ${re}`);
}
async function setInput(page, sel, i, value) {
  await page.evaluate(([sel, i, value]) => {
    const e = document.querySelectorAll(sel)[i];
    const proto = e.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(e, value);
    e.dispatchEvent(new Event("input", { bubbles: true }));
    e.dispatchEvent(new Event("change", { bubbles: true }));
  }, [sel, i, value]);
}
async function scrollTo(page, loc, offset = 160) {
  await loc.evaluate((e, off) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - off), offset);
  await page.waitForTimeout(500);
}

// ---------- marketing pages ----------
async function pages() {
  const p = await profile();
  const list = [
    ["landing", "/"], ["how", "/cara-kerja"], ["compare", "/bandingkan"], ["pricing", "/harga"],
    ["security", "/keamanan"], ["proof", "/bukti"], ["about", "/tentang"], ["faq", "/faq"],
  ];
  for (const [name, path] of list) {
    await p.goto(SITE + path, { waitUntil: "domcontentloaded" });
    await settle(p, 2500);
    await shot(p, `${name}_top`);
    await shot(p, `${name}_full`, { full: true });
  }
  // proof page: the new three wallet section
  await p.goto(SITE + "/bukti", { waitUntil: "domcontentloaded" });
  await settle(p, 2000);
  const sec = p.locator("h2", { hasText: "Three people, three rounds" }).first();
  await scrollTo(p, sec, 120);
  await shot(p, "proof_browser");
  // mainnet site
  await p.goto(MAIN + "/", { waitUntil: "domcontentloaded" });
  await settle(p, 2500);
  await shot(p, "mainnet_top");
  await p.goto(MAIN + "/dompet", { waitUntil: "domcontentloaded" });
  await settle(p, 2500);
  await shot(p, "mainnet_wallet");

  await tryRoom();
}

async function tryRoom() {
  const p = await profile();
  // judge room
  await p.goto(SITE + "/coba", { waitUntil: "domcontentloaded" });
  await settle(p, 2500);
  await shot(p, "try_top");
  const start = btn(p, /Start a round/);
  const c1 = await center(p, start);
  await shot(p, "try_start", { click: c1 });
  await start.click();
  await waitText(p, /Your turn to pay/, 120000);
  await p.waitForTimeout(800);
  const pay = btn(p, /Pay my share/);
  const c2 = await center(p, pay);
  await shot(p, "try_pay", { click: c2 });
  await pay.click();
  await p.waitForTimeout(2500);
  await shot(p, "try_locking");
  await waitText(p, /Settled/, 120000);
  await p.waitForTimeout(1500);
  await shot(p, "try_settled");
  // vanish room
  await p.goto(SITE + "/coba", { waitUntil: "domcontentloaded" });
  await settle(p, 2500);
  const van = btn(p, /Budi vanishes/);
  const c3 = await center(p, van);
  await shot(p, "try_vanish_start", { click: c3 });
  await van.click();
  await waitText(p, /Your turn to pay/, 120000);
  const pay2 = btn(p, /Pay my share/);
  const c4 = await center(p, pay2);
  await shot(p, "try_vanish_pay", { click: c4 });
  await pay2.click();
  await p.waitForTimeout(4000);
  await shot(p, "try_vanish_waiting");
  await waitText(p, /All refunded/, 180000);
  await p.waitForTimeout(1500);
  await shot(p, "try_refunded");

  // verifier
  await p.goto(SITE + "/verifikasi", { waitUntil: "domcontentloaded" });
  await settle(p, 4000);
  await shot(p, "verify_top");
  await shot(p, "verify_full", { full: true });
  const cheat = btn(p, /Try to cheat/);
  const c5 = await center(p, cheat);
  await shot(p, "verify_cheat", { click: c5 });
  await cheat.click();
  await p.waitForTimeout(3500);
  await shot(p, "verify_broken");
  const broken = p.locator("text=/content changed|link broken/").first();
  if (await broken.count()) { await scrollTo(p, broken, 300); await shot(p, "verify_broken_row"); }
  await p.context().close();
}

// ---------- the live circle ----------
async function startWallet(p, who, pw, shots) {
  await p.goto(SITE + "/dompet", { waitUntil: "domcontentloaded" });
  await settle(p, 1500);
  if (shots) await shot(p, "wallet_closed");
  const usePw = btn(p, /Use a password/);
  if (await usePw.count()) await usePw.click();
  await p.locator("input[type=password]").first().fill(pw);
  const start = btn(p, /Start the node/);
  const c = await center(p, start);
  if (shots) await shot(p, "wallet_password", { click: c });
  let started = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    await btn(p, /Start the node/).click();
    try { await waitText(p, /running in this tab/, 100000); started = true; break; } catch (e) {
      log(who, "node start retry", attempt);
      await p.reload({ waitUntil: "domcontentloaded" }); await settle(p, 1500);
      const u = btn(p, /Use a password/); if (await u.count()) await u.click();
      await p.locator("input[type=password]").first().fill(pw);
    }
  }
  if (!started) throw new Error(who + ": node did not start");
  await p.waitForTimeout(4000);
  // A wallet from an earlier run may already have a channel: give it time to show.
  for (let i = 0; i < 8 && !(await btn(p, /Get 200 test CKB/).count()); i++) await p.waitForTimeout(2500);
  if (!(await btn(p, /Get 200 test CKB/).count())) { log(who, "already funded"); return; }
  if (shots) await shot(p, "wallet_running");
  const top = btn(p, /Get 200 test CKB/);
  const c2 = await center(p, top);
  if (shots) await shot(p, "wallet_topup", { click: c2 });
  await top.click();
  log(who, "topping up");
  if (shots) {
    await waitText(p, /Step 1 of 2/, 60000).catch(() => {});
    await shot(p, "wallet_step1");
    await waitText(p, /Step 2 of 2/, 180000).catch(() => {});
    await shot(p, "wallet_step2");
  }
  await waitText(p, /Done: the hub sent you test CKB/, 480000);
  await p.waitForTimeout(3500);
  if (shots) { await scrollTo(p, p.locator("text=/Spendable over Fiber/").first(), 260); await shot(p, "wallet_funded"); }
  log(who, "funded");
}

async function unlock(p, pw) {
  await settle(p, 1500);
  const usePw = btn(p, /Use a password/);
  if (await usePw.count()) await usePw.click();
  const inp = p.locator("input[type=password]").first();
  if (await inp.count()) {
    await inp.fill(pw);
    await btn(p, /Start the node/).click();
  }
  await waitText(p, /Your Fiber node is on/, 120000);
}

async function flow() {
  fs.mkdirSync("profiles", { recursive: true });
  const pwFile = "profiles/pw.json";
  const pws = fs.existsSync(pwFile) ? JSON.parse(fs.readFileSync(pwFile, "utf8")) : {};
  const people = [
    { who: "Ani", phone: "081200002001" },
    { who: "Budi", phone: "081200002002" },
    { who: "Citra", phone: "081200002003" },
  ];
  for (const m of people) { m.pw = pws[m.who] ??= `demo-${m.who.toLowerCase()}-${Date.now().toString(36)}`; }
  fs.writeFileSync(pwFile, JSON.stringify(pws));
  for (const m of people) m.page = await profile(m.who);
  openContexts.push(...people.map((m) => m.page.context()));
  const [ani, budi, citra] = people;

  // RESUME=1 continues the circle saved in meta._circle with the funded wallets.
  const resume = process.env.RESUME && meta._circle;
  let id, code;
  if (resume) ({ id, code } = meta._circle);
  // Ani first (she is filmed), the others a little later so the hub opens one channel at a time.
  if (!resume) await Promise.all(people.map(async (m, i) => { await new Promise((r) => setTimeout(r, i * 25000)); await startWallet(m.page, m.who, m.pw, i === 0); }));

  const a = ani.page;
  if (!resume) {
  // create the circle
  await a.goto(SITE + "/buat", { waitUntil: "domcontentloaded" });
  await settle(a, 2000);
  await shot(a, "create_empty");
  const first = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  await setInput(a, "main input", 0, "Arisan RT 05");
  await setInput(a, "main input", 1, "100000");
  await setInput(a, "main input", 2, "3");
  await btn(a, /Draw$/).click().catch(() => {});
  await btn(a, /Week$/).click().catch(() => {});
  await setInput(a, "main input", 3, first);
  await setInput(a, "main input", 4, "3");
  await a.waitForTimeout(600);
  await shot(a, "create_filled");
  await setInput(a, "main input", 5, "Ani");
  await setInput(a, "main input", 6, ani.phone);
  await a.waitForTimeout(600);
  const plan = a.locator("text=/YOUR CIRCLE'S PLAN|Your circle's plan/i").first();
  if (await plan.count()) { await scrollTo(a, plan, 140); await shot(a, "create_plan"); }
  const create = btn(a, /Create on CKB testnet/);
  const cc = await center(a, create);
  await shot(a, "create_submit", { click: cc });
  await create.click();
  await a.waitForURL(/\/bendahara/, { timeout: 60000 });
  await settle(a, 2000);
  await shot(a, "treasurer_invite");
  id = a.url().match(/\/l\/([^/]+)/)[1];
  code = (await a.evaluate(() => document.querySelector("main").innerText)).match(/\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/)[1];
  log("circle", id, code);
  meta._circle = { id, code }; save();
  }

  // members join
  for (const m of (process.env.SKIP_JOIN ? [] : [budi, citra])) {
    const p = m.page;
    await p.goto(`${SITE}/gabung/${code}`, { waitUntil: "domcontentloaded" });
    await settle(p, 2000);
    if (m === budi) await shot(p, "join_empty");
    await setInput(p, "main input", 0, m.who);
    await setInput(p, "main input", 1, m.phone);
    await p.waitForTimeout(500);
    const j = btn(p, /Join$/);
    const cj = await center(p, j);
    if (m === budi) await shot(p, "join_filled", { click: cj });
    await j.click();
    await p.waitForURL(/\/l\/[^/]+$/, { timeout: 60000 });
    await settle(p, 1500);
    if (m === citra) await shot(p, "join_done");
  }

  // treasurer starts and opens round one
  await a.goto(`${SITE}/l/${id}/bendahara`, { waitUntil: "domcontentloaded" });
  await settle(a, 2500);
  await waitText(a, /Start the circle/, 60000);
  const st = btn(a, /Start the circle/);
  const cs = await center(a, st);
  await shot(a, "treasurer_ready", { click: cs });
  await st.click();
  await waitText(a, /Open now/, 60000);
  await a.waitForTimeout(1000);
  const op = btn(a, /Open now/);
  const co = await center(a, op);
  await shot(a, "treasurer_drawn", { click: co });
  await op.click();
  await waitText(a, /preparing invoices|collecting/, 60000);
  await a.waitForTimeout(1500);
  await shot(a, "treasurer_open");

  // who receives round one?
  const circle = await (await fetch(`${API}/circles/${id}`)).json();
  const recId = circle.rounds[0].recipientId;
  const recName = circle.members.find((m) => m.id === recId).displayName;
  log("recipient", recName);
  meta._circle.recipient = recName; save();
  const recipient = people.find((m) => m.who === recName);
  const payers = people.filter((m) => m !== recipient);

  // everyone opens the circle with their node on
  for (const m of people) {
    await m.page.goto(`${SITE}/l/${id}`, { waitUntil: "domcontentloaded" });
    await unlock(m.page, m.pw);
  }
  await Promise.all(payers.map((m) => waitText(m.page, /Pay from browser wallet/, 180000)));
  await payers[0].page.waitForTimeout(1500);
  await shot(recipient.page, "round_recipient_waiting");

  const p0 = payers[0].page;
  const pb = btn(p0, /Pay from browser wallet/);
  await scrollTo(p0, p0.locator("text=/Round 1/").first(), 120);
  const cp = await center(p0, pb);
  await shot(p0, "round_pay", { click: cp, who: payers[0].who });
  meta.round_pay.who = payers[0].who; save();
  await pb.click();
  await waitText(p0, /1\/2 shares locked/, 120000);
  await p0.waitForTimeout(1000);
  await scrollTo(p0, p0.locator("text=/Round 1/").first(), 120);
  await shot(p0, "round_one_locked");
  meta.round_one_locked.who = payers[0].who; save();

  const p1 = payers[1].page;
  await btn(p1, /Pay from browser wallet/).click();
  await waitText(recipient.page, /2\/2 shares locked|waiting for keys|settled/, 120000);
  await recipient.page.waitForTimeout(800);
  await scrollTo(recipient.page, recipient.page.locator("text=/Round 1/").first(), 120);
  await shot(recipient.page, "round_all_locked");

  // settled
  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    const c = await (await fetch(`${API}/circles/${id}`)).json();
    if (c.rounds[0].status === "settled") break;
    await recipient.page.waitForTimeout(3000);
  }
  await recipient.page.reload({ waitUntil: "domcontentloaded" });
  await unlock(recipient.page, recipient.pw).catch(() => {});
  await recipient.page.waitForTimeout(3000);
  await shot(recipient.page, "round_settled");
  const rec = recipient.page.locator("text=/CHAINED RECORD|Chained record/i").first();
  if (await rec.count()) { await scrollTo(recipient.page, rec, 120); await shot(recipient.page, "round_record"); }
  // proof drawer of one share
  const share = recipient.page.locator("button:visible", { hasText: /settled/ }).first();
  if (await share.count()) {
    await scrollTo(recipient.page, recipient.page.locator("text=/Round 1/").first(), 120);
    const cd = await center(recipient.page, share);
    await shot(recipient.page, "round_drawer_click", { click: cd });
    await share.click();
    await recipient.page.waitForTimeout(1500);
    await shot(recipient.page, "round_drawer");
  }
  // treasurer view after settle
  await a.goto(`${SITE}/l/${id}/bendahara`, { waitUntil: "domcontentloaded" });
  await settle(a, 2500);
  await shot(a, "treasurer_after");
  for (const m of people) await m.page.context().close();
}

try {
  if (!only || only === "pages") await pages();
  if (only === "try") await tryRoom();
  if (!only || only === "flow") await flow();
  log("DONE");
} catch (e) {
  log("FAILED", e.stack ?? e);
  process.exitCode = 1;
} finally {
  // close wallet profiles cleanly so their storage is written to disk
  for (const c of openContexts) await c.close().catch(() => {});
  await browser.close();
}
