// Built-in telemetry (SPEC §4). The panel shows with ?tele=1 or five taps in the top-left corner. Playwright reads
// window.__tele.snapshot() to check the budgets. In the bot's build (the players' game) nothing is measured until the
// panel is shown, and window.__tele exists only for the bot build's own checks (globalThis.__lbProbe set before load);
// nothing is ever sent anywhere.
import { Container, type Application, type Renderer, type WebGLRenderer } from "pixi.js";
import { fullPace, setProbe } from "./loop";
import { shellLook } from "../design/parts/shell";
import { hex, rgba, z } from "../design/tokens";

const N = 1200; // ~20 s of frames
const frameGap = new Float32Array(N);
const jsTime = new Float32Array(N);
let head = 0;
let filled = 0;
let drawCalls = 0;
let lastDrawCalls = 0;
let maxDrawCalls = 0;
let frameStartAt = 0;
let lastFrameAt = 0;
let renders = 0;
let rafs = 0;
let contextLosses = 0;
const started = performance.now();
let scene = "boot";
let quality = "high";
let resolution = 1;
let fullscreen = { layers: 0, filters: 0 };
let texBytes = 0;

// GPU time per drawn frame (EXT_disjoint_timer_query_webgl2), only while a check asks for it (`__tele.gpu(n)`): one
// TIME_ELAPSED query around each frame's render; results come back a few frames later. Not on a phone's normal frames.
interface GpuTimer { gl: WebGL2RenderingContext; ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }; left: number; open: WebGLQuery | null;
  pending: { q: WebGLQuery; draws: number }[]; ms: number[]; draws: number[]; done: (r: GpuTimes | null) => void }
export interface GpuTimes { frames: number; p50: number; p95: number; mean: number; drawsP50: number }
let timer: GpuTimer | null = null;
function gpuPoll(t: GpuTimer): void {
  const { gl, ext } = t;
  while (t.pending.length) {
    const { q, draws } = t.pending[0];
    if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
    t.pending.shift();
    const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
    gl.deleteQuery(q);
    if (gl.getParameter(ext.GPU_DISJOINT_EXT) || draws === 0) continue;
    t.ms.push(ns / 1e6);
    t.draws.push(draws);
  }
  if (t.left <= 0 && !t.pending.length && !t.open) {
    timer = null;
    const ms = t.ms.slice().sort((a, b) => a - b), d = t.draws.slice().sort((a, b) => a - b), n = ms.length;
    const r = (x: number) => Math.round(x * 1000) / 1000;
    t.done(n ? { frames: n, p50: r(ms[n >> 1]), p95: r(ms[Math.min(n - 1, Math.floor(n * 0.95))]), mean: r(ms.reduce((a, b) => a + b, 0) / n), drawsP50: d[n >> 1] } : null);
  }
}

export interface TeleSnapshot {
  scene: string; quality: string; resolution: number; sessionS: number; frames: number;
  rafPerS: number; rendersPerS: number; p50: number; p95: number; p99: number;
  over25: number; over50: number; jsP95: number; jsP50: number; drawCalls: number; drawCallsMax: number;
  textureMiB: number; fullscreenLayers: number; fullscreenFilters: number; contextLosses: number;
}

function pct(arr: Float32Array, n: number, p: number): number {
  if (!n) return 0;
  const a = Array.from(arr.subarray(0, n)).sort((x, y) => x - y);
  return a[Math.min(n - 1, Math.floor((p / 100) * n))];
}

export function snapshot(): TeleSnapshot {
  const n = filled;
  let o25 = 0, o50 = 0;
  for (let i = 0; i < n; i++) {
    if (frameGap[i] > 25) o25++;
    if (frameGap[i] > 50) o50++;
  }
  const span = n ? frameGap.subarray(0, n).reduce((s, x) => s + x, 0) / 1000 : 1;
  const r = (x: number) => Math.round(x * 100) / 100;
  return {
    scene, quality, resolution, sessionS: Math.round((performance.now() - started) / 1000), frames: n,
    rafPerS: r(n / span), rendersPerS: r(n / span),
    p50: r(pct(frameGap, n, 50)), p95: r(pct(frameGap, n, 95)), p99: r(pct(frameGap, n, 99)),
    over25: r((o25 / Math.max(1, n)) * 100), over50: r((o50 / Math.max(1, n)) * 100),
    jsP50: r(pct(jsTime, n, 50)), jsP95: r(pct(jsTime, n, 95)),
    drawCalls: lastDrawCalls, drawCallsMax: maxDrawCalls,
    textureMiB: r(texBytes / 1048576), fullscreenLayers: fullscreen.layers, fullscreenFilters: fullscreen.filters,
    contextLosses,
  };
}

