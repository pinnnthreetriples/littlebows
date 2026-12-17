// node tools/polish/03-black-lines-shots.mjs <prefix> [port] : the home wheel with the empty sector, resting (several moments) and after a tap into the game
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [prefix = "before", port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "03-black-lines");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${port}/index.html?demo&n=6`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3500);
const clip = { x: 150, y: 425, width: 100, height: 100 };
for (let i = 0; i < 3; i++) { await page.screenshot({ path: path.join(out, `${prefix}-rest${i}.png`), clip }); await page.waitForTimeout(700); }
await page.screenshot({ path: path.join(out, `${prefix}-wheel.png`), clip: { x: 20, y: 210, width: 350, height: 330 } });
await page.mouse.click(195, 380); // tap on the wheel: the camera comes closer
await page.waitForTimeout(2500);
await page.screenshot({ path: path.join(out, `${prefix}-game.png`) });
await b.close();
