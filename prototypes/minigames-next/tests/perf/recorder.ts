// What a window costs at the moment it opens, recorded in the page without touching the game: every frame's own work
// (the time inside requestAnimationFrame callbacks), the gaps between frames, long tasks, draw calls a frame, and every
// picture sent to the graphics card (texImage2D / texSubImage2D with its size), every canvas made and every letter page drawn.
// `install` goes in before the page's scripts; `mark` starts a window of time, `take` gives what happened in it.
import type { CDPSession, Page } from "@playwright/test";

export interface Opening {
  /** ms of the window */
  span: number;
  frames: number;
  /** the longest work of one frame (callbacks of one requestAnimationFrame), ms; and the frames over a 60 fps frame */
  jsMax: number;
  jsOver16: number;
  jsOver33: number;
  /** the longest gap between two frames, ms; gaps over two frames of 60 fps */
  gapMax: number;
  gapOver33: number;
  /** how long the picture stood while the loop ticked on, ms, the longest: the time of the refreshes in a row in which nothing was
   *  drawn. The loop may tick 60 times a second with 2 ms of work in each while the picture on the screen stands (core/loop.ts
   *  setRest); the gaps above do not see that. In ms, not in frames: after a late refresh the next ones come a few ms apart, and two
   *  or three in a row are skipped though the picture is on time (CI 2026-12-22). And a refresh counts for one at most: a machine
   *  that stops for 100 ms is a gap (`gapMax`), not a picture that stands */
  stoodMs: number;
  /** long tasks (50 ms and more) and their sum, ms */
  longTasks: number;
  longMs: number;
  /** pictures sent to the graphics card: how many, megapixels, the biggest ones as "w×h" */
  uploads: number;
  /** their pixels, whole (a budget is held against this: megapixels rounded to hundredths hide a small picture) */
  uploadPx: number;
  uploadMp: number;
  uploadList: string[];
  /** canvases made (a baked picture or a text is one) and their megapixels */
  canvases: number;
  canvasMp: number;
  /** draw calls of a frame: the most in the window, and in its last frame */
  drawsMax: number;
  drawsLast: number;
  /** the five heaviest frames: [ms after the mark, work ms, uploads in it] */
  worst: [number, number, number][];
}

interface Rec {
  frames: { t: number; js: number; draws: number; ups: number }[];
  ups: { t: number; w: number; h: number }[];
  canvases: { t: number; w: number; h: number }[];
  longs: { t: number; d: number }[];
  mark: number;
}

function recorder(): void {
  const rec: Rec = { frames: [], ups: [], canvases: [], longs: [], mark: 0 };
  (window as unknown as { __rec: Rec }).__rec = rec;
  const now = performance.now.bind(performance);
  let draws = 0, ups = 0, open = false, stamp = -1, frameAt = 0, js = 0;
  /** the frame that was open is over: the next one's first callback, or a task after its last one, says so (whichever comes first:
   *  on a slowed processor the task can come after the next frame has begun, and two frames would count as one) */
  const close = (): void => {
    if (!open) return;
    open = false;
    rec.frames.push({ t: frameAt, js, draws, ups });
    draws = ups = 0;
    if (rec.frames.length > 4000) rec.frames.splice(0, 2000);
  };
  const ch = new MessageChannel();
  let asked = -1;
  ch.port1.onmessage = (e) => {
    if (e.data === stamp) close();
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    raf((t) => {
      if (t !== stamp) {
        close();
        open = true;
        stamp = t;
        frameAt = now();
        js = 0;
      }
      if (asked !== t) {
        asked = t;
        ch.port2.postMessage(t);
      }
      const a = now();
      cb(t);
      js += now() - a;
    });
  for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype] as unknown as Record<string, (...a: unknown[]) => unknown>[]) {
    for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
      const f = proto[name];
      proto[name] = function (this: unknown, ...a: unknown[]) {
        draws++;
        return f.apply(this, a);
      };
    }
    for (const name of ["texImage2D", "texSubImage2D", "compressedTexImage2D", "compressedTexSubImage2D"]) {
      const f = proto[name];
      proto[name] = function (this: unknown, ...a: unknown[]) {
        // the picture is the last argument (an element with its size) or the width and height are numbers 3 and 4 / 4 and 5
        const src = a[a.length - 1] as { width?: number; height?: number; videoWidth?: number } | null;
        const sub = name.includes("Sub");
        let w = 0, h = 0;
        if (src && typeof src === "object" && typeof src.width === "number" && !ArrayBuffer.isView(src)) [w, h] = [src.width, src.height ?? 0];
        else if (sub) [w, h] = [a[4] as number, a[5] as number];
        else [w, h] = [a[3] as number, a[4] as number];
        // an empty allocation (null pixels) of a render target is not a picture sent
        if (!(a.length >= 9 && a[8] === null) && w * h > 1) {
          ups++;
          rec.ups.push({ t: now(), w, h });
        }
        return f.apply(this, a);
      };
    }
  }
  const create = document.createElement.bind(document);
  document.createElement = ((tag: string, o?: ElementCreationOptions) => {
    const el = create(tag, o);
    if (tag === "canvas") {
      const c = { t: now(), w: 0, h: 0 };
      rec.canvases.push(c);
      // its size is set after it is made: read it when the frame is over
      queueMicrotask(() => {
        c.w = (el as HTMLCanvasElement).width;
        c.h = (el as HTMLCanvasElement).height;
      });
    }
    return el;
  }) as typeof document.createElement;
  const Off = (window as unknown as { OffscreenCanvas?: new (w: number, h: number) => unknown }).OffscreenCanvas;
  if (Off) {
    (window as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas = new Proxy(Off, {
      construct(target, args: [number, number]) {
        rec.canvases.push({ t: now(), w: args[0], h: args[1] });
        return new target(...args) as object;
      },
    });
  }
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) rec.longs.push({ t: e.startTime, d: e.duration });
    }).observe({ entryTypes: ["longtask"] });
  } catch {
    // a browser without long tasks: the frames' own work says the same
  }
}

