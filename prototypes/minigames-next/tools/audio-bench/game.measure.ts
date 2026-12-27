// One visit to the real game: the start, the first touch, the wheel and a spin, the reels and a spin (game.config.ts).
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { reelsSpin } from "../../tests/bot/reels";
import { reels, server } from "../../tests/bot/reelsPage";
import { allFrames, HASH, home, homeAtRest, installTelegram, json, mockServer, QUERY, settle, stateBody, tapLabel, watch } from "../../tests/bot/tg";

const BUILDS = { before: 5191, after: 5192 }, TIMES = Number(process.env.TIMES) || 5, CPU = Number(process.env.CPU) || 1, NET = process.env.NET;
if (!Number.isInteger(TIMES) || TIMES < 1 || CPU < 1 || (NET && NET !== "slow")) throw new Error("Use TIMES=1 or more, CPU=1 or more, NET=slow or unset");
const ENTER = Number(process.env.ENTER_MS ?? 0);
if (!Number.isInteger(ENTER) || ENTER < 0) throw new Error("ENTER_MS must be a nonnegative integer");
const OUT = new URL("../../audio-performance/benchmarks/", import.meta.url), NAME = `game${CPU > 1 ? `-cpu${CPU}` : ""}${NET ? `-${NET}` : ""}${ENTER ? `-enter${ENTER}` : ""}.json`;
const PARTS = /\/(effects|core|show|spin|wheel|reels|prize|chest|room|sapper)-[\w-]{8}\.(ogg|m4a)$/;
type Row = Record<string, number>;
const got: Record<string, Record<string, Row[]>> = { before: { wheel: [], reels: [] }, after: { wheel: [], reels: [] } };

interface Watch { longTasks: number; decodeMs: number; decoded: number; firstDecoded: number; sounds: number; touched: number; running: number; firstStart: number; tap: number; gaps: number[]; live: WeakRef<AudioBuffer>[] }
declare global { interface Window { __watch: Watch } }
const hooks = (round: number): void => {
  // Both builds see the same random sequence in each round, including the playlist shuffle.
  let seed = 892743 + round;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  performance.setResourceTimingBufferSize(2000);
  const w: Watch = (window.__watch = { longTasks: 0, decodeMs: 0, decoded: 0, firstDecoded: 0, sounds: 0, touched: 0, running: 0, firstStart: 0, tap: 0, gaps: [], live: [] });
  new PerformanceObserver((entries) => { w.longTasks += entries.getEntries().length; }).observe({ type: "longtask" });
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) {
    const at = performance.now(), b = await decode.call(this, data);
    w.decodeMs += performance.now() - at;
    w.decoded++;
    w.firstDecoded ||= performance.now();
    w.live.push(new WeakRef(b));
    return b;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    const result = start.apply(this, a);
    w.sounds++;
    w.firstStart ||= performance.now();
    return result;
  };
  // A context may already be running when constructed. start() records a scheduling call, not an audible sample.
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(o?: AudioContextOptions) {
      super(o);
      const check = () => { if (this.state === "running") w.running ||= performance.now(); };
      this.addEventListener("statechange", check);
      check();
    }
  };
  addEventListener("pointerdown", () => {
    w.tap = performance.now();
    w.touched ||= w.tap;
    w.gaps.length = 0;
    last = 0;
    drew = false;
  }, true);
  // Count refreshes with WebGL drawing, not idle requestAnimationFrame callbacks.
  let drew = false, last = 0;
  for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype] as unknown as Record<string, (...a: number[]) => void>[]) {
    for (const key of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
      const draw = proto[key];
      if (!draw) continue;
      proto[key] = function () { drew = true; Reflect.apply(draw, this, arguments); };
    }
  }
  const frame = (t: number): void => {
    if (drew) {
      if (last) w.gaps.push(t - last);
      last = t;
      drew = false;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};
const pct = (l: number[], p: number): number => {
  const sorted = [...l].sort((a, b) => a - b);
  const i = (sorted.length - 1) * p, lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo);
};
/** the frames since the last call */
const frames = async (page: Page, what: string): Promise<Row> => {
  const g = await page.evaluate(() => window.__watch.gaps.splice(0));
  if (!g.length) throw new Error("No drawn frame intervals during " + what);
  const counts: Row = {};
  for (const ms of [16.67, 33.33, 50]) counts[what + " over " + ms + " ms"] = g.filter((x) => x > ms).length;
  counts[what + " intervals"] = g.length;
  counts[what + " missed at 60 Hz (estimate)"] = g.reduce((n, x) => n + Math.max(0, Math.round(x * 0.06) - 1), 0);
  return { ...counts, [`${what} fps`]: 1000 / (g.reduce((a, b) => a + b, 0) / g.length), [`${what} p95`]: pct(g, 0.95), [`${what} p99`]: pct(g, 0.99), [`${what} over 25 ms, %`]: (g.filter((x) => x > 25).length / g.length) * 100 };
};
const held = (page: Page): Promise<number> => page.evaluate(async () => {
  for (let i = 0; i < 3; i++) {
    (window as unknown as { gc(): void }).gc();
    await new Promise((r) => setTimeout(r, 60));
  }
  return window.__watch.live.reduce((s, r) => s + ((b) => (b ? b.length * b.numberOfChannels * 4 : 0))(r.deref()), 0) / 1048576;
});

