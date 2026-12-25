// THE loop. GSAP's ticker is the only requestAnimationFrame of the page; every frame it runs our frame systems
// (time-based loops, particles, telemetry) and then renders the one Pixi stage. Pixi's own tickers are stopped and
// stepped from here, so hover checks and texture GC still run without a second rAF. Nobody else renders.
// Pace (heat): never above 60 frames a second (a 90/120 Hz screen gets every other frame); a scene that allows it (setIdle)
// drops to 30 once nothing decisive moves and no finger touched the screen for a while; a resting picture (setRest) or a
// covered stage runs its clocks slower still. A touch brings the full pace back at once.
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
/** windows on the screen (keepDrawn) */
let windows = 0;
let drawnAt = 0;
/** the pace while something decisive moves or a finger is on the screen; idle and resting paces (frames a second) */
const ACTIVE_FPS = 60;
const IDLE_FPS = 30;
const REST_FPS = 20;
/** no touch for this long (ms) before an idle scene slows down */
const IDLE_AFTER_MS = 1800;
/** finite tweens are looked for this often (ms): a walk over GSAP's timeline is not for every frame */
const TWEEN_CHECK_MS = 120;
let fps = ACTIVE_FPS;
/** when the next frame is due (ms on the page's clock) */
let due = 0;
/** the screen's own frame interval, smoothed (ms): a frame is drawn when it is due within less than half of it */
let screenMs = 1000 / ACTIVE_FPS;
let rafAt = 0;
let lastAt = 0;
let stirredAt = -Infinity;
let holds = 0;
let idleOk: (() => boolean) | null = null;
/** what only waits for a tap over the scene (setWaiting) */
let waitOk: (() => boolean) | null = null;
let tweenAt = -Infinity;
let tweenBusy = false;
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

export function setProbe(p: Probe | null): void {
  probe = p;
}

let lastly: (() => void) | null = null;
/** Runs after everything of the frame and right before it is drawn (ui/pixi/atlas.ts: the pieces painted in a frame go to the
 *  graphics card in that same frame; sent in the next one, they fell into the first frame of a window opened there, CI 2026-12-22). */
export const beforeDraw = (fn: () => void): void => void (lastly = fn);

/** A finger touched the screen (or something asked for the full pace): 60 frames a second from this frame on. */
export function stir(): void {
  stirredAt = performance.now();
  if (fps !== ACTIVE_FPS) {
    fps = ACTIVE_FPS;
    due = 0;
  }
}
/** the fingers (or the mouse's button) down on the page now: one that lies still sends nothing */
const fingers = new Set<number>();
export const touching = (): boolean => fingers.size > 0;
/** Something decisive moves (a spin, a win, a transition): the full pace until the returned release is called. */
export function hold(): () => void {
  holds++;
  stir();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holds--;
    stirredAt = performance.now();
  };
}
/** The scene says whether nothing but its ambient loops moves now: then, after a while without a touch, it is drawn at
 *  30 frames a second. Returns the remover, which clears only this scene's check (the scene that comes in sets its own
 *  before the one going out leaves). */
export function setIdle(quiet: () => boolean): () => void {
  idleOk = quiet;
  stir();
  return () => {
    if (idleOk === quiet) idleOk = null;
  };
}
/** Something over the scene only waits for a tap (a closed chest): while it stands, its check speaks for the screen in
 *  place of the scene's (setIdle), so that it is drawn at 30 frames a second like any resting screen. `quiet` must say no
 *  while anything moves that is not a tween (a tween is seen by itself). Returns the release. */
export function setWaiting(quiet: () => boolean): () => void {
  waitOk = quiet;
  return () => {
    if (waitOk !== quiet) return;
    waitOk = null;
    stir();
  };
}
const idleWaiters: { here: () => boolean; go: () => void }[] = [];
/** Resolves once the screen rests (drawn at the idle pace): its entrance is over and nobody touches it. What can wait for
 *  that (main.ts: the pieces of the screens not opened yet) does not compete with the first seconds. It waits as long as
 *  the screen keeps moving (a held finger, a spin) and while time is frozen (the checks): nothing is lost by that, a screen
 *  opened first loads its own piece on the spot. `here`: only a rest in which this holds counts, the next one is waited for else. */
export function untilIdle(here: () => boolean = () => true): Promise<void> {
  return fps === IDLE_FPS && here() ? Promise.resolve() : new Promise((go) => idleWaiters.push({ here, go }));
}
/** No touch, no hold and no finite tween for `ms`: what a resting screen's own check starts from. */
export const quietFor = (ms: number): boolean => holds === 0 && performance.now() - stirredAt > ms && !tweening(performance.now());
/** The current pace is the full one (the adaptive quality reads frame times only then). */
export const fullPace = (): boolean => fps === ACTIVE_FPS;

/** A GSAP tween with an end runs now (a tween that repeats forever, or sits in a timeline that does, is ambient). */
function tweening(now: number): boolean {
  if (now - tweenAt < TWEEN_CHECK_MS) return tweenBusy;
  tweenAt = now;
  tweenBusy = false;
  const root = gsap.globalTimeline;
  for (const t of root.getChildren(true, true, false)) {
    if (!t.isActive() || t.repeat() === -1) continue;
    let p = t.parent, ambient = false;
    while (p && p !== root) {
      if (p.repeat() === -1) {
        ambient = true;
        break;
      }
      p = p.parent;
    }
    if (!ambient) {
      tweenBusy = true;
      break;
    }
  }
  return tweenBusy;
}

/** Why the scene is not drawn at the idle pace now (the checks: tests/perf/gpu.spec.ts): held, touched lately, the scene's
 *  own check, the finite tweens that run (their targets' labels). Probe only: walks the whole timeline. */
