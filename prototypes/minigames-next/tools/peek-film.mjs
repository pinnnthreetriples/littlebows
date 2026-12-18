// Films the blurred preview's demo variants (src/lab/peekDemo.ts) path by path, by events, for the owner's report:
//   node tools/peek-film.mjs <base url> <out folder> [path …]
// paths: trio-<variant>[-none], deck<N>-<variant>[-none] (N videos), e.g. trio-1 deck5-1 deck10-2-none.
// Each path leaves numbered frames <path>-NN.png at 390 × 844 and a contact sheet is made by tools outside (ffmpeg / PIL).
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { GL_ARGS } from "./gl.mjs";

const [base, out, ...paths] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: GL_ARGS, executablePath: process.env.PW_CHROME || undefined });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => s.replace(/\s+/g, " ").trim().toUpperCase();

async function texts(page) {
  return page.evaluate(() => window.__probe.texts());
}
async function find(page, re, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const t = (await texts(page)).find((x) => !x.off && re.test(norm(x.text)));
    if (t) return t;
    await wait(150);
  }
  throw new Error("no text " + re);
}
async function tap(page, re, ms) {
  const t = await find(page, re, ms);
  await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2);
}

for (const path of paths) {
  const [kind, v, none] = path.split("-");
  // PEEK_VP=360x640: another window; PEEK_CPU=4: a slow phone (the CPU 4× slower), the frame times are printed
  const [vw, vh] = (process.env.PEEK_VP ?? "390x844").split("x").map(Number);
  // PEEK_REC=1: a real-time video of the path (<out>/<path>.webm) instead of the frames
  const rec = !!process.env.PEEK_REC;
  const context = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, ...(rec ? { recordVideo: { dir: `${out}/rec-${path}`, size: { width: vw, height: vh } } } : {}) });
  const page = await context.newPage();
  if (process.env.PEEK_CPU) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.PEEK_CPU) });
  }
  await page.addInitScript(() => {
    const d = (window.__frames = []);
    let last = 0;
    const f = (t) => {
      if (last) d.push(t - last);
      last = t;
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  let n = 0;
  const shot = async (label = "") => process.env.PEEK_CPU || process.env.PEEK_REC || process.env.PEEK_CAST ? wait(150) : page.screenshot({ path: `${out}/${path}-${String(n++).padStart(2, "0")}${label ? "-" + label : ""}.png` });
  const burst = async (count, every) => {
    for (let i = 0; i < count; i++) {
      await shot();
      await wait(every);
    }
  };
  const q = kind === "trio" ? "trio=1&bal=500&keys=0" : `keys=0&show=${kind === "deck10" ? 7 : 4}&cards=${kind.slice(4)}`;
  await page.goto(`${base}index.html?demo&lang=ru&q=high&bar=0&${q}&peek=${v}${none ? "&nopiece" : ""}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  // PEEK_CAST=1: the screen's frames from here on (no loading screen), <out>/cast-<path>/<ms>.jpg, for an animation
  let cast = null;
  if (process.env.PEEK_CAST) {
    const dir = `${out}/cast-${path}`;
    mkdirSync(dir, { recursive: true });
    cast = await page.context().newCDPSession(page);
    cast.on("Page.screencastFrame", (f) => {
      writeFileSync(`${dir}/${String(Math.round(f.metadata.timestamp * 1000)).padStart(16, "0")}.jpg`, Buffer.from(f.data, "base64"));
      void cast.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => undefined);
    });
    await cast.send("Page.startScreencast", { format: "jpeg", quality: 80, everyNthFrame: 1 });
  }
  if (kind === "trio") {
    await page.waitForFunction(() => !!window.__probe.hook("trio"), null, { timeout: 30000 });
    await wait(2600);
    await shot("choose");
    const pos = await page.evaluate(() => window.__probe.hook("trio").chests);
    if (v === "3") {
      // press and hold the left chest
      await page.mouse.move(pos[0].x, pos[0].y);
      await page.mouse.down();
      await wait(500);
      await burst(4, 400);
      await page.mouse.up();
      await wait(600);
      await shot("released");
    }
    await page.mouse.click(pos[1].x, pos[1].y);
    await burst(14, 400);
    if (v === "1") {
      await wait(800);
      await shot("offer");
      // no piece: no offer (the screen is as before)
      if (await tap(page, /ЗАБРАТЬ/, 3000).then(() => true, () => false)) await burst(8, 450);
    }
  } else {
    await tap(page, /^ОТКРЫТЬ СУНДУК$/);
    await burst(v === "2" ? 16 : 10, 300);
    await page.waitForFunction(() => window.__probe.hook("deck")?.buttons && !window.__probe.hook("deck").busy, null, { timeout: 30000 });
    await burst(10, 300);
    const N = Number(kind.slice(4));
    for (let i = 0; i < N; i++) {
      await page.waitForFunction(() => !window.__probe.hook("deck")?.busy, null, { timeout: 15000 }).catch(() => undefined);
      if (i === 1 && v === "1") await burst(5, 500);
      await tap(page, i % 2 ? /^ОСТАВИТЬ$/ : /^ПРОДАТЬ$/).catch(() => undefined);
      await wait(400);
    }
    await wait(1500);
    await burst(8, 400);
  }
  if (errors.length) console.log(path, "ERRORS", errors.join("\n"));
  if (process.env.PEEK_CPU) {
    const f = await page.evaluate(() => window.__frames.slice(-600));
    const s = [...f].sort((a, b) => a - b), p95 = s[Math.floor(s.length * 0.95)], avg = f.reduce((a, b) => a + b, 0) / f.length;
    console.log(path, `fps ${(1000 / avg).toFixed(0)}, p95 ${p95.toFixed(0)} ms, frames over 50 ms: ${f.filter((x) => x > 50).length} of ${f.length}`);
  }
  console.log(path, n, "frames");
  if (cast) await cast.send("Page.stopScreencast").catch(() => undefined);
  await page.close();
  await context.close();
  if (rec) await page.video()?.saveAs(`${out}/${path}.webm`);
}
await browser.close();
