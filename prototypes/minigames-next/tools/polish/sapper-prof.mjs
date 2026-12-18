// A JS profile of one case of «Сапёр»: node tools/polish/sapper-prof.mjs <broke|hats|win|bomb|idle> [throttle]
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";
const base = process.env.PW_BASE ?? "http://127.0.0.1:5301/", what = process.argv[2] ?? "broke", rate = Number(process.argv[3] ?? 4);
const q = { broke: "sapper=win&bal=0&free=0&tr=0", broke2: "sapper=win&bal=0&free=0&tr=0", hats: "sapper=win", win: "sapper=win", bomb: "sapper=bomb", idle: "sapper=win" }[what];
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME, args: [...GL_ARGS] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await page.goto(`${base}index.html?demo&tele&q=high&${q}`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3000);
const at = await page.evaluate(() => {
  const find = (c) => (c.label === "mines_sq" && c.children.length ? c : c.children.reduce((r, k) => r ?? find(k), undefined));
  const b = find(window.__probe.stage()).getBounds();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
});
await page.mouse.click(at.x, Math.min(at.y, 836));
await page.waitForFunction(() => !!window.__probe.hook("sapper"), null, { timeout: 30000 });
await page.waitForTimeout(2500);
if (what === "broke2") { const h0 = (await page.evaluate(() => window.__probe.hook("sapper"))).hats[4]; await page.mouse.click(h0.x, h0.y); await page.waitForTimeout(3500); await page.keyboard.press("Escape"); await page.waitForTimeout(2000); }
await cdp.send("Emulation.setCPUThrottlingRate", { rate });
await page.evaluate(() => { window.__gaps = []; let l = performance.now(); const f = (t) => { window.__gaps.push(t - l); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
await page.evaluate(() => { window.__loaf = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__loaf.push({ at: Math.round(e.startTime), d: Math.round(e.duration), render: Math.round(e.renderStart ? e.renderStart - e.startTime : 0), block: Math.round(e.blockingDuration), sc: e.scripts.map((x) => `${x.invokerType}:${x.sourceFunctionName}:${Math.round(x.duration)}`).join(" | ") }); }).observe({ type: "long-animation-frame", buffered: false }); window.__t0 = performance.now(); });
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
await cdp.send("Profiler.start");
await page.waitForTimeout(2500); const hat = async (i) => { const h = (await page.evaluate(() => window.__probe.hook("sapper"))).hats[i]; await page.mouse.click(h.x, h.y); };
if (what === "broke" || what === "broke2") await hat(4);
if (what === "hats") { await hat(4); await page.waitForTimeout(2500); await hat(0); }
if (what === "win") { await hat(4); await page.waitForTimeout(2500); await hat(0); await page.waitForTimeout(2500); await hat(8); await page.waitForTimeout(2500); await hat(2); }
if (what === "bomb") await hat(4);
await page.waitForTimeout(what === "win" ? 8000 : 5000);
const { profile } = await cdp.send("Profiler.stop"); const tStop = await page.evaluate(() => performance.now() - window.__t0);
console.log("LOAF", JSON.stringify(await page.evaluate(() => window.__loaf.map((e) => ({ ...e, at: e.at - Math.round(window.__t0) }))), null, 0));
const gaps = await page.evaluate(() => window.__gaps);
const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
const dt = profile.timeDeltas; let total = 0;
profile.samples.forEach((id, i) => { const n = byId.get(id), k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").slice(-1)[0].split("?")[0]}:${n.callFrame.lineNumber}`; self.set(k, (self.get(k) ?? 0) + dt[i] / 1000); total += dt[i] / 1000; });
console.log(what, "x" + rate, "total sampled ms", Math.round(total), "frames", gaps.length, "worst gaps", gaps.slice().sort((a, b) => b - a).slice(0, 6).map(Math.round).join(","));
// inclusive time by function (a function counts once per sample)
const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const incl = new Map();
profile.samples.forEach((id, i) => { const seen = new Set(); for (let x = id; x; x = parent.get(x)) { const n = byId.get(x), k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").slice(-1)[0].split("?")[0]}:${n.callFrame.lineNumber}`; if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + dt[i] / 1000); } } });
const loaf = await page.evaluate(() => window.__loaf.map((e) => ({ ...e, at: e.at - Math.round(window.__t0) })));
let cum = 0; const span = (profile.endTime - profile.startTime) / 1000; const cums = dt.map((d) => (cum += d) / 1000 + tStop - span);
for (const e of loaf.filter((x) => x.d > 100 && x.at > 0)) {
  const m = new Map();
  profile.samples.forEach((id, i) => { if (cums[i] < e.at || cums[i] > e.at + e.d) return; const seen = new Set(); for (let x = id; x; x = parent.get(x)) { const n = byId.get(x), k = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").slice(-1)[0].split("?")[0]}:${n.callFrame.lineNumber}`; if (!seen.has(k)) { seen.add(k); m.set(k, (m.get(k) ?? 0) + dt[i] / 1000); } } });
  console.log("LONG FRAME at", e.at, "dur", e.d);
  console.table([...m].filter(([k]) => !/^\((root|idle|program)|_tick gsap|tick loop|render gsap/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => ({ fn: k, ms: Math.round(v) })));
}
console.log("INCLUSIVE");
console.table([...incl].filter(([k]) => !/^\((root|idle|program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => ({ fn: k, ms: Math.round(v) })));
console.table([...self].sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => ({ fn: k, ms: Math.round(v) })));
await browser.close();
