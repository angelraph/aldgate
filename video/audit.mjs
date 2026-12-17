// Visits every page on both sites: saves the visible text, console errors,
// failed requests, and checks every internal link answers.
import { chromium } from "playwright";
import fs from "node:fs";
const SITES = (process.env.SITES ?? "https://aldgate-five.vercel.app,https://aldgate-mainnet.vercel.app").split(",");
const b = await chromium.launch();
const out = [];
const seenLinks = new Map();
for (const site of SITES) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem("aldgate-lang", "en"); } catch {} });
  const p = await ctx.newPage();
  const queue = ["/"]; const done = new Set();
  while (queue.length) {
    const path = queue.shift(); if (done.has(path)) continue; done.add(path);
    const errs = [];
    const onC = (m) => { if (m.type() === "error" && !/Failed to load resource.*(favicon|_rsc)/.test(m.text())) errs.push("console: " + m.text().slice(0, 200)); };
    const onF = (r) => { if (!/_rsc|google|vercel-insights|vitals/.test(r.url())) errs.push("reqfail: " + r.url().slice(0, 120) + " " + r.failure()?.errorText); };
    const onE = (e) => errs.push("pageerror: " + String(e).slice(0, 200));
    p.on("console", onC); p.on("requestfailed", onF); p.on("pageerror", onE);
    let status = 0;
    try { const r = await p.goto(site + path, { waitUntil: "domcontentloaded", timeout: 45000 }); status = r?.status() ?? 0; await p.waitForTimeout(3500); } catch (e) { errs.push("goto: " + e.message.slice(0, 120)); }
    const text = await p.evaluate(() => document.body.innerText).catch(() => "");
    const links = await p.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.href)).catch(() => []);
    for (const l of links) {
      const u = new URL(l);
      if (u.origin === site && !/\/l\/|\/gabung\/|\/bendahara/.test(u.pathname)) { if (!done.has(u.pathname)) queue.push(u.pathname); }
      else if (/^https?:/.test(l) && !seenLinks.has(l)) seenLinks.set(l, site + path);
    }
    p.off("console", onC); p.off("requestfailed", onF); p.off("pageerror", onE);
    out.push(`\n######## ${site}${path} [${status}]\n${errs.map((e) => "!! " + e).join("\n")}\n${text}`);
    console.log(site + path, status, errs.length);
  }
  await ctx.close();
}
// external and cross-site links
for (const [l, from] of seenLinks) {
  if (/mailto:|t\.me|twitter|x\.com|linkedin/.test(l)) continue;
  try { const r = await fetch(l, { method: "GET", redirect: "follow" }); if (r.status >= 400) out.push(`!! BROKEN LINK ${r.status} ${l} (from ${from})`); }
  catch (e) { out.push(`!! BROKEN LINK ${l} (from ${from}) ${e.message}`); }
}
fs.writeFileSync("audit.txt", out.join("\n"));
await b.close();
console.log("done", seenLinks.size, "outside links checked");

