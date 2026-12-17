// Start-up long frames and texture memory per quality level, read from the built-in telemetry (window.__tele, the same
// numbers as the ?tele=1 panel). For each level: a fresh page, the first 8 s on the home (frames over 50 ms, the worst
// frame gaps, texture MiB), then the game (8 s) and the deck window's pictures (a video win) for the texture peak.
// Usage: TELE_BASE=https://…/next/ node tools/startup-tele.mjs [ultra high low lite]   (PW_CHROME = chromium path)
import { chromium } from "@playwright/test";
const BASE = process.env.TELE_BASE ?? "http://127.0.0.1:5181/";
const levels = process.argv.slice(2).length ? process.argv.slice(2) : ["ultra", "high", "low", "lite"];
// TELE_GPU=1: the machine's own GPU (ANGLE D3D11) instead of the software renderer
const args = process.env.TELE_GPU ? ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const b = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined, args, headless: !process.env.TELE_GPU });
const rows = [];
for (const q of levels) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: "ru-RU" });
  const page = await ctx.newPage();
  // every frame gap from the very first frame, before the game's own telemetry starts
  await page.addInitScript(() => {
    const gaps = [];
    let last = 0;
    const f = (t) => { if (last) gaps.push(t - last); last = t; requestAnimationFrame(f); };
    requestAnimationFrame(f);
    window.__gaps = gaps;
  });
  const t0 = Date.now();
  await page.goto(`${BASE}index.html?demo&tele=1&q=${q}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 90000 });
  const readyS = (Date.now() - t0) / 1000;
  await page.waitForTimeout(8000);
  const home = await page.evaluate(() => {
    const g = window.__gaps.slice();
    const s = window.__tele.snapshot();
    return { s, frames: g.length, over50: g.filter((x) => x > 50).length, over100: g.filter((x) => x > 100).length, worst: g.sort((a, c) => c - a).slice(0, 3).map((x) => Math.round(x)) };
  });
  await page.mouse.click(195, 376);
  await page.waitForTimeout(8000);
  const game = await page.evaluate(() => window.__tele.snapshot());
  await page.goto(`${BASE}index.html?demo&tele=1&q=${q}&show=0`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 90000 });
  await page.waitForTimeout(9000);
  const win = await page.evaluate(() => window.__tele.snapshot());
  const gpu = await page.evaluate(() => { const c = document.createElement("canvas").getContext("webgl"); const e = c?.getExtension("WEBGL_debug_renderer_info"); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?"; });
  rows.push({ q, gpu: String(gpu).slice(0, 40), resolution: home.s.resolution, readyS, frames8s: home.frames, over50: home.over50, over100: home.over100, worstMs: home.worst.join("/"), homeMiB: home.s.textureMiB, gameMiB: game.textureMiB, winMiB: win.textureMiB, drawHome: home.s.drawCallsMax, drawGame: game.drawCallsMax });
  await ctx.close();
}
console.table(rows);
console.log(JSON.stringify(rows));
await b.close();
