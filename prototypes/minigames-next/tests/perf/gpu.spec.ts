// What the GPU does every frame (`npm run build:bot && npm run perf -- gpu`; not part of CI: the numbers are for a PR's
// «До / После», measured on one machine). Per quality level (PERF_Q) and scene — the home by day and by night, the
// wheel game standing and spinning, the profile, the secret room — it records:
//   - draw calls per drawn frame;
//   - pixels filled per frame, in screens (`__probe.fill()`, src/core/fill.ts), of them at alpha 0 and additive, and the
//     leaves that fill the most with the share of their texture that is empty;
//   - GPU milliseconds per drawn frame (EXT_disjoint_timer_query_webgl2; null where the browser has none);
//   - frames drawn a second.
// One line per scene: GPU {...}; the whole report in PERF_OUT (JSON) when it is set, and, with PERF_SHOTS=<folder>, a
// screenshot of every scene at a frozen clock (the look before and after a change).
import { test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { HASH, installTelegram, playBody, QUERY, roomSpinBody, stateBody } from "../bot/tg";

const LEVELS = (process.env.PERF_Q ?? "high,low").split(",");
const SCENES = (process.env.PERF_SCENES ?? "home,night,wheel,spin,profile,room").split(",");
const OUT = process.env.PERF_OUT ?? "";
const SHOTS = process.env.PERF_SHOTS ?? "";
const FROZEN_AT = 40_000;

type W = { __probe: Record<string, (...a: unknown[]) => unknown>; __tele: { counts(): { rafs: number; renders: number }; gpu(n: number): Promise<unknown>; snapshot(): { drawCalls: number } } };
const probe = <T>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => (window as unknown as W).__probe[f as string](...(a as unknown[])), [fn, args] as const) as Promise<T>;

async function framesPerSecond(page: Page, ms: number): Promise<number> {
  const count = () => page.evaluate(() => (window as unknown as W).__tele.counts().renders);
  const a = await count(), t = Date.now();
  await page.waitForTimeout(ms);
  return Math.round(((await count()) - a) / ((Date.now() - t) / 1000));
}

interface Fill { screens: number; hidden: number; add: number; leaves: number; offscreen: number; items: { path: string; kind: string; screens: number; alpha: number; blend: string; tex?: string; empty?: number | null; box?: number | null }[] }
const report: Record<string, unknown>[] = [];