/** Clears the window of frames (a fresh measurement of the scene that is on screen now). */
export function reset(): void {
  head = 0; filled = 0; maxDrawCalls = 0;
}
export function setScene(s: string): void {
  scene = s;
  reset();
}
export function setQualityInfo(q: string, res: number): void {
  quality = q;
  resolution = res;
}
export function countContextLoss(): void {
  contextLosses++;
}

function wrapGl(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  const g = gl as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const f = g[name];
    if (typeof f !== "function") continue;
    g[name] = function (this: unknown, ...a: unknown[]) {
      drawCalls++;
      return f.apply(this, a);
    };
  }
}

/** Full-screen layers: visible leaves that cover 80 % or more of the screen; full-screen filters likewise. */
function scanFullscreen(app: Application): void {
  const sw = app.screen.width, sh = app.screen.height, area = sw * sh * 0.8;
  let layers = 0, filters = 0;
  const walk = (c: Container) => {
    if (!c.visible || c.alpha <= 0.01) return;
    const big = () => {
      const b = c.getBounds();
      const w = Math.min(b.maxX, sw) - Math.max(b.minX, 0), h = Math.min(b.maxY, sh) - Math.max(b.minY, 0);
      return w > 0 && h > 0 && w * h >= area;
    };
    if (c.filters && (c.filters as unknown[]).length && big()) filters++;
    if (c.children.length === 0) {
      if (c.renderable && big()) layers++;
      return;
    }
    for (const ch of c.children) walk(ch as Container);
  };
  walk(app.stage);
  fullscreen = { layers, filters };
}

function measureTextures(r: Renderer): void {
  const sys = (r as unknown as { texture?: { managedTextures?: { pixelWidth: number; pixelHeight: number; autoGenerateMipmaps?: boolean }[] } }).texture;
  const list = sys?.managedTextures ?? [];
  let b = 0;
  // mip levels add a third
  for (const s of list) if (s) b += s.pixelWidth * s.pixelHeight * 4 * (s.autoGenerateMipmaps ? 4 / 3 : 1);
  texBytes = b;
}

/** What a look at the frames saw: how many, how long they took together (ms), the 95th percentile of the gaps (ms, of the last N), and how many gaps were longer than a frame
 *  of 60 a second (18.5 ms) and long enough to be seen as a stop (50 ms) */
export interface FrameLook { p95: number; frames: number; ms: number; over18: number; over50: number }
/** A look at the frames for the analytics (services/events.ts, a sampled session): only the gaps between frames, and only at the full pace (a
 *  resting screen is drawn 30 times a second on purpose). Its numbers are its own: a change of the scene clears the panel's. Null while the
 *  full measuring runs (the panel, the checks): it owns the frames then. */
export function watchFrames(): (() => FrameLook) | null {
  if (measuring) return null;
  const gaps = new Float32Array(N);
  let last = 0, frames = 0, ms = 0, over18 = 0, over50 = 0;
  setProbe({
    frameStart(now) {
      const gap = now - last;
      if (last && fullPace()) {
        gaps[frames++ % N] = gap;
        ms += gap;
        if (gap > LATE_MS) over18++;
        if (gap > STOP_MS) over50++;
      }
      last = now;
    },
    frameEnd() {},
  });
  return () => {
    if (measuring) return { p95: 0, frames: 0, ms: 0, over18: 0, over50: 0 };
    setProbe(null);
    return { p95: pct(gaps, Math.min(frames, N), 95), frames, ms, over18, over50 };
  };
}
const LATE_MS = 18.5;
const STOP_MS = 50;

