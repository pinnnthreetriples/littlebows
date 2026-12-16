// node tools/polish/bg-shots.mjs <outDir> <prefix> <WxH>[,WxH...] [mode=home|game|scroll] [port]
// Home (demo) shots for the background review. game = tap the wheel centre; scroll = wheel-scroll down.
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [outDir = "trash/polish-09", prefix = "x", sizes = "390x844", mode = "home", port = "5188"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", outDir);
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
for (const size of sizes.split(",")) {
  const [W, H] = size.split("x").map(Number);
  const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&keys=3`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(3500);
  if (mode === "game") { await page.mouse.click(W / 2, H * 0.4); await page.waitForTimeout(1800); }
  if (mode === "scroll") { await page.mouse.move(W / 2, H / 2); await page.mouse.wheel(0, 700); await page.waitForTimeout(1500); }
  await page.evaluate(() => window.__probe.freeze(33000));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, `${prefix}-${mode === "home" ? "" : mode + "-"}${size}.png`) });
  if (errs.length) console.log(size, "errors", errs.join("|"));
  await page.close();
}
await b.close();
