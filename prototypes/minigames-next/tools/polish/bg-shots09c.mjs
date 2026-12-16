// node tools/polish/bg-shots09c.mjs <outDir> [port=5189] [q=high] [sizes=390x844,402x874,320x480,844x390]
// Shots of the home (demo, ticker, discount plate -20 %) for the night garden: after-<size>.jpg with the interface, bg-<size>.png
// without it (the numbers), and life-<n>.png: 4 frames of the backdrop's motion at 390x844 (real time, 1.7 s apart).
import { chromium } from "@playwright/test";
import sharp from "sharp";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [outDir, port = "5189", q = "high", sizes = "390x844,402x874,320x480,844x390"] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const out = (n) => path.join(path.resolve(outDir), n);
const open = async (w, h) => {
  const page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })).newPage();
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=${q}&keys=3&disc=20`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(3500);
  return page;
};
const hidePage = (page, on) => page.evaluate((on) => { const f = (n, l) => { if (n.label === l) return n; for (const c of n.children ?? []) { const r = f(c, l); if (r) return r; } return null; }; f(window.__probe.stage(), "page").visible = !on; }, on);
for (const s of sizes.split(",")) {
  const [w, h] = s.split("x").map(Number);
  const page = await open(w, h);
  await page.evaluate(() => window.__probe.freeze(33000));
  await page.waitForTimeout(500);
  await sharp(await page.screenshot()).jpeg({ quality: 84 }).toFile(out(`after-${s}.jpg`));
  await hidePage(page, true);
  await page.waitForTimeout(300);
  await sharp(await page.screenshot()).resize(w, h).png().toFile(out(`bg-${s}.png`));
  await page.context().close();
}
if (process.env.LIFE) {
  // 4 frames of the top band (y 100..340, both lantern corners) one under another: the lanterns' sway and flicker, the fireflies
  const page = await open(390, 844);
  const fr = [];
  for (let i = 0; i < 4; i++) { fr.push(await sharp(await page.screenshot()).resize(390, 844).extract({ left: 0, top: 100, width: 390, height: 240 }).png().toBuffer()); await page.waitForTimeout(1700); }
  await sharp({ create: { width: 390, height: 240 * 4 + 30, channels: 3, background: "#000" } }).composite(fr.map((input, i) => ({ input, left: 0, top: i * 250 }))).jpeg({ quality: 86 }).toFile(out("life.jpg"));
}
await b.close();
