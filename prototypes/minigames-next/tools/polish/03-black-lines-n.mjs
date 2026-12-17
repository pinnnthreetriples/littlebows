// node tools/polish/03-black-lines-n.mjs <prefix> [port] : the home wheel with n=4,5,7,8 sectors (the empty one lands on other glass colours), x3 crops
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [prefix, port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "review", "polish", "03-black-lines");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
for (const n of [4, 5, 7, 8, 10, 12]) {
  const page = await ctx.newPage();
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&n=${n}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(out, `${prefix}-n${n}.png`), clip: { x: 20, y: 220, width: 350, height: 330 } });
  await page.close();
}
await b.close();