async function visit(page: Page, build: keyof typeof BUILDS, game: "wheel" | "reels", round: number): Promise<Row> {
  const row: Row = { round: round + 1 }, w = watch(page), cdp = await page.context().newCDPSession(page);
  if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  if (NET) {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 });
  }
  await allFrames(page);
  await page.addInitScript(hooks, round);
  const tab = await cdp.send("Performance.enable").then(() => (): Promise<Row> => cdp.send("Performance.getMetrics").then((m) => Object.fromEntries(m.metrics.map((x) => [x.name, x.value]))));
  if (game === "reels") {
    await server(page, { tries: 5, stars: 100, keys: 0 });
    await page.route("**/api/reels/spin", (r) => json(r, reelsSpin({}, { tries: 4 })));
  } else {
    await installTelegram(page);
    await mockServer(page, stateBody({ reels: true }));
  }
  await page.goto(`http://127.0.0.1:${BUILDS[build]}/next/${QUERY}${HASH}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"));
  row["ready, ms"] = await page.evaluate(() => performance.now());
  await page.waitForFunction(() => window.__watch.decoded > 0, null, { polling: "raf" });
  if (NET) {
    await home(page);
    // The first decode can be music. On a slow link the effects request may still be in flight.
    await page.waitForFunction((pattern) => {
      const effect = new RegExp(pattern);
      return (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .some((r) => effect.test(r.name) && r.encodedBodySize > 0);
    }, PARTS.source);
  } else await homeAtRest(page);
  // Sample completed requests at the same stage. Resource Timing also sees chunked responses.
  const audio = await page.evaluate(() => (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
    .filter((r) => /\.(ogg|m4a)$/.test(r.name)).map((r) => ({ url: r.name, size: r.encodedBodySize, end: r.responseEnd })));
  const effects = audio.filter((a) => PARTS.test(a.url));
  if (!effects.length || effects.some((a) => !a.size)) throw new Error("Missing effect resource timing");
  const first = await page.evaluate(() => window.__watch.firstDecoded);
  row["effects before the first is ready, KiB"] = effects.reduce((s, a) => s + (a.end <= first ? a.size : 0), 0) / 1024;
  row["first sound decoded, ms"] = first;
  row["audio completed, KiB"] = audio.reduce((s, a) => s + a.size, 0) / 1024;
  row["effects downloaded, KiB"] = effects.reduce((s, a) => s + a.size, 0) / 1024;
  row["audio requests at the home"] = audio.length;
  row["decoding at the home, ms"] = await page.evaluate(() => window.__watch.decodeMs);
  row["AudioBuffer at the home, MiB"] = await held(page);
  await page.mouse.click(4, 4);
  await page.waitForFunction(() => window.__watch.running && window.__watch.firstStart);
  const sound = await page.evaluate(() => {
    const { running, touched, firstStart } = window.__watch;
    return { running, touched, firstStart };
  });
  row["running before touch"] = Number(sound.running < sound.touched);
  row["touch to the sound card running, ms"] = Math.max(0, sound.running - sound.touched);
  row["first source scheduled since navigation, ms"] = sound.firstStart;
  row["first source scheduled relative to touch, ms"] = sound.firstStart - sound.touched;
  await settle(page);
  if (ENTER) {
    // Compare the same instant after visual readiness, regardless of which build decoded the first sound earlier.
    const deadline = row["ready, ms"] + ENTER;
    if (await page.evaluate(() => performance.now()) > deadline) throw new Error("Missed entry deadline. Increase ENTER_MS");
    await page.waitForFunction((t) => performance.now() >= t, deadline, { polling: "raf" });
  }
  const m0 = await tab();
  if (game === "reels") {
    await tapLabel(page, "reels_sq");
    await page.waitForFunction(() => {
      const p = (window as unknown as { __probe: { busy(): boolean; hook(n: string): unknown } }).__probe;
      return !!p.hook("reels") && !p.busy();
    }, null, { polling: "raf" });
    row["opens, ms"] = await page.evaluate(() => performance.now() - window.__watch.tap);
    row["ready to entry, ms"] = await page.evaluate(() => window.__watch.tap) - row["ready, ms"];
    Object.assign(row, await frames(page, "opening"));
    await settle(page);
    await tapLabel(page, "gem");
    await expect.poll(() => w.count("/api/reels/spin")).toBe(1);
    await expect.poll(async () => { const r = await reels(page); return !r!.busy || !!r!.board; }).toBe(true);
  } else {
    await page.mouse.click(195, 376);
    await page.waitForFunction(() => {
      const p = (window as unknown as { __probe: { hook(n: string): { busy: boolean }; busy(): boolean; texts(): { text: string }[] } }).__probe;
      return !p.busy() && !p.hook("spinShow").busy && !p.texts().some((t) => t.text === "Сапёр");
    }, null, { polling: "raf" });
    row["opens, ms"] = await page.evaluate(() => performance.now() - window.__watch.tap);
    row["ready to entry, ms"] = await page.evaluate(() => window.__watch.tap) - row["ready, ms"];
    Object.assign(row, await frames(page, "opening"));
    await settle(page);
    const hub = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { wheel: { x: number; y: number } } } }).__probe.hook("spinShow").wheel);
    await page.mouse.click(hub.x, hub.y);
    await expect.poll(() => w.count("/api/play")).toBe(1);
    // Fixed observation window after the spin begins, independent of the machine's animation speed.
    await page.waitForTimeout(9000);
  }
  Object.assign(row, await frames(page, "spin"));
  row["ready to first touch, ms"] = sound.touched - row["ready, ms"];
  const m1 = await tab();
  row["main thread, s"] = m1.TaskDuration - m0.TaskDuration;
  row["elapsed, s"] = m1.Timestamp - m0.Timestamp;
  row["main thread, %"] = 100 * row["main thread, s"] / row["elapsed, s"];
  row["scripts, s"] = m1.ScriptDuration - m0.ScriptDuration;
  row["AudioBuffer in the game, MiB"] = await held(page);
  row["JS heap, MiB"] = await page.evaluate(() => (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1048576);
  row["long tasks"] = await page.evaluate(() => window.__watch.longTasks);
  row["sounds started"] = await page.evaluate(() => window.__watch.sounds);
  for (const [key, value] of Object.entries(row)) if (!Number.isFinite(value)) throw new Error("Missing measurement " + key);
  return row;
}

for (let i = 0; i < TIMES; i++)
  for (const game of ["wheel", "reels"] as const)
    // (each round begins with the other one)
    for (const build of (i % 2 ? ["after", "before"] : ["before", "after"]) as (keyof typeof BUILDS)[])
      test(`${i + 1} ${game} ${build}`, async ({ page }) => {
        got[build][game].push(await visit(page, build, game, i));
      });

test.afterAll(() => {
  // A failed test restarts the Playwright worker. Never replace a complete run with one worker’s partial results.
  if (Object.values(got).some((games) => Object.values(games).some((rows) => rows.length !== TIMES))) return;
  mkdirSync(OUT, { recursive: true });
  const temp = new URL(NAME + ".tmp", OUT);
  writeFileSync(temp, JSON.stringify(got, null, 1));
  renameSync(temp, new URL(NAME, OUT));
  for (const game of ["wheel", "reels"]) {
    const a = got.before[game], b = got.after[game];
    if (!a.length || !b.length) continue;
    console.log(`\n${game}: median (least–most) of ${a.length} and ${b.length}`);
    for (const k of Object.keys(a[0])) {
      const say = (l: Row[]): string => ((v) => `${pct(v, 0.5).toFixed(1)} (${Math.min(...v).toFixed(1)}–${Math.max(...v).toFixed(1)})`)(l.map((r) => r[k]));
      console.log(`  ${k.padEnd(40)} ${say(a).padEnd(26)} ${say(b)}`);
    }
  }
});
