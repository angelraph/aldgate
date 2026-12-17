// Starts a brand-new wallet in a clean browser and logs what happens. Usage: node fresh.mjs <site>
import { chromium } from "playwright";
const site = process.argv[2] ?? "https://aldgate-five.vercel.app";
const b = await chromium.launch(); const ctx = await b.newContext(); const p = await ctx.newPage();
const t0 = Date.now(); const s = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
p.on("console", (m) => { const t = m.text(); if (/ERROR|WARN|error|panic|Starting|started|Database|peer/i.test(t) && !/Failed to load resource/.test(t)) console.log(s(), "C", t.replace(/%c|color:[^;]*;?|padding:[^;]*;?|background:[^;]*;?|font-weight:[^;]*;?/g, "").slice(0, 220)); });
const big = new Map();
if (0) p.on("requestfinished", async (r) => { try { const sz = (await r.sizes()).responseBodySize; if (sz > 500000 || /wasm|worker/.test(r.url())) console.log(s(), "REQ", Math.round(sz / 1e6 * 10) / 10, "MB", r.url().slice(0, 110)); } catch {} });
if (0) p.on("requestfailed", (r) => console.log(s(), "REQFAIL", r.url().slice(0, 110), r.failure()?.errorText));
p.on("pageerror", (e) => console.log(s(), "PAGEERROR", String(e).slice(0, 200)));
await p.goto(site + "/dompet", { waitUntil: "domcontentloaded" }); p.waitForLoadState("load", { timeout: 300000 }).then(() => console.log(s(), "LOAD EVENT")); await p.waitForTimeout(4000);
await p.evaluate(() => localStorage.setItem("aldgate:debug", "1"));
await p.reload({ waitUntil: "domcontentloaded" }); p.waitForLoadState("load", { timeout: 300000 }).then(() => console.log(s(), "LOAD EVENT after reload")).catch(() => {}); await p.waitForTimeout(4000);
const u = p.locator("button:visible", { hasText: /Use a password/ }).first(); if (await u.count()) await u.click();
const PW = "throwaway-" + Date.now();
await p.locator("input[type=password]").first().fill(PW);
console.log(s(), "click start");
await p.locator("button:visible", { hasText: /Start the node/ }).first().click();
try { await p.waitForFunction(() => /running in this tab/.test(document.body.innerText), null, { timeout: 400000, polling: 2000 }); console.log(s(), "STARTED"); }
catch { console.log(s(), "NOT STARTED:", (await p.evaluate(() => document.querySelector("main").innerText)).match(/The node did not start[^\n]*|[^\n]*rror[^\n]*/)?.[0]); }
console.log(s(), "DBS", JSON.stringify(await p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))));
console.log(s(), "isolated", await p.evaluate(() => self.crossOriginIsolated), "SAB", await p.evaluate(() => typeof SharedArrayBuffer));
if (process.argv[3] === "peer") {
  await p.waitForTimeout(25000);
  const main = await p.evaluate(() => document.querySelector("main").innerText);
  console.log(s(), "WALLET BOX", main.replace(/\n+/g, " | ").slice(0, 700));
}
if (process.argv[3] === "retry") {
  await p.reload({ waitUntil: "domcontentloaded" }); p.waitForLoadState("load", { timeout: 300000 }).then(() => console.log(s(), "LOAD EVENT after reload")).catch(() => {}); await p.waitForTimeout(4000);
  const u2 = p.locator("button:visible", { hasText: /Use a password/ }).first(); if (await u2.count()) await u2.click();
  await p.locator("input[type=password]").first().fill(PW);
  console.log(s(), "click start again");
  await p.locator("button:visible", { hasText: /Start the node/ }).first().click();
  try { await p.waitForFunction(() => /running in this tab/.test(document.body.innerText), null, { timeout: 90000 }); console.log(s(), "STARTED on retry"); } catch { console.log(s(), "retry failed too"); }
}
await b.close();

