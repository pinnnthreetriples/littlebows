// node tools/polish/03-black-lines-spin.mjs <prefix> [port] : in the game, spin the wheel onto the empty sector (to=3) and film the wheel (frames into a folder-less montage per 12)
import { chromium } from "@playwright/test";
import path from "node:path";
import sharp from "sharp";
import { GL_ARGS } from "../gl.mjs";
const [prefix, port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "03-black-lines");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${port}/index.html?demo&n=6&to=3`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3000);
await page.mouse.click(195, 380);
await page.waitForTimeout(2500);
await page.mouse.click(195, 400); // the hub: spin
const frames = [];
for (let i = 0; i < 24; i++) { frames.push(await sharp(await page.screenshot({ clip: { x: 0, y: 150, width: 390, height: 320 } })).resize(390, 320).toBuffer()); await page.waitForTimeout(i < 8 ? 250 : 500); }
const cols = 4;
await sharp({ create: { width: 390 * cols, height: 320 * 6, channels: 3, background: "#000" } }).composite(frames.map((x, i) => ({ input: x, left: (i % cols) * 390, top: Math.floor(i / cols) * 320 }))).png().toFile(path.join(out, `${prefix}-spin.png`));
await page.screenshot({ path: path.join(out, `${prefix}-spin-end.png`) });
await b.close();
