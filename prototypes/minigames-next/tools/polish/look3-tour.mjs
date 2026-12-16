// look3: every screen the brand colour reaches, one shot each at 390×844. node tools/polish/look3-tour.mjs <port> <outDir>
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const [port, out] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: GL_ARGS });
const texts = (p) => p.evaluate(() => window.__probe.texts());
const tapText = async (p, re) => {
  for (let i = 0; i < 60; i++) {
    const t = (await texts(p)).find((x) => re.test(x.text));
    if (t) return p.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
    await p.waitForTimeout(500);
  }
  throw new Error(`no ${re}`);
};
const shots = [
  ["home", "keys=2", async () => {}],
  ["tries", "keys=0", (p) => p.mouse.click(367, 37)],
  ["stars", "keys=0", (p) => p.mouse.click(211, 37)],
  ["offer", "keys=0", (p) => tapText(p, /^СКИДКА/)],
  ["profile", "keys=0", (p) => p.mouse.click(36, 34)],
  ["topup", "keys=0", async (p) => { await p.mouse.click(36, 34); await p.waitForTimeout(3000); await tapText(p, /^ПОПОЛНИТЬ$/); }],
  ["game", "keys=0", (p) => p.mouse.click(195, 376)],
  ["almost", "keys=0&stars=18", async (p) => { await p.mouse.click(195, 376); await p.waitForTimeout(3500); await p.mouse.click(195, 393); }],
  ["win", "keys=0&show=1", async () => {}],
  ["deck", "keys=0&show=4", async (p) => { await tapText(p, /^ОТКРЫТЬ СУНДУК$/); await p.waitForTimeout(8000); }],
  ["room", "keys=2&found=1", async (p) => { await p.mouse.click(63, 502); await p.waitForTimeout(5000); }],
];
for (const [name, q, walk] of shots) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  try {
    await p.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&${q}`);
    await p.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
    await p.waitForTimeout(3500);
    await walk(p);
    await p.waitForTimeout(4000);
    await p.screenshot({ path: `${out}/${name}.png` });
    console.log("ok", name);
  } catch (e) { console.log("FAIL", name, String(e).slice(0, 200)); }
  await ctx.close();
}
await b.close();
