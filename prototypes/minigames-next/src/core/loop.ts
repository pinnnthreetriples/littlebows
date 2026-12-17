// THE loop. GSAP's ticker is the only requestAnimationFrame of the page; every frame it runs our frame systems
// (time-based loops, particles, telemetry) and then renders the one Pixi stage. Pixi's own tickers are stopped and
// stepped from here, so hover checks and texture GC still run without a second rAF. Nobody else renders.
import gsap from "gsap";
import { Ticker, type Application } from "pixi.js";

export type FrameFn = (dtMs: number, nowMs: number) => void;
interface Probe { frameStart(now: number, dt: number): void; frameEnd(now: number): void }

const systems: FrameFn[] = [];
let app: Application | null = null;
let probe: Probe | null = null;
let sleeping = false;
let lost = false;
let renderPaused = false;
/** a scene where nothing moves for seconds (setRest) is drawn only so often then, ms */
const REST_MS = 250;
let resting: (() => boolean) | null = null;
let drawnAt = 0;
/** tests: a frozen clock (every system sees the same moment, no time passes) for keyframe snapshots */
let frozen: number | null = null;
export function freezeAt(ms: number | null): void {
  frozen = ms;
  gsap.globalTimeline.paused(ms !== null);
}

/** Adds a per-frame function; returns its remover. Functions get the frame's milliseconds and the clock. */
export function onFrame(fn: FrameFn): () => void {
  systems.push(fn);
  return () => {
    const i = systems.indexOf(fn);
    if (i >= 0) systems.splice(i, 1);
  };
}

export function setProbe(p: Probe): void {
  probe = p;
}

function tick(_time: number, deltaMs: number): void {
  if (!app || lost) return;
  const now = frozen ?? performance.now();
  probe?.frameStart(now, deltaMs);
  // time is never counted in frames: a slow frame moves everything further, never slower
  const dt = frozen !== null ? 0 : Math.min(deltaMs, 100);
  Ticker.system.update(now);
  Ticker.shared.update(now);
  for (let i = 0; i < systems.length; i++) systems[i](dt, now);
  if (!renderPaused && !(resting?.() && now - drawnAt < REST_MS)) {
    drawnAt = now;
    app.render();
  }
  probe?.frameEnd(performance.now());
}

export function startLoop(a: Application): void {
  app = a;
  a.ticker.stop();
  for (const t of [Ticker.system, Ticker.shared]) {
    t.autoStart = false;
    t.stop();
  }
  gsap.ticker.lagSmoothing(250, 33);
  gsap.ticker.add(tick);
}

/** The app went to the background or a scene covers everything: no frames at all. */
export function sleep(): void {
  if (sleeping) return;
  sleeping = true;
  gsap.ticker.sleep();
}
export function wake(): void {
  if (!sleeping) return;
  sleeping = false;
  gsap.ticker.wake();
}
export function setContextLost(v: boolean): void {
  lost = v;
}
/** A DOM screen covers the whole stage: systems keep their clocks, the GPU rests. */
export function setRenderPaused(v: boolean): void {
  renderPaused = v;
}
/** While `still` says so, the picture on the screen is the one to draw again: the systems keep their clocks, the GPU rests
 *  (but for a few frames a second, so nothing can stay unseen). null: every frame is drawn. */
export function setRest(still: (() => boolean) | null): void {
  resting = still;
}
export const isSleeping = (): boolean => sleeping;

/** Waits for the next frame, or 50 ms when no frame comes (a hidden page has none): spreads work over frames without
 * ever stalling. */
export const nextFrame = (): Promise<void> =>
  new Promise((res) => {
    const t = setTimeout(res, 50);
    requestAnimationFrame(() => {
      clearTimeout(t);
      res();
    });
  });