let measuring = false;
let panel: HTMLDivElement | null = null;
let startMeasuring: (() => void) | null = null;
function showPanel(): void {
  if (panel) return;
  startMeasuring?.();
  panel = document.createElement("div");
  const P = shellLook.telemetry.panel;
  panel.style.cssText = `position:fixed;left:${P.inset}px;top:calc(${P.inset}px + env(safe-area-inset-top));z-index:${z.tele};pointer-events:none;font:${P.font}px/${P.line} ui-monospace,monospace;color:${hex("white")};background:${rgba("black", P.bgAlpha)};padding:${P.padY}px ${P.padX}px;border-radius:${P.radius}px;white-space:pre`;
  document.body.appendChild(panel);
}
export function togglePanel(): void {
  if (panel) {
    panel.remove();
    panel = null;
  } else showPanel();
}
function paintPanel(): void {
  if (!panel) return;
  const s = snapshot();
  panel.textContent =
    `${s.scene}  q:${s.quality} res:${s.resolution}\n` +
    `fps ${s.rendersPerS}  p50 ${s.p50} p95 ${s.p95} p99 ${s.p99}\n` +
    `>25ms ${s.over25}%  >50ms ${s.over50}%\n` + // not-look: the names of the frame-time buckets (over25, over50)
    `js p50 ${s.jsP50} p95 ${s.jsP95} ms\n` +
    `draws ${s.drawCalls} (max ${s.drawCallsMax})  tex ${s.textureMiB} MiB\n` +
    `fs layers ${s.fullscreenLayers} filters ${s.fullscreenFilters}\n` +
    `ctx lost ${s.contextLosses}  ${s.sessionS}s`;
}

const BOT = import.meta.env.MODE === "bot";
/** who may open the panel with five taps: in the bot the owner alone (main.ts; a player who tapped his avatar fast got it over the game) */
let panelFor = (): boolean => !BOT;
export const panelOnlyFor = (who: () => boolean): void => void (BOT && (panelFor = who));
export function installTelemetry(app: Application): void {
  startMeasuring = () => {
    if (measuring) return;
    measuring = true;
    measure(app);
  };
  if (!BOT) startMeasuring();
  if (new URLSearchParams(location.search).has("tele")) showPanel();
  // five taps in the top-left corner (48×48) within two seconds
  let taps: number[] = [];
  addEventListener("pointerdown", (e) => {
    if (e.clientX > 48 || e.clientY > 48 + (window.visualViewport?.offsetTop ?? 0) + 40) return;
    const t = performance.now();
    taps = taps.filter((x) => t - x < 2000);
    taps.push(t);
    if (taps.length >= 5 && panelFor()) {
      taps = [];
      togglePanel();
    }
  }, { capture: true, passive: true });
  if (!BOT || (globalThis as { __lbProbe?: unknown }).__lbProbe === true) {
    (window as unknown as { __tele: unknown }).__tele = { snapshot, reset, setScene, counts: () => ({ rafs, renders }), gpu: (n: number) => gpuTimes(app, n), measure: () => startMeasuring?.(), renderer: () => app.renderer.name };
  }
}

/** GPU milliseconds of the next `n` drawn frames (null: the browser has no timer queries, or no frame was drawn). */
function gpuTimes(app: Application, n: number): Promise<GpuTimes | null> {
  const gl = (app.renderer as WebGLRenderer).gl as WebGL2RenderingContext | undefined;
  const ext = gl?.getExtension("EXT_disjoint_timer_query_webgl2") as GpuTimer["ext"] | null | undefined;
  if (!gl || !ext || timer) return Promise.resolve(null);
  return new Promise((done) => {
    timer = { gl, ext, left: n, open: null, pending: [], ms: [], draws: [], done };
  });
}

/** The measuring itself: draw calls counted, every frame timed, textures and full-screen layers scanned. */
function measure(app: Application): void {
  const r = app.renderer as WebGLRenderer;
  if (r.gl) wrapGl(r.gl);
  setProbe({
    frameStart(now) {
      rafs++;
      if (lastFrameAt) {
        frameGap[head] = now - lastFrameAt;
        frameStartAt = now;
      } else frameStartAt = now;
      lastFrameAt = now;
      drawCalls = 0;
      if (timer) {
        gpuPoll(timer);
        if (timer && timer.left > 0) {
          timer.open = timer.gl.createQuery();
          if (timer.open) timer.gl.beginQuery(timer.ext.TIME_ELAPSED_EXT, timer.open);
        }
      }
    },
    frameEnd(now) {
      renders++;
      jsTime[head] = now - frameStartAt;
      lastDrawCalls = drawCalls;
      if (timer?.open) {
        timer.gl.endQuery(timer.ext.TIME_ELAPSED_EXT);
        timer.pending.push({ q: timer.open, draws: drawCalls });
        timer.open = null;
        if (drawCalls > 0) timer.left--;
      }
      if (drawCalls > maxDrawCalls) maxDrawCalls = drawCalls;
      head = (head + 1) % N;
      if (filled < N) filled++;
    },
  });
  setInterval(() => {
    scanFullscreen(app);
    measureTextures(app.renderer);
    paintPanel();
  }, shellLook.telemetry.panelEveryMs);
}
