// node tools/polish/bg-mock.mjs <sketch.png> <out.png> [WxH=390x844] [port=5189]
// Mock-up: the home (demo) with a sketch standing in for the backdrop's far picture (route swap in the page only; the
// mid/near layers and the rays are switched off), to judge a background direction under the real interface.
import { chromium } from "@playwright/test";
import sharp from "sharp";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [sketch, out, size = "390x844", port = "5189"] = process.argv.slice(2);
const [W, H] = size.split("x").map(Number);
const webp = await sharp(path.resolve(sketch)).webp({ quality: 90 }).toBuffer();
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
await page.route(/bg_far.*\.webp/, (r) => r.fulfill({ body: webp, contentType: "image/webp" }));
await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&keys=3`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  const find = (n) => { if (n.label === "backdrop") return n; for (const c of n.children ?? []) { const r = find(c); if (r) return r; } return null; };
  const bd = find(window.__probe.stage());
  for (const k of ["sideL", "sideR", "nearL", "nearR", "rays"]) bd[k].renderable = false;
  for (const d of bd.children) if (d !== bd.far) d.renderable = false;
});
await page.evaluate(() => window.__probe.freeze(33000));
await page.waitForTimeout(500);
await page.screenshot({ path: path.resolve(out) });
await b.close();
