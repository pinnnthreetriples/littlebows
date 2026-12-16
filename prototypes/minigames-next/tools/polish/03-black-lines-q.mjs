// node tools/polish/03-black-lines-q.mjs <prefix> <q> [port] : empty sector crop at a quality level, 4 moments, as one strip
import { chromium } from "@playwright/test";
import path from "node:path";
import sharp from "sharp";
import { GL_ARGS } from "../gl.mjs";
const [prefix, q, port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "03-black-lines");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${port}/index.html?demo&n=6&q=${q}`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3500);
const bufs = [];
for (let i = 0; i < 4; i++) { bufs.push(await page.screenshot({ clip: { x: 160, y: 435, width: 80, height: 85 } })); await page.waitForTimeout(900); }
await sharp({ create: { width: 240 * 4, height: 255, channels: 3, background: "#000" } }).composite(bufs.map((x, i) => ({ input: x, left: i * 240, top: 0 }))).png().toFile(path.join(out, `${prefix}-q-${q}.png`));
await b.close();
