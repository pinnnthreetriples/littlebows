// node tools/polish/home-shots.mjs <outDir> <prefix> <query> <WxH>[,WxH...] [port]
// Home screen shots (demo) + the wheel's rim diameter and the neighbours' rectangles (probe hook homeRects).
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [outDir = "trash/polish-01-big-wheel", prefix = "x", query = "", sizes = "390x844", port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", outDir);
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
for (const size of sizes.split(",")) {
  const [W, H] = size.split("x").map(Number);
  const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&keys=3&${query}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(3500);
  await page.evaluate(() => window.__probe.freeze(33000));
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => window.__probe.hook("homeRects"));
  console.log(size, "rim", r && r.wheel.w.toFixed(1), "wheelTop", r && r.wheel.y.toFixed(1), "ticker", JSON.stringify(r && r.ticker), "door", r && r.door && JSON.stringify(r.door), "plate", r && JSON.stringify(r.plate), errs.join("|"));
  await page.screenshot({ path: path.join(out, `${prefix}-${size}.png`) });
  await page.close();
}
await b.close();
