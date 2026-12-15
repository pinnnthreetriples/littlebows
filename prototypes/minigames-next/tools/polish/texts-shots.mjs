// node tools/polish/texts-shots.mjs <outDir> <prefix> <query> <WxH[,WxH]> <steps> [port]
// steps: comma list of  wait:<ms> | tap:<x>,<y> (use ; instead: tap:x;y) | text:<regex> (tap the first text matching).
// Takes a shot after the steps and prints every text on the screen that is off the screen or squeezed (< 0.9).
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [outDir = "trash/polish-13", prefix = "x", query = "", sizes = "390x844", steps = "wait:500", port = "5188"] = process.argv.slice(2);
const out = path.resolve(import.meta.dirname, "..", "..", outDir);
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
for (const size of sizes.split(",")) {
  const [W, H] = size.split("x").map(Number);
  const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&${query}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(3500);
  for (const s of steps.split(",")) {
    const [k, ...rest] = s.split(":");
    const v = rest.join(":");
    if (k === "wait") await page.waitForTimeout(+v);
    else if (k === "tap") { const [x, y] = v.split(";").map(Number); await page.mouse.click(x, y); await page.waitForTimeout(1800); }
    else if (k === "text") {
      const t = (await page.evaluate(() => window.__probe.texts())).find((x) => new RegExp(v).test(x.text) && !x.off);
      if (!t) console.log("no text", v); else { await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2); await page.waitForTimeout(1800); }
    }
  }
  await page.waitForTimeout(800);
  const texts = await page.evaluate(() => window.__probe.texts());
  const bad = texts.filter((t) => t.off || t.squeeze < 0.9).map((t) => `${t.text} off=${t.off} sq=${t.squeeze} px=${t.px}`);
  console.log(size, "texts", texts.length, bad.length ? "BAD: " + bad.join(" | ") : "ok", errs.join("|"));
  await page.screenshot({ path: path.join(out, `${prefix}-${size}.png`) });
  await page.close();
}
await b.close();
