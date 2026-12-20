// Built-in telemetry (SPEC §4). The panel shows with ?tele=1 or five taps in the top-left corner. Playwright reads
// window.__tele.snapshot() to check the budgets. In the bot's build (the players' game) nothing is measured until the
// panel is shown, and window.__tele exists only for the bot build's own checks (globalThis.__lbProbe set before load);
// nothing is ever sent anywhere.
import { Container, type Application, type Renderer, type WebGLRenderer } from "pixi.js";
import { setProbe } from "./loop";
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

/** A short look at the frames for the analytics (services/events.ts, a sampled session's first spin): only the gaps
 *  between frames, into the same buffer; its stop gives their 95th percentile (ms) and count. Null while the full
 *  measuring runs (the panel, the checks): it owns the frames then. */
export function watchFrames(): (() => { p95: number; frames: number }) | null {
  if (measuring) return null;
  reset();
  let last = 0;
  setProbe({
    frameStart(now) {
      if (last) {
        frameGap[head] = now - last;
        head = (head + 1) % N;
        if (filled < N) filled++;
      }
      last = now;
    },
    frameEnd() {},
  });
  return () => {
    if (measuring) return { p95: 0, frames: 0 };
    setProbe(null);
    const out = { p95: pct(frameGap, filled, 95), frames: filled };
    reset();
    return out;
  };
}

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
    if (taps.length >= 5) {
      taps = [];
      togglePanel();
    }
  }, { capture: true, passive: true });
  if (!BOT || (globalThis as { __lbProbe?: unknown }).__lbProbe === true) {
    (window as unknown as { __tele: unknown }).__tele = { snapshot, reset, setScene, counts: () => ({ rafs, renders }) };
  }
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
    },
    frameEnd(now) {
      renders++;
      jsTime[head] = now - frameStartAt;
      lastDrawCalls = drawCalls;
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
