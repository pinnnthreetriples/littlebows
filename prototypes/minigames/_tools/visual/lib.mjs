// Shared helpers of the visual tools: the stand-in server (mock_pay.py), one Chrome, a frozen frame.
// Everything here is "one thing at a time": one mock, one browser, closed by PID when done.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
// the scratchpad with devtools/ (node_modules) and mock_pay.py; override with LB_DEVTOOLS / LB_MOCK
export const DEVTOOLS = process.env.LB_DEVTOOLS || "C:/Users/pnj/AppData/Local/Temp/claude/s/084350049197/scratchpad/devtools";
export const MOCK = process.env.LB_MOCK || "C:/Users/pnj/AppData/Local/Temp/claude/s/084350049197/scratchpad/mock_pay.py";
const req = createRequire(path.join(DEVTOOLS, "package.json"));
export const need = (name) => req(name);
export const needEsm = (name) => import(pathToFileURL(req.resolve(name)).href);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const mkdir = (d) => (mkdirSync(d, { recursive: true }), d);

let portCursor = 0;
/** Start mock_pay.py for `root` on the next free port of 8780-8789; resolves to { url, port, stop() }. */
export async function startMock(root, args = []) {
  const port = 8780 + (portCursor++ % 10);
  const a = [path.join(HERE, "mockrun.py"), MOCK, path.resolve(root), String(port), ...args];
  const p = spawn("python", a, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let log = "";
  p.stdout.on("data", (d) => (log += d));
  p.stderr.on("data", (d) => (log += d));
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    await sleep(150);
    try {
      const r = await fetch(url + "/index.html");
      if (r.ok || r.status === 404) break;
    } catch {
      /* not up yet */
    }
  }
  return {
    url,
    port,
    pid: p.pid,
    log: () => log,
    stop: () => new Promise((ok) => (p.exitCode !== null ? ok() : (p.once("exit", ok), p.kill()))),
  };
}

/** One Chrome (the installed Google Chrome, no download). */
export async function launch() {
  const { chromium } = need("playwright-core");
  return chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--hide-scrollbars", "--autoplay-policy=no-user-gesture-required", "--font-render-hinting=none", "--disable-lcd-text", "--mute-audio"],
  });
}

// particle canvases whose sparks come from a clock that differs from run to run: not part of a frame (capture.mjs --hide "" shows them)
export const HIDE_RANDOM = "#fx,.win>canvas{visibility:hidden !important}";

// run in every page before its own scripts: the same dice, no one-second clocks, nothing that depends on the real time
const INIT = `(() => {
  let s = 1234567;
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const si = window.setInterval;
  window.setInterval = (f, d, ...r) => (d >= 900 ? 0 : si(f, d, ...r)); // the countdowns (offer, burn, wait, funnel clocks) stay at their first value
  window.__frozen = false;
})();`;

/** A fresh context + page of w×h as a phone, with reduced motion, fixed locale and time zone. */
export async function openPage(browser, { w = 390, h = 844, reduced = true, init = true } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: "ru-RU",
    timezoneId: "Europe/Moscow",
    reducedMotion: reduced ? "reduce" : "no-preference",
    colorScheme: "dark",
    serviceWorkers: "block",
  });
  if (init) await ctx.addInitScript(INIT);
  // Telegram's own script is not reachable from the sandbox: answer empty so the page does not wait for it
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await ctx.route("https://telegram.org/**", (r) => r.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000); // a click on something that is not there fails in 12 s, not 30
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e.message || e).slice(0, 200)));
  page.on("requestfailed", (r) => /127\.0\.0\.1/.test(r.url()) && errs.push("request failed: " + r.url().slice(-60)));
  return { ctx, page, errs };
}

