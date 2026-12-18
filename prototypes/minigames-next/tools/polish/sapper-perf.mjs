// Frame cost of «Сапёр» by case, from the telemetry (core/telemetry.ts): node tools/polish/sapper-perf.mjs [throttle] [label]
// PW_BASE (default http://127.0.0.1:5301/), PW_CHROME = system Chrome.
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";

const base = process.env.PW_BASE ?? "http://127.0.0.1:5301/", rate = Number(process.argv[2] ?? 1), label = process.argv[3] ?? "";
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME, args: [...GL_ARGS, "--enable-precise-memory-info"] });

async function run(query, plan) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.goto(`${base}index.html?demo&tele&q=high&${query}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(3000);
  const at = await page.evaluate(() => {
    const find = (c) => (c.label === "mines_sq" && c.children.length ? c : c.children.reduce((r, k) => r ?? find(k), undefined));
    const b = find(window.__probe.stage()).getBounds();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await page.mouse.click(at.x, Math.min(at.y, 836));
  await page.waitForFunction(() => !!window.__probe.hook("sapper"), null, { timeout: 30000 });
  await page.evaluate(() => { window.__loaf = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__loaf.push(e.duration); }).observe({ type: "long-animation-frame" }); });
  await page.waitForTimeout(2500);
  if (rate > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  const out = {};
  const measure = async (name, ms, act) => {
    await page.evaluate(() => { window.__tele.reset(); window.__loaf.length = 0; });
    await act?.();
    await page.waitForTimeout(ms);
    const s = await page.evaluate(() => window.__tele.snapshot()), lf = await page.evaluate(() => window.__loaf.slice());
    out[name] = { fps: s.rendersPerS, p50: s.p50, p95: s.p95, p99: s.p99, o50: s.over50, js50: s.jsP50, js95: s.jsP95, dc: s.drawCalls, long50: lf.filter((d) => d > 50).length, worst: Math.round(Math.max(0, ...lf)) };
  };
  const hat = async (i) => {
    const h = (await page.evaluate(() => window.__probe.hook("sapper"))).hats[i];
    await page.mouse.click(h.x, h.y);
  };
  await plan({ measure, hat, page });
  await ctx.close();
  return out;
}
const res = {};
Object.assign(res, await run("sapper=win", async ({ measure, hat, page }) => {
  await measure("idle", 3000);
  await measure("hats", 6000, async () => { await hat(4); await page.waitForTimeout(2500); await hat(0); await page.waitForTimeout(2500); });
  await measure("win", 9000, async () => { await hat(8); await page.waitForTimeout(1500); await hat(2); });
}));
Object.assign(res, await run("sapper=bomb", async ({ measure, hat }) => {
  await measure("bomb", 9000, async () => { await hat(4); });
}));
Object.assign(res, await run("sapper=win&bal=0&free=0&tr=0", async ({ measure, hat }) => {
  await measure("broke", 4000, async () => { await hat(4); });
}));
if (process.env.PERF_JSON) console.log("JSON" + JSON.stringify(res));
else {
  console.log(label, "throttle x" + rate);
  console.table(res);
}
await browser.close();
