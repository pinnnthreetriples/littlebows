// node tools/polish/home-film.mjs <outDir> <prefix> [WxH] [port] : home -> game and back, 5 shots each with the game's clock slowed down.
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [outDir, prefix, size = "390x844", port = "5186"] = process.argv.slice(2);
const [W, H] = size.split("x").map(Number);
const out = path.resolve(import.meta.dirname, "..", "..", outDir);
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
await page.addInitScript(() => { globalThis.__gsapHook = (g) => { window.__g = g; }; });
await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&keys=3`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3500);
const slow = (k) => page.evaluate((k) => { window.__g.globalTimeline.timeScale(k); }, k);
await slow(0.12);
await page.mouse.click(W / 2, 380);
const rim = [];
for (let i = 1; i <= 5; i++) {
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(out, `${prefix}-in${i}.png`) });
}
await slow(1);
await page.waitForTimeout(4000);
await page.evaluate(() => window.__probe.back());
await slow(0.12);
for (let i = 1; i <= 5; i++) {
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(out, `${prefix}-out${i}.png`) });
}
await b.close();
