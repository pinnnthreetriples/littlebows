// node tools/polish/deck-shots.mjs <prefix> <query> <WxH> <steps> [port]
// Film of the deck (demo) into trash/polish-06-deck-keys/ (drafts; sheets go to docs via deck-sheet.mjs): steps = comma list of  s (sell by the button)  g (keep)
// f=<ms> (frames every ~ms for the next step)  w=<ms> (wait).  Example: s,s,g  ->  one snap after each plus a film of the sale.
import { chromium } from "@playwright/test";
import path from "node:path";
import { GL_ARGS } from "../gl.mjs";
const [prefix = "x", query = "cards=3", size = "390x844", steps = "s", port = "5188"] = process.argv.slice(2);
const [W, H] = size.split("x").map(Number);
const out = path.resolve(import.meta.dirname, "..", "..", "trash", "polish-06-deck-keys");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const page = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
await page.addInitScript(() => { globalThis.__gsapHook = (g) => { window.__g = g; }; });
console.log("goto");
await page.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&keys=0&show=4&${query}`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
const WORDS = { open: process.env.OPEN ?? "ОТКРЫТЬ", sell: process.env.SELL ?? "ПРОДАТЬ", keep: process.env.KEEP ?? "ОСТАВИТЬ" };
const texts = () => page.evaluate(() => window.__probe.texts());
const has = async (re) => (await texts()).find((t) => re.test(t.text.replace(/\s+/g, " ")));
await page.waitForFunction((o) => window.__probe.texts().some((t) => t.text === o), WORDS.open, { timeout: 30000 });
await page.waitForTimeout(1500);
const open = await has(new RegExp("^" + WORDS.open + "$"));
await page.mouse.click(open.x + open.w / 2, open.y + open.h / 2);
await page.waitForFunction(() => window.__probe.texts().some((t) => /^1\s*\/\s*\d+$/.test(t.text)), null, { timeout: 40000 });
await page.waitForTimeout(2200);
console.log("deck up");
let n = 0, snap = 0;
const shot = async (name) => page.screenshot({ path: path.join(out, `${prefix}-${name}.png`) });
for (const st of steps.split(",")) {
  if (st.startsWith("w=")) { await page.waitForTimeout(+st.slice(2)); continue; }
  if (st.startsWith("slow=")) { await page.evaluate((k) => { window.__g.globalTimeline.timeScale(k); }, +st.slice(5)); continue; }
  if (st === "snap") { await shot(`snap${++snap}`); continue; }
  if (st.startsWith("film")) {
    // film: <film=N> N shots as fast as they come after the next action
    n = +st.slice(5) || 6; continue;
  }
  const t = await has(new RegExp("^" + (st === "s" ? WORDS.sell : WORDS.keep) + "$"));
  if (!t) { console.log("no button", st); break; }
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
  if (n) {
    await page.waitForTimeout(+(process.env.START ?? 0));
    for (let i = 1; i <= n; i++) { await page.waitForTimeout(+(process.env.GAP ?? 90)); await shot(`frame-${i}`); }
    n = 0;
  } else await page.waitForTimeout(150);
}
console.log("errors", errs);
console.log((await texts()).map((t) => `${t.text}@${t.x},${t.y} ${t.w}x${t.h} sq${t.squeeze} px${t.px}${t.off ? " OFF" : ""}`).join(" | "));
await b.close();
