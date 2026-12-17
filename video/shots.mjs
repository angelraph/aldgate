// Screenshots of the live sites for the repository's media folder.
import { chromium } from "playwright";
import fs from "node:fs";
const OUT = "../media";
fs.mkdirSync(OUT, { recursive: true });
const T = "https://aldgate-five.vercel.app", M = "https://aldgate-mainnet.vercel.app";
const shots = [
  ["landing.png", T + "/"],
  ["landing-mainnet.png", M + "/"],
  ["how-it-works.png", T + "/cara-kerja"],
  ["judge-room.png", T + "/coba"],
  ["proof.png", T + "/bukti"],
  ["verify.png", T + "/verifikasi"],
  ["wallet.png", T + "/dompet"],
  ["security.png", T + "/keamanan"],
  ["create.png", T + "/buat"],
];
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => { try { localStorage.setItem("aldgate-lang", "en"); } catch {} });
for (const [name, url] of shots) {
  const p = await ctx.newPage();
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(6000);
  await p.screenshot({ path: `${OUT}/${name}` });
  console.log("saved", name);
  await p.close();
}
const ph = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
await ph.addInitScript(() => { try { localStorage.setItem("aldgate-lang", "en"); } catch {} });
const pp = await ph.newPage();
await pp.goto(T + "/", { waitUntil: "domcontentloaded" }); await pp.waitForTimeout(6000);
await pp.screenshot({ path: `${OUT}/mobile.png` }); console.log("saved mobile.png");
await b.close();
