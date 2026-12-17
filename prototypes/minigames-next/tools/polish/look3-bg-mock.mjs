// node tools/polish/look3-bg-mock.mjs <sketch> <out.jpg> [port=5193]
// Look 3, item 1: the home (demo, ticker, discount plate -20 %) at 390x844 with a background sketch standing in for the
// backdrop's far picture (route swap in the page only; every other backdrop layer is switched off). No file in src/ or art/ changes.
import { chromium } from "@playwright/test";
import sharp from "sharp";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [sketch, out, port = "5193"] = process.argv.slice(2);
const webp = await sharp(path.resolve(sketch)).webp({ quality: 92 }).toBuffer();
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
await page.route(/bg_far.*\.webp/, (r) => r.fulfill({ body: webp, contentType: "image/webp" }));
await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&keys=3&disc=20`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3500);
await page.evaluate(() => {
  const find = (n) => { if (n.label === "backdrop") return n; for (const c of n.children ?? []) { const r = find(c); if (r) return r; } return null; };
  const bd = find(window.__probe.stage());
  for (const d of bd.children) if (d !== bd.far) d.renderable = false;
});
await page.evaluate(() => window.__probe.freeze(33000));
await page.waitForTimeout(500);
await sharp(await page.screenshot()).jpeg({ quality: 86 }).toFile(path.resolve(out));
await b.close();
