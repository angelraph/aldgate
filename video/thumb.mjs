// Builds media/demo-thumbnail.jpg: the landing screenshot with a play button and the film length.
import { chromium } from "playwright";
import fs from "node:fs";
const img = "data:image/png;base64," + fs.readFileSync("../media/landing.png").toString("base64");
const html = `<html><body style="margin:0;width:1280px;height:720px;position:relative;overflow:hidden;font-family:Segoe UI,Arial,sans-serif">
<img src="${img}" style="width:1280px;height:800px;object-fit:cover;filter:brightness(.55)">
<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px">
  <div style="width:150px;height:150px;border-radius:50%;background:#10b981;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 50px rgba(0,0,0,.5)">
    <div style="width:0;height:0;border-top:34px solid transparent;border-bottom:34px solid transparent;border-left:56px solid #fff;margin-left:12px"></div></div>
  <div style="color:#fff;font-size:46px;font-weight:800;text-shadow:0 2px 16px rgba(0,0,0,.7)">Watch the Aldgate demo (4:04)</div>
  <div style="color:#d1fae5;font-size:26px;text-shadow:0 2px 12px rgba(0,0,0,.7)">An arisan on Fiber Network where nobody holds the pot</div>
</div></body></html>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.setContent(html); await p.waitForTimeout(500);
await p.screenshot({ path: "../media/demo-thumbnail.jpg", type: "jpeg", quality: 88 });
await b.close(); console.log("ok");
