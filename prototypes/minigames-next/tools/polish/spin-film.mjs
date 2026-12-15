// node tools/polish/spin-film.mjs <scene> <outDir> <prefix> [port] [WxH]
// Films the wheel with the game's clock slowed down (gsap's global timeline), frames chosen by game time.
//   scene: home-spin (camera comes in on the home's game) | room-spin | home-turbo | room-turbo | home-enter
//          | home-swipe (the hint at rest) | home-finger | room-finger (a drag round the rim)
// Writes <outDir>/<prefix>-<scene>-<n>.jpg for each wanted game time, and prints the times and probe numbers.
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import { GL_ARGS } from "../gl.mjs";
const [scene, outDir, prefix, port = "5186", size = "390x844"] = process.argv.slice(2);
const [W, H] = size.split("x").map(Number);
const out = path.resolve(import.meta.dirname, "..", "..", outDir);
fs.mkdirSync(out, { recursive: true });
const room = scene.startsWith("room");
const b = await chromium.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", String(e)));
await page.addInitScript(() => { globalThis.__gsapHook = (g) => { window.__g = g; }; });
const q = `?demo&q=high&keys=3&secret${scene.includes("turbo") ? "&to=2" : "&to=3"}${process.env.EXTRA ?? ""}`;
await page.goto(`http://127.0.0.1:${port}/index.html${q}`);
await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
await page.waitForTimeout(3500);
const slow = (k) => page.evaluate((k) => { window.__g.globalTimeline.timeScale(k); }, k);
const gt = () => page.evaluate(() => window.__g.globalTimeline.time());
const shot = async (name) => page.screenshot({ path: path.join(out, name), type: "jpeg", quality: 85 });
if (room) await page.evaluate(() => window.__probe.go("room"));
else if (scene !== "home-enter") { await page.mouse.click(W / 2, 376); }
if (scene !== "home-enter") await page.waitForTimeout(room ? 3500 : 2500);
const hub = { x: W / 2, y: room ? await page.evaluate(() => window.__probe.hook("roomHub")?.y ?? 0) : 72 + 330 + (H - 844) / 2 };
const frames = [];
async function film(times, label, rate) {
  const t0 = await gt();
  let i = 0;
  const want = [...times];
  while (want.length) {
    const t = (await gt()) - t0;
    if (t >= want[0]) {
      const name = `${prefix}-${label}-${String(++i).padStart(2, "0")}.jpg`;
      await shot(name);
      frames.push(name);
      console.log(label, "t=", t.toFixed(2), "want", want[0], name, JSON.stringify(await page.evaluate(() => window.__probe.hook("spinShow") ?? null)), "pieces", await page.evaluate(() => { let v = 0; const w = (c) => { if (c.label === "buttonBurst") v = c.children.filter((k) => k.visible).length; (c.children ?? []).forEach(w); }; w(window.__probe.stage()); return v; }));
      want.shift();
    } else await page.waitForTimeout(20);
  }
}
if (scene === "home-enter") {
  await slow(0.2);
  await page.mouse.click(W / 2, 376);
  await film([0.05, 0.15, 0.25, 0.4, 0.55, 0.7, 0.9, 1.2], "enter");
} else if (scene.endsWith("spin")) {
  await slow(0.2);
  await page.mouse.click(hub.x, hub.y);
  await film([0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.1, 1.4, 1.8, 2.2], "spin");
} else if (scene.endsWith("turbo")) {
  await page.mouse.click(hub.x, hub.y);
  await page.waitForTimeout(3200);
  for (let i = 0; i < 18; i++) { await page.mouse.click(60 + (i % 5) * 60, 300 + (i % 3) * 40); await page.waitForTimeout(35); }
  // particles run on the real clock: film at full speed, one shot right after another
  await slow(+(process.env.SLOW ?? 1));
  await film([0.0, 0.1, 0.18, 0.26, 0.36, 0.5, 0.7, 1.0], "burst");
  console.log("pieces", JSON.stringify(await page.evaluate(() => { let n = 0, v = 0; const w = (c) => { if (c.label === "buttonBurst") { n = c.children.length; v = c.children.filter((k) => k.visible).length; } (c.children ?? []).forEach(w); }; w(window.__probe.stage()); return { n, v }; })));
} else if (scene.endsWith("swipe")) {
  if (process.env.BASE) await page.waitForTimeout(3500); // the old build has no probe for the hint
  else await page.waitForFunction(() => window.__probe.hook("spinShow")?.hands, null, { timeout: 30000 });
  await page.waitForTimeout(700);
  // the hint's own timeline is stepped by hand: the frames are exact
  for (const [i, t] of [0.5, 0.7, 0.9, 1.05, 1.2, 1.4].entries()) {
    await page.evaluate((t) => { const w = (c) => (c.label === "swipeHint" ? c : (c.children ?? []).map(w).find(Boolean)); w(window.__probe.stage()).tl.pause().time(t); }, t);
    await page.waitForTimeout(120);
    const name = `${prefix}-swipe-${String(i + 1).padStart(2, "0")}.jpg`;
    await shot(name);
    frames.push(name);
  }
} else if (scene.endsWith("finger")) {
  const c = room ? hub : { x: W / 2, y: hub.y };
  const R = 160;
  const pt = (a) => [c.x + R * Math.cos(a), c.y + R * Math.sin(a)];
  await slow(1);
  let a = -Math.PI / 2;
  await page.mouse.move(...pt(a));
  await page.mouse.down();
  const shots = [0.3, 0.7, 1.1, 1.5];
  for (let i = 0; i < 40; i++) {
    a += 0.05;
    await page.mouse.move(...pt(a));
    await page.waitForTimeout(16);
    if (i === 6 || i === 18 || i === 30) { const name = `${prefix}-finger-${i}.jpg`; await shot(name); frames.push(name); }
  }
  void shots;
  await page.mouse.up();
  await page.waitForTimeout(60);
  const name = `${prefix}-finger-up.jpg`;
  await shot(name);
  frames.push(name);
}
await b.close();
console.log(JSON.stringify(frames));
