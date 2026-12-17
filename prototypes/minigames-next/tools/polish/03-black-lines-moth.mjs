// node tools/polish/03-black-lines-moth.mjs <prefix> [port] : 12 frames, 120 ms apart, of the empty sector's moth (home, high quality), one strip
import { chromium } from "@playwright/test";
import path from "node:path";
import sharp from "sharp";
import { GL_ARGS } from "../gl.mjs";
const [prefix, port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "03-black-lines");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${port}/index.html?demo&n=6`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3500);
const bufs = [];
for (let i = 0; i < 12; i++) { bufs.push(await sharp(await page.screenshot({ clip: { x: 150, y: 485, width: 50, height: 45 } })).resize(300, 270, { kernel: "lanczos3" }).toBuffer()); await page.waitForTimeout(120); }
await sharp({ create: { width: 300 * 4, height: 270 * 3, channels: 3, background: "#000" } }).composite(bufs.map((x, i) => ({ input: x, left: (i % 4) * 300, top: Math.floor(i / 4) * 270 }))).png().toFile(path.join(out, `${prefix}-moth.png`));
await b.close();
