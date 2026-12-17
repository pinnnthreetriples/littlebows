// node tools/polish/home-room.mjs <outDir> <prefix> <WxH>[,..] [port] : the secret room (demo ?secret&keys=3, a tap on the home's door) shot + wheel numbers.
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [outDir, prefix, sizes = "390x844", port = "5186"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", outDir);
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
for (const size of sizes.split(",")) {
  const [W, H] = size.split("x").map(Number);
  const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&keys=3&secret`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(3500);
  const r = await page.evaluate(() => window.__probe.hook("homeRects"));
  await page.mouse.click(r.door.x + r.door.w / 2, r.door.y + r.door.h / 2);
  await page.waitForFunction(() => window.__probe.depth() === 2, null, { timeout: 15000 });
  await page.waitForTimeout(9000);
  const h = await page.evaluate(() => window.__probe.hook("roomHub"));
  console.log(size, "hub", JSON.stringify(h), errs.join("|"));
  await page.screenshot({ path: path.join(out, `${prefix}-${size}.png`) });
  await page.close();
}
await b.close();
