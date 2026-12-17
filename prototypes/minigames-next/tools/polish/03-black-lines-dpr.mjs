// node tools/polish/03-black-lines-dpr.mjs <prefix> [port] : the empty sector on the home at device pixel ratios 1, 1.5, 2, 3 (crop upscaled with nearest), one strip
import { chromium } from "@playwright/test";
import path from "node:path";
import sharp from "sharp";
import { GL_ARGS } from "../gl.mjs";
const [prefix, port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "03-black-lines");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const bufs = [];
for (const dsf of [1, 1.5, 2, 3]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: dsf });
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&n=6`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(3500);
  bufs.push(await sharp(await page.screenshot({ clip: { x: 160, y: 435, width: 80, height: 85 } })).resize(320, 340, { kernel: "nearest" }).toBuffer());
  await ctx.close();
}
await sharp({ create: { width: 320 * 4, height: 340, channels: 3, background: "#000" } }).composite(bufs.map((x, i) => ({ input: x, left: i * 320, top: 0 }))).png().toFile(path.join(out, `${prefix}-dpr.png`));
await b.close();
