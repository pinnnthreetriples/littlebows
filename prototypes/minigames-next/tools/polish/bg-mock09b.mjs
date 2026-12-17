// node tools/polish/bg-mock09b.mjs <sketch> <out.jpg> [port=5189] [bgOnly.png]  (bgOnly: the same view with the whole interface hidden)
// Mock-up 09b: the home (demo, ticker, discount plate -20 %) at 390x844 with the sketch standing in for the backdrop's far
// picture (route swap in the page only; the side/near layers and the rays are switched off). No file in src/ or art/ changes.
import { chromium } from "@playwright/test";
import sharp from "sharp";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [sketch, out, port = "5189", bgOnly] = process.argv.slice(2);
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
  for (const k of ["sideL", "sideR", "nearL", "nearR", "rays"]) bd[k].renderable = false;
  for (const d of bd.children) if (d !== bd.far) d.renderable = false;
});
await page.evaluate(() => window.__probe.freeze(33000));
await page.waitForTimeout(500);
const png = await page.screenshot();
await sharp(png).jpeg({ quality: 84 }).toFile(path.resolve(out));
if (bgOnly) {
  await page.evaluate(() => { const find = (n, l) => { if (n.label === l) return n; for (const c of n.children ?? []) { const r = find(c, l); if (r) return r; } return null; }; find(window.__probe.stage(), "page").visible = false; });
  await page.waitForTimeout(300);
  await sharp(await page.screenshot()).resize(390, 844).png().toFile(path.resolve(bgOnly));
}
await b.close();
