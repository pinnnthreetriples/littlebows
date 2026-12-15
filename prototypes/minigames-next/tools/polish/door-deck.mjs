// node tools/polish/door-deck.mjs <prefix> <query> <WxH> <times> [port]
// Film of «В КОМНАТУ» from the deck's summary (demo): sells the cards, taps the button, then steps the game's clock to each
// moment of <times> (seconds after the tap) and shoots. query "secret" = the plain blue, without it the first-key scene.
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [prefix = "x", query = "secret", size = "390x844", times = "0.3,0.6,0.9,1.2,1.5,2", port = "5186"] = process.argv.slice(2);
const [W, H] = size.split("x").map(Number);
const out = path.resolve(process.env.OUT ?? path.join(import.meta.dirname, "..", "..", "trash", "polish-07-deck-to-room"));
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR ?? 2) })).newPage();
const errs = [];
page.on("crash", () => console.log("CRASH"));
page.on("pageerror", (e) => errs.push(String(e)));
await page.addInitScript(() => { globalThis.__gsapHook = (g) => { window.__g = g; }; });
await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=low&keys=0&show=4&cards=2&${query}`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
const texts = () => page.evaluate(() => window.__probe.texts());
const tap = async (re) => { const t = (await texts()).find((x) => re.test(x.text.replace(/\s+/g, " "))); await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2); };
await page.waitForFunction(() => window.__probe.texts().some((t) => t.text === "ОТКРЫТЬ"), null, { timeout: 30000 });
await page.waitForTimeout(1500);
await tap(/^ОТКРЫТЬ$/);
await page.waitForFunction(() => window.__probe.texts().some((t) => /^1\s*\/\s*\d+$/.test(t.text)), null, { timeout: 40000 });
await page.waitForTimeout(2500);
for (let i = 0; i < 2; i++) { await tap(/^ПРОДАТЬ$/); await page.waitForTimeout(900); }
await page.waitForFunction(() => window.__probe.texts().some((t) => t.text === "В КОМНАТУ"), null, { timeout: 40000 });
await page.waitForTimeout(1800);
await page.screenshot({ path: path.join(out, `${prefix}-summary.png`) });
console.log("tapping");
await tap(/^В КОМНАТУ$/);
console.log("tapped");
const t0 = await page.evaluate((k) => { window.__g.globalTimeline.timeScale(k); return window.__g.globalTimeline.time(); }, +(process.env.SLOW ?? 0.1));
for (const t of times.split(",").map(Number)) {
  for (;;) {
    const now = await page.evaluate(() => window.__g.globalTimeline.time());
    if (now - t0 >= t) break;
  }
  await page.screenshot({ path: path.join(out, `${prefix}-${t.toFixed(2)}.png`) });
}
await page.evaluate(() => window.__g.globalTimeline.timeScale(1));
for (let i = 0; i < +(process.env.WAIT ?? 6); i++) { await page.waitForTimeout(2000); console.log(i, await page.evaluate(() => window.__tele?.snapshot().scene), (await texts()).map((t) => t.text).slice(0, 6).join("|")); }
console.log("scene", await page.evaluate(() => window.__tele?.snapshot().scene), "errors", errs);
console.log((await texts()).map((t) => t.text).join(" | "));
await b.close();
