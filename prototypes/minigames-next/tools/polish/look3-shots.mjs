// look3: the home at one size (and the game after the camera's move in). node tools/polish/look3-shots.mjs <port> <outDir> <w> <h> [game]
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const [port, out, W, H, game] = process.argv.slice(2);
const w = +W, h = +H;
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const p = await ctx.newPage();
await p.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&to=3`);
await p.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await p.waitForTimeout(3000);
await p.screenshot({ path: `${out}/home-${w}x${h}.png` });
if (game) {
  const hk = await p.evaluate(() => window.__probe.hook("spinShow"));
  await p.touchscreen.tap(Math.round(hk?.wheel?.x ?? w / 2), Math.round(hk?.wheel?.y ?? h * 0.45));
  await p.waitForFunction(() => window.__probe.hook("spinShow")?.camSettled, null, { timeout: 15000 });
  await p.screenshot({ path: `${out}/game-${w}x${h}.png` });
}
await b.close();
