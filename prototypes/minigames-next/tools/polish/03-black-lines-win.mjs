// node tools/polish/03-black-lines-win.mjs <prefix> [port] : the win window of every sector (show=0..5) as a montage
import { chromium } from "@playwright/test";
import path from "node:path";
import sharp from "sharp";
import { GL_ARGS } from "../gl.mjs";
const [prefix, port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "03-black-lines");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const bufs = [];
for (let s = 0; s < 6; s++) {
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&n=6&to=${s}&show=${s}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(6000);
  bufs.push(await sharp(await page.screenshot({ clip: { x: 20, y: 200, width: 350, height: 450 } })).resize(350, 450).toBuffer());
  await page.close();
}
await sharp({ create: { width: 350 * 3, height: 450 * 2, channels: 3, background: "#000" } }).composite(bufs.map((x, i) => ({ input: x, left: (i % 3) * 350, top: Math.floor(i / 3) * 450 }))).png().toFile(path.join(out, `${prefix}-win.png`));
await b.close();
