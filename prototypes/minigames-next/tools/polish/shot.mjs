// Pictures of «Сапёр» for the owner's report: node tools/polish/shot.mjs <outDir> <name> <query> <steps...> [--w=390 --h=844 --dpr=2]
// steps: enter | tap:<hat> | wait:<ms> | shot:<file> | key:<Key> | zoom:<file>:<x>:<y>:<w>:<h> | click:<x>:<y>
import { chromium } from "@playwright/test";
import fs from "node:fs";
import { GL_ARGS } from "../gl.mjs";

const [out, , query, ...rest] = process.argv.slice(2);
const flags = Object.fromEntries(rest.filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
const steps = rest.filter((a) => !a.startsWith("--"));
fs.mkdirSync(out, { recursive: true });
const base = process.env.PW_BASE ?? "http://127.0.0.1:5301/";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME, args: [...GL_ARGS] });
const ctx = await browser.newContext({ viewport: { width: Number(flags.w ?? 390), height: Number(flags.h ?? 844) }, deviceScaleFactor: Number(flags.dpr ?? 2) });
const page = await ctx.newPage();
let nerr = 0; page.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text().slice(0, 300))); page.on("pageerror", (e) => nerr++ < 2 && console.log("PAGEERROR", e.stack));
await page.goto(`${base}index.html?demo&q=high&${query}`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(2500);
for (const st of steps) {
  const [k, ...a] = st.split(":");
  if (k === "enter") {
    const at = await page.evaluate(() => { const find = (c) => (c.label === "mines_sq" && c.children.length ? c : c.children.reduce((r, x) => r ?? find(x), undefined)); const b = find(window.__probe.stage()).getBounds(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    await page.mouse.click(at.x, Math.min(at.y, page.viewportSize().height - 8));
    await page.waitForFunction(() => !!window.__probe.hook("sapper"), null, { timeout: 30000 });
    await page.waitForTimeout(2200);
  } else if (k === "tap") {
    const h = (await page.evaluate(() => window.__probe.hook("sapper"))).hats[Number(a[0])];
    await page.mouse.click(h.x, h.y);
  } else if (k === "wait") await page.waitForTimeout(Number(a[0]));
  else if (k === "shot") await page.screenshot({ path: `${out}/${a[0]}.png` });
  else if (k === "key") await page.keyboard.press(a[0]);
  else if (k === "click") await page.mouse.click(Number(a[0]), Number(a[1]));
  else if (k === "zoom") await page.screenshot({ path: `${out}/${a[0]}.png`, clip: { x: Number(a[1]), y: Number(a[2]), width: Number(a[3]), height: Number(a[4]) } });
  else if (k === "texts") console.log(JSON.stringify((await page.evaluate(() => window.__probe.texts())).map((t) => [t.text, Math.round(t.x), Math.round(t.y), Math.round(t.w), Math.round(t.h)])));
}
await browser.close();
