// node tools/polish/door-shots.mjs <prefix> <query> <WxH> <times> [port]
// Film of the way in through the home's door (demo): the game's clock is stepped to each moment in <times> (seconds from
// the start of the trip, comma list), one screenshot each. OUT=<dir> sets the folder (default trash/polish-08-door-key).
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [prefix = "x", query = "secret&keys=3", size = "390x844", times = "0.3,0.6,0.9,1.2,1.5,1.8", port = "5186"] = process.argv.slice(2);
const [W, H] = size.split("x").map(Number);
const out = path.resolve(process.env.OUT ?? path.join(import.meta.dirname, "..", "..", "trash", "polish-08-door-key"));
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
await page.addInitScript(() => { globalThis.__gsapHook = (g) => { window.__g = g; }; });
await page.goto(`http://127.0.0.1:${port}/index.html?demo&${query}`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(4500);
const find = (l) => page.evaluate((l) => {
  const f = (c) => (c.label === l && c.visible ? c : (c.children ?? []).map(f).find(Boolean));
  const d = f(window.__probe.stage());
  if (!d) return null;
  const r = d.getBounds();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, l);
console.log("ready");
const d = await find("door");
console.log("door", d);
if (!d) throw new Error("no door");
await page.mouse.click(d.x, d.y);
await page.waitForFunction(() => { const f = (c) => (c.label === "portal" ? c : (c.children ?? []).map(f).find(Boolean)); return !!f(window.__probe.stage()); }, null, { timeout: 10000, polling: 16 });
console.log("clicked");
const t0 = await page.evaluate((k) => { window.__g.globalTimeline.timeScale(k); return window.__g.globalTimeline.time(); }, +(process.env.SLOW ?? 0.1));
const ts = times.split(",").map(Number);
for (const t of ts) {
  for (;;) {
    const now = await page.evaluate(() => window.__g.globalTimeline.time());
    if (now - t0 >= t) break;
  }
  await page.screenshot({ path: path.join(out, `${prefix}-${t.toFixed(2)}.png`) });
}
console.log("errors", errs);
await b.close();
