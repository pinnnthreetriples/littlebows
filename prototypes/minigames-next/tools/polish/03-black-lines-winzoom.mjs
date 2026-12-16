// node tools/polish/03-black-lines-winzoom.mjs <prefix> [port] : the empty prize's win window, box close up at x3
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [prefix, port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "03-black-lines");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${port}/index.html?demo&n=6&to=3&show=3`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(6000);
await page.screenshot({ path: path.join(out, `${prefix}-win-box.png`), clip: { x: 100, y: 230, width: 190, height: 200 } });
await b.close();
