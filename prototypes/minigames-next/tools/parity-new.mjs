// Films the NEW version (vite preview of dist on 5181, demo mode) at 390x844, the moments of the old game's films
// (docs/parity/old/, kept from before the old game was removed). Usage: node tools/parity-new.mjs <step> ...   Pictures: docs/parity/new/<name>.png
import { chromium } from "@playwright/test";
import { GL_ARGS, printRenderer } from "./gl.mjs";
const BASE = process.env.NEW_BASE ?? "http://127.0.0.1:5181/";
const OUT = "docs/parity/new/";
const b = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined, args: GL_ARGS });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, locale: "ru-RU" });
const page = await ctx.newPage();
await printRenderer(page);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const shot = (n) => page.screenshot({ path: OUT + n + ".png" });
const go = async (q, wait = 6000) => { await page.goto(BASE + "index.html?demo&q=high&" + q); await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 }); await page.waitForTimeout(wait); };
const texts = () => page.evaluate(() => window.__probe.texts().map((t) => `${t.text} @${Math.round(t.x + t.w / 2)},${Math.round(t.y + t.h / 2)}`));
const at = async (text) => { const t = (await page.evaluate(() => window.__probe.texts())).find((x) => x.text.includes(text)); if (!t) { console.log("no text " + text); return [195, 422]; } return [t.x + t.w / 2, t.y + t.h / 2]; };
const waitText = (text, ms = 30000) => page.waitForFunction((t) => window.__probe.texts().some((x) => x.text.includes(t)), text, { timeout: ms });
const tapText = async (text, wait = 1500) => { const [x, y] = await at(text); await page.mouse.click(x, y); await page.waitForTimeout(wait); };
const tap = async (x, y, wait = 1500) => { await page.mouse.click(x, y); await page.waitForTimeout(wait); };
// films by event, the same in both scripts: frames every ~120 ms from now until `until()` has been true for `after` ms;
// then the frames nearest to the event time + each offset (ms) are saved as <name>-<i>.png
const fs = await import("node:fs");
async function byEvent(until, name, offsets, after = 1200, max = 40000) {
  const t0 = Date.now(), frames = [];
  let ev = 0;
  while (Date.now() - t0 < max) {
    const buf = await page.screenshot();
    const now = Date.now();
    frames.push({ t: now, buf });
    if (frames.length > 400) frames.shift();
    if (!ev && (await until())) ev = now;
    if (ev && now - ev > after) break;
  }
  if (!ev) { console.log("no event for " + name); ev = frames[frames.length - 1].t; }
  offsets.forEach((o, i) => {
    const f = frames.reduce((a, b) => (Math.abs(b.t - ev - o) < Math.abs(a.t - ev - o) ? b : a));
    fs.writeFileSync(OUT + (offsets.length > 1 ? `${name}-${i}` : name) + ".png", f.buf);
  });
}
const steps = {
  async home() {
    await go("keys=0"); await shot("home");
    await page.mouse.move(195, 600); await page.mouse.wheel(0, 2000); await page.waitForTimeout(1200); await shot("home-more");
  },
  async sheets() {
    await go("keys=0"); await tap(367, 37, 1800); await shot("shop-tries");
    await go("keys=0"); await tapText("71:59", 10); await tap(211, 37, 1800); await shot("stars-tap");
    await go("keys=0"); await tapText("СКИДКА", 1800); await shot("offer");
  },
  async game() { await go("keys=0"); await tap(195, 376, 3500); await shot("game"); },
  async gamespin() {
    await go("keys=0&to=2"); await tap(195, 376, 3000); await tap(195, 393, 2500); await shot("spin");
    for (let i = 0; i < 20; i++) { await page.mouse.click(195, 700); await page.waitForTimeout(70); }
    // the moment «ТУРБО!» lands (old: its .tword is in the page) + 150 ms; the hand-off into the win window
    await byEvent(() => page.evaluate(() => window.__probe.texts().some((t) => t.text.includes("ТУРБО"))), "turbo", [150], 300);
    const winOpen = () => page.evaluate(() => { const f = (c) => c.label === "win" && c.visible ? true : (c.children ?? []).some(f); return f(window.__probe.stage()); });
    await byEvent(winOpen, "spin-win", [-800, 0, 400, 1200], 1400);
  },
  async wins() { for (let i = 0; i < 4; i++) { await go(`keys=0&show=${i}`, 9000); await shot(`win-${i}`); } },
  async profile() {
    await go("keys=0"); await tap(36, 34, 2500); await shot("profile-page");
    await page.mouse.wheel(0, 3000); await page.waitForTimeout(1000); await shot("profile-bottom");
    await page.mouse.wheel(0, -3000); await page.waitForTimeout(500);
    await tapText("ПОПОЛНИТЬ", 2000); await shot("topup");
  },
  async small() {
    await go("keys=0&tr=0&free=0&bal=15"); await tap(211, 37, 2500); await shot("almost");
    await go("keys=0&secret"); await tap(63, 502, 2500); await shot("nokeys");
  },
  async chest() {
    // three cards and the room not found yet, as the old chest.html?v=lll (its «+ СЮРПРИЗ»)
    await go("keys=0&show=0&cards=3", 4000); await page.evaluate(() => localStorage.removeItem("lbRoom.found")); await shot("win-video-new");
    await waitText("ОТКРЫТЬ"); await page.waitForTimeout(800); await tapText("ОТКРЫТЬ", 0);
    // the same moments of the opening as the old film: its two shots fall ~2.5 s and ~5.4 s into the timeline (measured:
    // the old page starts it ~0.65 s after load, each shot adds ~0.3 s). Here the timeline starts when the chest's host
    // fills (the win window gone); plain waits, as a screenshot loop slows the burst.
    await page.waitForFunction(() => { let n = 0; const w = (c) => { if (c.label === "chestHost") n = c.children.length; (c.children ?? []).forEach(w); }; w(window.__probe.stage()); return n > 0; }, null, { timeout: 8000, polling: 30 });
    const t0 = Date.now(), until = (ms) => page.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
    // (a screenshot stalls the page past gsap's lag smoothing, so the timeline falls behind the clock: the second shot
    // waits for its moment by the deck's counter instead)
    await until(2300); await shot("chest-1");
    await page.waitForFunction(() => window.__probe.texts().some((t) => /^1\s+ИЗ\s+\d+$/.test(t.text)), null, { timeout: 15000, polling: 30 });
    await page.waitForTimeout(250); await shot("chest-2");
    // the deck takes the finger a moment after its counter shows (as the checks do)
    await page.waitForTimeout(1000); await shot("deck");
    await page.mouse.move(195, 400); await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(195 - i * 9, 404); await page.waitForTimeout(40); }
    await page.waitForTimeout(300); await shot("deck-drag-left");
    for (let i = 8; i >= -8; i--) { await page.mouse.move(195 - i * 9, 404); await page.waitForTimeout(30); }
    await page.waitForTimeout(300); await shot("deck-drag-right");
    await page.mouse.move(195, 400); await page.mouse.up(); await page.waitForTimeout(800);
    // the sold card has landed on its pile (small), as in the old frame 1.5 s after its click
    await tapText("ПРОДАТЬ", 0);
    await page.waitForFunction(() => { let n = 0; const w = (c) => { if (c.label === "videoCard" && c.getBounds().width < 120) n++; (c.children ?? []).forEach(w); }; w(window.__probe.stage()); return n > 0; }, null, { timeout: 8000 });
    await page.waitForTimeout(200); await shot("deck-after-sell");
    await tapText("ОСТАВИТЬ", 1500); await tapText("ПРОДАТЬ", 2500); await shot("deck-summary");
    await page.waitForTimeout(3000); await shot("deck-summary-2"); console.log((await texts()).join("\n"));
    await page.waitForTimeout(6000); await shot("deck-summary-3"); console.log("+6s", (await texts()).join(" | "));
  },
  async editor() {
    await go("keys=0&owner=1"); await tap(36, 34, 2500); await tap(353, 41, 3500); await shot("editor");
    await page.mouse.move(195, 500); await page.mouse.wheel(0, 3000); await page.waitForTimeout(1200); await shot("editor-bottom");
  },
  async door() {
    await go("keys=2&secret"); await shot("home-door"); await tap(63, 502, 7000); await shot("room");
    // the dome in the hub spins (the wheel's centre: stage 195, 72 + 330)
    await tap(195, 402, 2500); await shot("room-spin"); await page.waitForTimeout(12000); await shot("room-win");
  },
  // the first key: the room not found yet, every card of the deck sold, «В КОМНАТУ» → the scene, filmed in beats
  async firstkey() {
    await go("keys=0&show=0", 4000); await waitText("ОТКРЫТЬ"); await page.waitForTimeout(800); await tapText("ОТКРЫТЬ", 10000);
    for (let i = 0; i < 12; i++) {
      const t = await texts();
      if (t.some((x) => x.includes("ТВОЙ ВЫБОР"))) break;
      await tapText("ПРОДАТЬ", 1200);
    }
    for (let i = 0; i < 30 && !(await texts()).some((x) => x.includes("В КОМНАТУ")); i++) await page.waitForTimeout(1000);
    await page.waitForTimeout(1000); await shot("firstkey-0");
    await tapText("В КОМНАТУ", 10);
    // FK_EVERY=ms: a dense strip firstkey-t<ms> for 12 s instead of the six pair frames
    if (process.env.FK_EVERY) { const e = Number(process.env.FK_EVERY); for (let ms = e; ms <= Number(process.env.FK_MAX ?? 12000); ms += e) { await page.waitForTimeout(e); await shot("firstkey-t" + ms); } }
    else for (const [n, t] of [[1, 700], [2, 900], [3, 1600], [4, 1900], [5, 1000], [6, 900]]) { await page.waitForTimeout(t); await shot("firstkey-" + n); }
    for (let i = 0; i < 30 && !(await texts()).some((x) => x.includes("КРУТИТЬ")); i++) await page.waitForTimeout(1000);
    await page.waitForTimeout(2500); await shot("firstkey-room");
    console.log("depth", await page.evaluate(() => window.__probe.depth()), (await texts()).slice(0, 8).join(" | "));
  },
  // any screen: Q = query after "index.html?demo&q=high&", TAPS = "x,y;x,y;…" (390×844 points, 1.8 s apart; "w" = wait
  // 2 s more, "s" = scroll down), N = picture name. Prints the texts on screen.
  async taps() {
    await go(process.env.Q ?? "", 4000);
    for (const t of (process.env.TAPS ?? "").split(";").filter(Boolean)) {
      if (t === "w") await page.waitForTimeout(2000);
      else if (t === "s") { await page.mouse.move(195, 500); await page.mouse.wheel(0, 1500); await page.waitForTimeout(1200); }
      else { const [x, y] = t.split(",").map(Number); await tap(x, y, 1800); }
    }
    await shot(process.env.N ?? "taps"); console.log((await texts()).join("\n"));
  },
  async explore() { await go(process.env.Q ?? "", 4000); await shot("explore"); console.log((await texts()).join("\n")); },
};
for (const s of process.argv.slice(2)) { console.log("== " + s); await steps[s](); }
console.log("errors", errors.slice(0, 5));
await b.close();
