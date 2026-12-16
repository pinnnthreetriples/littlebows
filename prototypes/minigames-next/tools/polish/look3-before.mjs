// look3: what the player sees now. node tools/polish/look3-before.mjs <port> <outDir> <w> <h>
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const [port, out, W, H] = process.argv.slice(2);
const w = +W, h = +H;
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const p = await ctx.newPage();
await p.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&to=3`);
await p.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await p.waitForTimeout(3000);
await p.screenshot({ path: `${out}/home-${w}x${h}.png` });
const hk = await p.evaluate(() => window.__probe.hook("spinShow"));
console.log(JSON.stringify(hk).slice(0, 600));
await p.touchscreen.tap(Math.round(hk?.wheel?.x ?? w / 2), Math.round(hk?.wheel?.y ?? h * 0.45));
const t0 = Date.now();
for (let i = 0; i < 8; i++) { await p.waitForTimeout(150); await p.screenshot({ path: `${out}/zoom-${w}x${h}-${i}.png` }); }
await p.waitForFunction(() => window.__probe.hook("spinShow")?.camSettled, null, { timeout: 15000 });
await p.screenshot({ path: `${out}/game-${w}x${h}.png` });
let n = 0;
for (let i = 0; i < 200 && n < 10; i++) {
  await p.waitForTimeout(100);
  if (!(await p.evaluate(() => window.__probe.hook("spinShow")?.hands))) continue;
  await p.screenshot({ path: `${out}/hint-${w}x${h}-${n++}.png` });
  await p.waitForTimeout(120);
}
console.log("hint frames", n);
await b.close();