async function sample(page: Page, q: string, scene: string, opts: { gpuFrames?: number; fps?: boolean; shot?: boolean } = {}): Promise<void> {
  // a standing scene is measured at its own resting pace (how long it took to get there is reported)
  const toIdle = opts.fps === false ? null : await untilIdle(page);
  const gpuP = page.evaluate((n) => (window as unknown as W).__tele.gpu(n), opts.gpuFrames ?? 60);
  const fill = await probe<Fill>(page, "fill", 40);
  const gpu = await Promise.race([gpuP, new Promise((r) => setTimeout(() => r("timeout"), 20_000))]);
  const fps = opts.fps === false ? null : await framesPerSecond(page, 3000);
  const draws = await page.evaluate(() => (window as unknown as W).__tele.snapshot().drawCalls);
  const top = fill.items.slice(0, 40).map((i) => ({ ...i, path: i.path.replace(/^Container\//, "") }));
  const row = { q, scene, toIdle, fps, draws, gpu, fill: { screens: fill.screens, hidden: fill.hidden, add: fill.add, leaves: fill.leaves, offscreen: fill.offscreen }, top };
  report.push(row);
  console.log("GPU " + JSON.stringify({ q, scene, toIdle, fps, draws, gpu, ...row.fill }));
  if (opts.shot && SHOTS) {
    // the same frozen moment three times in one page: as the build draws it (A), with this branch's savings undone (B:
    // pictures at alpha 0 drawn again, trimmed halos on their full quads), and as built again (A2: the control that the
    // frozen frame itself holds still). A = B to the level proves the savings change no pixel.
    mkdirSync(SHOTS, { recursive: true });
    await probe(page, "freeze", FROZEN_AT);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/${q}-${scene}-A.png` });
    const undone = await page.evaluate(() => {
      type N = { children: N[]; renderable: boolean; alpha: number; texture?: { trim?: unknown; source: { resource?: unknown }; constructor: new (o: object) => unknown } };
      const back: (() => void)[] = [];
      const walk = (c: N) => {
        if (!c.renderable && c.alpha < 1 / 1024) {
          c.renderable = true;
          back.push(() => (c.renderable = false));
        }
        const t = c.texture;
        if (t?.trim && t.source.resource instanceof HTMLCanvasElement) {
          c.texture = new t.constructor({ source: t.source }) as N["texture"];
          back.push(() => (c.texture = t));
        }
        for (const k of c.children) walk(k);
      };
      walk((window as unknown as { __probe: { stage(): N } }).__probe.stage());
      (window as unknown as { __redo: () => void }).__redo = () => back.forEach((f) => f());
      return back.length;
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${q}-${scene}-B.png` });
    await page.evaluate(() => (window as unknown as { __redo: () => void }).__redo());
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/${q}-${scene}-A2.png` });
    console.log(`GPU shot ${q} ${scene}: ${undone} savings undone for B`);
    await probe(page, "freeze", null);
  }
}

async function settle(page: Page, ms = 2500): Promise<void> {
  await page.waitForTimeout(ms);
}

async function open(page: Page, q: string): Promise<void> {
  // PC Chrome sometimes gives the first page of a fresh browser no WebGL, and Pixi then draws with WebGPU: the draw calls
  // and the GPU timer (both WebGL) see nothing. Such a page is opened again (at most twice) instead of being measured.
  for (let i = 0; ; i++) {
    // a real load each time: the same address with a # would only move to the mark (and keep the scene that was there)
    await page.goto("about:blank");
    await page.goto(`next/${QUERY}&q=${q}${HASH}`);
    await page.waitForFunction(() => document.documentElement.classList.contains("ready") || !!document.body.dataset.error, null, { timeout: 120_000 });
    const gl = await page.evaluate(() => (window as unknown as { __tele?: { renderer(): string } }).__tele?.renderer() === "webgl");
    if (gl) break;
    if (i >= 2) throw new Error("no WebGL on this browser");
    console.log("GPU no WebGL on this page, opened again");
  }
  // the bot build measures only once asked (no panel: it would be in the screenshots)
  await page.evaluate(() => (window as unknown as { __tele: { measure(): void } }).__tele.measure());
  await settle(page, 4000);
}

/** Seconds until the scene is drawn at the idle pace (30 frames a second or less, 1 s windows), at most `max` s. */
async function untilIdle(page: Page, max = 15): Promise<number> {
  const t = Date.now();
  while ((Date.now() - t) / 1000 < max) {
    if ((await framesPerSecond(page, 1000)) <= 33) break;
    if (process.env.PERF_WHY) console.log("GPU why " + JSON.stringify(await probe(page, "pace")));
  }
  return Math.round((Date.now() - t) / 100) / 10;
}

for (const q of LEVELS) {
  test(`gpu per frame, ${q}`, async ({ page, request }) => {
    const state = stateBody({ keys: 2 });
    await request.put("__mock", {
      data: {
        "/api/state": state, "/api/plays/last": null, "/api/wallet/history": { items: [], next: null }, "/api/play": playBody(),
        "/api/play/shown": { ok: true }, "/api/room/spin": roomSpinBody, "/api/room/enter": { withdraw: state.withdraw, opened_now: false },
      },
    });
    await page.addInitScript(() => {
      (globalThis as { __lbProbe?: boolean }).__lbProbe = true;
      localStorage.setItem("lbIntro.done", "1");
    });
    await installTelegram(page);
    await open(page, q);
    if (SCENES.includes("home")) await sample(page, q, "home", { shot: true });
    if (SCENES.includes("night")) {
      await probe(page, "hook", "homeSlideTo", 1);
      await page.waitForFunction(() => {
        const s = (window as unknown as W).__probe.hook("homeSlide") as { slide: number; p: number } | undefined;
        return !!s && s.slide === 1 && s.p === 1;
      }, null, { timeout: 30_000 });
      await settle(page);
      await sample(page, q, "night", { shot: true });
      await probe(page, "hook", "homeSlideTo", 0);
      await settle(page);
    }
    if (SCENES.includes("wheel") || SCENES.includes("spin")) {
      // the wheel itself (the middle of a 390 × 844 screen) enters the game, as tests/bot/tg.ts spinOnce
      await page.mouse.click(195, 376);
      await settle(page, 3500);
      if (SCENES.includes("wheel")) await sample(page, q, "wheel", { shot: true });
      if (SCENES.includes("spin")) {
        const hub = (await probe<{ wheel: { x: number; y: number } } | undefined>(page, "hook", "spinShow"))?.wheel;
        if (hub) {
          await page.mouse.click(hub.x, hub.y);
          await page.waitForTimeout(600);
          await sample(page, q, "spin", { gpuFrames: 90, fps: false });
        }
      }
    }
    if (SCENES.includes("profile")) {
      await open(page, q);
      await probe(page, "go", "profile");
      await settle(page, 3500);
      await sample(page, q, "profile", { shot: true });
    }
    if (SCENES.includes("room")) {
      await open(page, q);
      await probe(page, "go", "room");
      await settle(page, 4000);
      await sample(page, q, "room", { shot: true });
    }
    if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
  });
}