export function paceWhy(): { fps: number; holds: number; sinceTouchMs: number; sceneQuiet: boolean | null; tweens: string[] } {
  const root = gsap.globalTimeline, tweens: string[] = [];
  for (const t of root.getChildren(true, true, false)) {
    if (!t.isActive() || t.repeat() === -1) continue;
    let p = t.parent, ambient = false;
    while (p && p !== root) {
      if (p.repeat() === -1) ambient = true;
      p = p.parent;
    }
    if (ambient) continue;
    const targets = ((t as gsap.core.Tween).targets?.() ?? []) as { label?: string; constructor?: { name?: string } }[];
    tweens.push(`${t.duration().toFixed(2)}s ${targets.map((x) => x?.label || x?.constructor?.name || typeof x).join(",") || "timeline"} ${Object.keys(t.vars).join(",")}`);
  }
  const quiet = waitOk ?? idleOk;
  return { fps, holds, sinceTouchMs: Math.round(performance.now() - stirredAt), sceneQuiet: quiet ? quiet() : null, tweens };
}

/** The scene's picture may stand: it says so itself, and no window is over it (a scene knows only its own movement). */
const atRest = (): boolean => windows === 0 && !!resting?.();

function paceFor(now: number): number {
  if (frozen !== null) return ACTIVE_FPS;
  if (renderPaused || atRest()) return REST_FPS;
  // a window over a scene that would rest: only the window's own loops move
  const quiet = waitOk ?? idleOk ?? (windows ? resting : null);
  if (holds === 0 && quiet && now - stirredAt > IDLE_AFTER_MS && quiet() && !tweening(now)) return IDLE_FPS;
  return ACTIVE_FPS;
}

/** The pacing: the next deadline when a screen refresh at `real` is to be a frame, null when it is skipped. A frame comes
 *  when it is due (a 120 Hz screen: every other one at 60); the deadline moves on by `gap`, so a 90 Hz screen still averages
 *  60; a pause longer than a frame starts the count over. `screenMs`: the screen's own refresh interval. */
export function nextDue(real: number, due: number, screenMs: number, gap: number, always = false): number | null {
  if (!always && due && real < due - screenMs / 2) return null;
  return !due || real - due > gap ? real + gap : due + gap;
}

function tick(): void {
  if (!app || lost) return;
  // a tween begun meanwhile (new numbers from the server) wakes GSAP's clock: back to sleep, only wake() ends it
  if (sleeping) return void gsap.ticker.sleep();
  const real = performance.now();
  if (rafAt) screenMs += (Math.min(Math.max(real - rafAt, 4), 50) - screenMs) * 0.1;
  rafAt = real;
  const gap = 1000 / fps;
  const next = nextDue(real, due, screenMs, gap, frozen !== null);
  if (next === null) return;
  due = next;
  const now = frozen ?? real;
  const deltaMs = lastAt ? real - lastAt : gap;
  lastAt = real;
  probe?.frameStart(now, deltaMs);
  // time is never counted in frames: a slow frame moves everything further, never slower
  const dt = frozen !== null ? 0 : Math.min(deltaMs, 100);
  Ticker.system.update(now);
  Ticker.shared.update(now);
  for (let i = 0; i < systems.length; i++) systems[i](dt, now);
  lastly?.();
  if (!renderPaused && !(atRest() && now - drawnAt < REST_MS)) {
    drawnAt = now;
    app.render();
  }
  probe?.frameEnd(performance.now());
  const want = paceFor(now);
  if (want !== fps) {
    fps = want;
    due = real + 1000 / fps;
  }
  // (looked at in every resting frame: a window may close over a screen that already rests)
  if (fps === IDLE_FPS) {
    for (let i = idleWaiters.length - 1; i >= 0; i--) {
      const w = idleWaiters[i];
      if (!w.here()) continue;
      idleWaiters.splice(i, 1); // frame-ok: once a waiter
      w.go();
    }
  }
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
  // any touch, drag, wheel or key: the full pace in the same frame. A finger on the page also means that the page is seen: a
  // Telegram that said «deactivated» and never «activated» would leave the picture standing
  const opts = { passive: true, capture: true };
  const touched = (): void => {
    if (!document.hidden) wake();
    stir();
  };
  for (const ev of ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"]) addEventListener(ev, touched, opts);
  addEventListener("pointerdown", (e) => void fingers.add(e.pointerId), opts);
  const lifted = (e: PointerEvent): void => {
    fingers.delete(e.pointerId);
    stirredAt = performance.now();
  };
  addEventListener("pointerup", lifted, opts);
  addEventListener("pointercancel", lifted, opts);
}

/** The app went to the background or a scene covers everything: no frames at all. */
export function sleep(): void {
  if (sleeping) return;
  sleeping = true;
  fingers.clear(); // whatever lifts meanwhile, the page may not hear of it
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
  if (!v) stir();
}
/** While `still` says so, the picture on the screen is the one to draw again: the systems keep their clocks, the GPU rests
 *  (but for a few frames a second, so nothing can stay unseen). null: every frame is drawn. */
export function setRest(still: (() => boolean) | null): void {
  resting = still;
  stir();
}
/** A window is on the screen (from its first frame to its last): the picture is drawn although the scene under it stands. The scene's
 *  own check (setRest) knows nothing of the window: «КАК ИГРАТЬ» of «Сапёр» was drawn 4 times a second from the middle of its rise
 *  on, while every frame's work took 2 ms (2026-12-22). Returns the release: the picture without the window is drawn at once. */
export function keepDrawn(): () => void {
  windows++;
  stir();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    windows--;
    drawnAt = 0;
  };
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