// ---- freezing a frame --------------------------------------------------------------------------------------------------------
// 1. quiet: every GSAP tween that is not a loop has finished (a loop = a tween that repeats forever, or sits in a timeline that does)
const QUIET = `(() => {
  const g = window.gsap;
  if (!g) return true;
  const looped = (t) => { for (let p = t; p && p !== g.globalTimeline; p = p.parent) if (p.repeat && p.repeat() === -1) return true; return false; };
  return !g.globalTimeline.getChildren(true, true, true).some((t) => !t.paused() && t.progress() < 1 && !looped(t));
})()`;
// 2. the wheel's own clock (S.t, S.chase) stands still at a fixed value while the canvases paint once more
const CLOCK = `(() => {
  const S = window.lbTest && window.lbTest.S;
  if (S && typeof S.t === "number" && "chase" in S && !S.__fz) {
    S.__fz = { t: S.t, chase: S.chase };
    for (const k of ["t", "chase"]) Object.defineProperty(S, k, { get: () => 50, set() {}, configurable: true });
  }
})()`;
// 3. everything that moves stops: CSS and Web animations at their first frame (loops) or their end (finite), GSAP, the ticker, media
const FREEZE = `(() => {
  if (!document.getElementById("__freeze")) {
    const st = document.createElement("style"); st.id = "__freeze";
    st.textContent = "*,*::before,*::after{animation-play-state:paused !important;caret-color:transparent !important}" + (window.__hideCss || "");
    document.documentElement.appendChild(st);
  }
  try {
    const g = window.gsap;
    if (g) {
      // a loop (repeat -1) is parked at its first frame, so the frame does not depend on the moment it was taken
      const tops = new Set();
      for (const t of g.globalTimeline.getChildren(true, true, true)) {
        let top = null;
        for (let p = t; p && p !== g.globalTimeline; p = p.parent) if (p.repeat && p.repeat() === -1) top = p;
        if (top) tops.add(top);
      }
      for (const t of tops) { try { t.pause(); t.progress(0); } catch (e) {} }
      g.globalTimeline.pause(); g.ticker.sleep();
    }
  } catch (e) {}
  for (const a of document.getAnimations()) {
    try {
      const t = a.effect && a.effect.getComputedTiming();
      if (t && t.iterations === Infinity) { a.__p = 1; a.pause(); a.currentTime = 0; } else a.finish();
    } catch (e) { try { a.pause(); } catch (e2) {} }
  }
  document.querySelectorAll("video,audio").forEach((m) => { try { m.pause(); } catch (e) {} });
})()`;
const eachFrame = async (page, fn, arg) => {
  const out = [];
  for (const f of page.frames()) {
    try {
      out.push(await f.evaluate(fn, arg));
    } catch {
      /* a frame that is gone or navigating */
    }
  }
  return out;
};
/** Wait until no tween of any frame is still running (several quiet looks in a row; at most `ms`). */
export async function quiet(page, ms = 9000) {
  const t0 = Date.now();
  let calm = 0;
  while (calm < 3 && Date.now() - t0 < ms) {
    const r = await eachFrame(page, QUIET);
    calm = r.every(Boolean) ? calm + 1 : 0;
    await sleep(150);
  }
  return calm >= 3;
}
export async function freeze(page, hideCss = "") {
  await eachFrame(page, (css) => (window.__hideCss = css), hideCss);
  await eachFrame(page, CLOCK);
  await sleep(500); // the canvases paint with the fixed clock, what eases towards it (lamps, glow) arrives
  await eachFrame(page, FREEZE);
}
/** Wake the page again after a frozen shot (gsap and the frames run on). */
export async function thaw(page) {
  await eachFrame(page, () => {
    document.getElementById("__freeze")?.remove();
    for (const a of document.getAnimations()) if (a.__p) { a.__p = 0; try { a.play(); } catch (e) {} }
    const S = window.lbTest && window.lbTest.S;
    if (S && S.__fz) {
      const z = S.__fz;
      delete S.t; delete S.chase; delete S.__fz;
      S.t = z.t; S.chase = z.chase;
    }
    try { window.gsap && (window.gsap.globalTimeline.resume(), window.gsap.ticker.wake()); } catch (e) {}
  });
}

/** Every font and picture of every frame has come. A picture that came back broken (a dropped connection) is asked for once more. */
export async function loaded(page, ms = 15000) {
  const t0 = Date.now();
  let healed = 0;
  for (;;) {
    let ok = true;
    for (const f of page.frames()) {
      try {
        const r = await f.evaluate((heal) => {
          const imgs = [...document.images].filter((i) => i.src && i.loading !== "lazy");
          const broken = imgs.filter((i) => i.complete && i.naturalWidth === 0);
          if (heal) for (const i of broken) { const s = i.src; i.removeAttribute("src"); i.src = s; }
          return (
            document.fonts.status === "loaded" &&
            !broken.length &&
            imgs.every((i) => i.complete) &&
            [...document.querySelectorAll("iframe")].every((i) => { try { return i.contentDocument.documentElement.classList.contains("ready"); } catch (e) { return true; } })
          );
        }, healed < 3 && Date.now() - t0 > 1500);
        ok = ok && r;
      } catch {
        /* a frame that is gone */
      }
    }
    if (ok || Date.now() - t0 > ms) return ok;
    healed++;
    await sleep(120);
  }
}

/** Poll `fn` (run in the page) until truthy, in the given frame or the page. */
export async function until(target, fn, { ms = 15000, every = 120, arg } = {}) {
  const t0 = Date.now();
  for (;;) {
    let v = false;
    try {
      v = await target.evaluate(fn, arg);
    } catch {
      /* navigating */
    }
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error("timeout: " + String(fn).slice(0, 90));
    await sleep(every);
  }
}

/** Freeze, wait for the pictures, and save the frame as png: taken again until two shots in a row are the same (at most 8). */
export async function frame(page, dir, name, { hide = "", settle = 350, keep = false } = {}) {
  await sleep(settle);
  await loaded(page);
  await quiet(page);
  await freeze(page, hide);
  await sleep(120);
  const file = path.join(dir, name + ".png");
  let prev = null;
  let buf;
  for (let i = 0; i < 8; i++) {
    buf = await page.screenshot({ animations: "disabled", caret: "hide" });
    if (prev && prev.equals(buf)) break;
    prev = buf;
    await sleep(200);
  }
  writeFileSync(file, buf);
  if (!keep) await thaw(page);
  return file;
}
export const exists = (p) => existsSync(p);