function collect(span: number): Opening {
  const rec = (window as unknown as { __rec: Rec }).__rec, from = rec.mark, to = from + span;
  const within = <T extends { t: number }>(a: T[]): T[] => a.filter((x) => x.t >= from && x.t <= to);
  const f = within(rec.frames), u = within(rec.ups), c = within(rec.canvases), l = within(rec.longs);
  const REFRESH = 1000 / 60;
  let stood = 0, run = 0;
  f.forEach((x, i) => (stood = Math.max(stood, (run = x.draws ? 0 : run + (i ? Math.min(x.t - f[i - 1].t, REFRESH) : 0)))));
  const r1 = (x: number): number => Math.round(x * 10) / 10;
  const gaps = f.slice(1).map((x, i) => x.t - f[i].t);
  const mp = (a: { w: number; h: number }[]): number => Math.round(a.reduce((s, x) => s + x.w * x.h, 0) / 1e4) / 100;
  return {
    span, frames: f.length,
    jsMax: r1(Math.max(0, ...f.map((x) => x.js))), jsOver16: f.filter((x) => x.js > 16.7).length, jsOver33: f.filter((x) => x.js > 33.4).length,
    gapMax: r1(Math.max(0, ...gaps)), gapOver33: gaps.filter((g) => g > 33.4).length, stoodMs: r1(stood),
    longTasks: l.length, longMs: r1(l.reduce((s, x) => s + x.d, 0)),
    uploads: u.length, uploadPx: u.reduce((n, x) => n + x.w * x.h, 0), uploadMp: mp(u), uploadList: [...u].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 12).map((x) => `${x.w}×${x.h}`),
    canvases: c.length, canvasMp: mp(c),
    drawsMax: Math.max(0, ...f.map((x) => x.draws)), drawsLast: f.length ? f[f.length - 1].draws : 0,
    worst: [...f].sort((a, b) => b.js - a.js).slice(0, 5).map((x) => [Math.round(x.t - from), r1(x.js), x.ups]),
  };
}

/** Before the page loads. */
export const install = (page: Page): Promise<void> => page.addInitScript(recorder);
/** The window of time starts now. */
export const mark = (page: Page): Promise<void> => page.evaluate(() => void ((window as unknown as { __rec: Rec }).__rec.mark = performance.now()));
/** The window of time starts `ms` after the last mark. */
export const markAt = (page: Page, ms: number): Promise<void> => page.evaluate((d) => void ((window as unknown as { __rec: Rec }).__rec.mark += d), ms);
/** What happened in the `span` ms after the mark (waits for them to pass). `least`: the window goes on until that many frames were
 *  drawn: a runner whose software drawing stalls drew 4 in 1.5 s (CI 2026-12-22), and so few say nothing about an opening. */
export async function take(page: Page, span: number, least = 0): Promise<Opening> {
  const end = await page.waitForFunction(([s, n]) => {
    const rec = (window as unknown as { __rec: Rec }).__rec, last = n ? rec.frames.filter((x) => x.t >= rec.mark)[n - 1]?.t : rec.mark;
    if (last === undefined) return false;
    const to = Math.max(s, last - rec.mark);
    return performance.now() - rec.mark >= to + 50 && to;
  }, [span, least] as const, { timeout: span + 30_000 });
  return page.evaluate(collect, (await end.jsonValue()) as number);
}
/** The processor `rate` times slower (Chrome's own throttle: a laptop at 4 is about a cheap Android phone). */
export async function slowCpu(page: Page, rate: number): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  return cdp;
}
