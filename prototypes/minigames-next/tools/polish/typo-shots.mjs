// node tools/polish/typo-shots.mjs <scenario> <WxH> <prefix> [port] [lang]  — shots of the sheets the typographer's pass touched
// (drafts into trash/polish-13/; the ones kept for the report are moved to docs/review/polish/13-typography/ by hand).
// Scenarios: deck | offer | almost | lure | topup | shop
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [scn = "offer", size = "390x844", prefix = "x", port = "5191", lang = "ru"] = process.argv.slice(2);
const [W, H] = size.split("x").map(Number);
const out = path.resolve(import.meta.dirname, "..", "..", "trash", "polish-13");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
const Q = { deck: "keys=0&show=4&cards=3", offer: "keys=0", almost: "keys=0&tr=0&free=0&bal=18", lure: "keys=0&secret", nokey: "keys=0", topup: "keys=0", shop: "keys=0" }[scn];
await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&lang=${lang}&${Q}`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3500);
const texts = () => page.evaluate(() => window.__probe.texts());
const tapText = async (re, wait = 2500) => {
  const t = (await texts()).find((x) => re.test(x.text));
  if (!t) throw new Error(`no text ${re}: ${(await texts()).map((x) => x.text).join(" | ")}`);
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
  await page.waitForTimeout(wait);
};
const tap = async (x, y, wait = 2500) => { await page.mouse.click(x * W / 390, y * H / 844); await page.waitForTimeout(wait); };
if (scn === "offer") await tapText(/^(СКИДКА|RABATT|DISCOUNT|.* OFF)/);
if (scn === "almost") { await tap(195, 376, 3500); await tap(195, 393, 3000); }
if (scn === "lure" || scn === "nokey") await tap(63, 502, 3500);
if (scn === "topup") { await tap(36, 34, 3000); await tapText(/^(ПОПОЛНИТЬ|TOP UP|AUFLADEN)$/, 3000); }
if (scn === "shop") await tap(367, 37, 3000);
if (scn === "deck") {
  await page.waitForFunction(() => window.__probe.texts().some((t) => /^(ОТКРЫТЬ|OPEN)/.test(t.text)), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await tapText(/^(ОТКРЫТЬ|OPEN)/, 9000);
}
await page.screenshot({ path: path.join(out, `${prefix}-${scn}-${size}.png`) });
console.log("errors", errs);
console.log((await texts()).map((t) => `${t.text}@${Math.round(t.x)},${Math.round(t.y)} ${Math.round(t.w)}x${Math.round(t.h)} sq${t.squeeze.toFixed(2)} px${t.px.toFixed(1)}${t.off ? " OFF" : ""}`).join(" | "));
await b.close();
