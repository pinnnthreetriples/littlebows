// What players do, for the owner's numbers (PostHog, through our server: webapp/events.py takes only its own list of
// events and words, names nobody and sends them on). Only in the bot's build, only in Telegram (not on a site session,
// not in the demo), and only when the server takes them (/api/state `events`): until it says so they wait here (a few),
// and a «no» drops them. They go in batches: every FLUSH_MS, when the page hides, when a batch is full. Nothing runs per
// frame, except the frame look of a sampled session (perf_summary) on its first visit to every screen.
import type { Application, Container, FederatedPointerEvent } from "pixi.js";
import { tg, inClient } from "../core/telegram";
import { watchFrames, type FrameLook } from "../core/telemetry";
import { current } from "../core/quality";
import { DEMO, apiUrl } from "./api";
import { renewed } from "./reload";
import { authorization } from "./session";

type Value = string | number | boolean;
export type Game = "wheel" | "sapper" | "room";

const BOT = import.meta.env.MODE === "bot";
const FLUSH_MS = 15_000;
/** the server takes 25 a batch; a full batch goes at once */
const BATCH = 20;
/** kept at most while the server has not answered or the network is down: the rest of a burst is dropped */
const KEEP = 60;
/** dead taps and the frame look: one session in ten */
const SAMPLE = 0.1;
/** a tap: the finger moved less than this (px) and was up within TAP_MS */
const TAP_PX = 12;
const TAP_MS = 500;
/** dead taps a session sends at most */
const DEAD_MAX = 20;
/** the server dates an event by its age up to 10 minutes and plays up to 10 minutes long (webapp/events.py) */
const MAX_MS = 600_000;
/** the same «не хватает» again within this long is the same moment (taps on a door without a key), ms */
const SHORT_GAP_MS = 3000;
/** Telegram's platforms the server knows; another is sent as "unknown" */
const PLATFORMS = new Set(["android", "ios", "tdesktop", "macos", "weba", "webk", "web", "unigram"]);
/** the scenes the server knows (webapp/events.py SCENE); another one is not sent */
const SCENES = new Set(["home", "wheel", "profile", "staking", "room", "sapper", "reels"]);

const able = (): boolean => BOT && !DEMO && inClient();
// the bot build's own checks pick the sample (they set the flag before the page loads)
const sampled = BOT && !DEMO && ((globalThis as { __lbSample?: unknown }).__lbSample === true || Math.random() < SAMPLE);
const queue: { name: string; props: Record<string, Value>; at: number; started?: number }[] = [];
let taken: boolean | null = null;
/** the owner looks at the screens as somebody else (services/game.ts, his practice): nothing of it is a player's, nor is his start
 *  with the practice on (what waits for the server's «yes» is dropped; what he did before it goes) */
let muted = false;
export function muteEvents(on: boolean): void {
  muted = on;
  if (!on) return;
  flush();
  queue.length = 0;
}
/** the page started over by itself for a new build (services/reload.ts): not an opening of the player's, who stays on the home */
const OPENING = new Set(["page_open", "assets_ready", "game_ready", "game_shown"]);
let here = renewed ? "home" : "boot";
const begun: Partial<Record<Game, number>> = {};
/** the screen whose frames a sampled session looks at now, and the ones it has told of: each once, the wheel by its first spin */
let look: { scene: string; stop: () => FrameLook } | null = null;
const told = new Set<string>();
/** a shorter look tells nothing of a screen (a scene passed through), ms. Not a count of frames: that dropped the slowest phones (CI 2026-12-25) */
const LOOK_MIN_MS = 500;
function lookAt(scene: string): void {
  lookEnds(false);
  const stop = sampled && !told.has(scene) ? watchFrames() : null;
  if (stop) look = { scene, stop };
}
function lookEnds(tell = true): void {
  if (!look) return;
  const { scene, stop } = look, f = stop();
  look = null;
  if (!tell || f.ms < LOOK_MIN_MS) return;
  told.add(scene);
  const fps = f.p95 > 0 ? 1000 / f.p95 : 0;
  const bucket = fps < 20 ? "lt20" : fps < 30 ? "20_30" : fps < 45 ? "30_45" : fps < 55 ? "45_55" : "55_up";
  track("perf_summary", { scene, quality: current(), fps_p95: bucket, frames: f.frames, over_18: f.over18, over_50: f.over50 });
}

export const ms = (): number => Math.round(performance.now());
export const platform = (): string => (PLATFORMS.has(tg?.platform ?? "") ? tg!.platform : "unknown");
export const took = (since: number): number => Math.min(MAX_MS, Math.round(performance.now() - since));

/** A summary can be dated at the start of what it counts. Its queue lifetime still starts now. */
export function track(name: string, props: Record<string, Value> = {}, started?: number): void {
  if (!able() || muted || taken === false || queue.length >= KEEP || (renewed && OPENING.has(name))) return;
  queue.push({ name, props, at: performance.now(), started });
  if (taken && queue.length >= BATCH) flush();
}

/** The server's answer (/api/state `events`): the first «yes» starts the sending, a «no» drops what waited. */
export function setEventsTaken(on: boolean): void {
  if (!able() || taken !== null) return;
  taken = on;
  if (!on) {
    queue.length = 0;
    return;
  }
  setInterval(flush, FLUSH_MS);
  const leaves = (): void => {
    // (not a spin's: it goes on when he is back)
    if (look?.scene !== "wheel") lookEnds();
    flush();
  };
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && leaves());
  addEventListener("pagehide", leaves);
  // a lost drawing context came back (core/app.ts): the one that is never back is sent by gpuGone
  addEventListener("lb:contextrestored", () => track("webgl_context_lost", { scene: here, restored: true }));
  flush();
}

export function flush(): void {
  if (!taken) return;
  const now = performance.now();
  while (queue.length) {
    // what waited longer than the server dates (a phone asleep with the page open) is dropped, not dated «now»
    const events = queue.splice(0, BATCH).filter((e) => now - e.at <= MAX_MS).map((e) => ({ name: e.name, props: e.props, ago: Math.min(MAX_MS, Math.round(now - (e.started ?? e.at))) }));
    if (!events.length) continue;
    // keepalive: a batch sent as the page closes still arrives
    void fetch(apiUrl("/api/events"), {
      method: "POST", keepalive: true,
      headers: { Authorization: authorization(), "Content-Type": "application/json" },
      body: JSON.stringify({ events }),
    }).catch(() => undefined);
  }
}

/** A scene came on screen (core/nav.ts; the home's wheel game, which is the home's own mode). */
/** The scene on screen, by its word in the analytics. */
export const sceneNow = (): string => here;
export function sceneViewed(scene: string): void {
  if (!SCENES.has(scene) || scene === here) return;
  track("scene_view", { scene, from: here });
  here = scene;
  // the wheel is looked at while it spins (gameStarted)
  lookEnds(look?.scene !== "wheel");
  if (scene !== "wheel") lookAt(scene);
}

/** The drawing context is gone for good: the page starts over, this goes first. */
export function gpuGone(): void {
  track("webgl_context_lost", { scene: here, restored: false });
  flush();
}

/** A play the server took (not the practice): its clock starts; a sampled session looks at the frames of its first spin. */
export function gameStarted(game: Game, paid: boolean): void {
  // the one before never finished (a spin that failed after the server took it): it was left
  gameLeft(game);
  begun[game] = performance.now();
  track("game_start", { game, paid });
  if (game === "wheel") lookAt(game);
}

export function gameEnded(game: Game, prize: string): void {
  const at = begun[game];
  if (at === undefined) return;
  delete begun[game];
  track("game_finish", { game, ms: took(at), prize });
  if (look?.scene === game && game === "wheel") lookEnds();
}

const OPENED = "lbOpened";
/** The loading screen has left: this long the player waited in all (`game_ready` comes before its ending). `first`: this phone had not opened
 *  the game before, so nothing of it was kept. */
export function gameShown(): void {
  let first = false;
  try {
    first = localStorage.getItem(OPENED) === null;
    localStorage.setItem(OPENED, "1");
  } catch {
    // a browser without a store: not known to be the first
  }
  track("game_shown", { ms: ms(), first, quality: current(), platform: platform() });
}

const shortAt: Record<string, number> = {};
/** «не хватает» opened: what is missing and how many of it (the same one again at once counts once). */
export function shortOpened(what: "stars" | "tries" | "keys", need: number): void {
  const now = performance.now();
  if (now - (shortAt[what] ?? -Infinity) < SHORT_GAP_MS) return;
  shortAt[what] = now;
  track("short_open", { what, need });
}

/** A play begun and left unfinished (the player went away from it). */
export function gameLeft(game: Game): void {
  const at = begun[game];
  if (at === undefined) return;
  delete begun[game];
  track("game_abort", { game, ms: took(at) });
  // the frames of a spin that never landed are not its summary
  if (look?.scene === "wheel" && game === "wheel") lookEnds(false);
}

const inert = new Map<Container, (x: number, y: number) => boolean>();
/** A surface that takes every finger but does nothing with a tap where and while `when` holds (the home's pad for the wheel's swipe,
 *  outside the game): a tap on it then counts as one on nothing. */
export function inertWhen(c: Container, when: (x: number, y: number) => boolean): void {
  inert.set(c, when);
}

/** A sampled session: a tap on nothing that answers (where the player expected a button), as % of the screen. Pixi's
 *  boundary reports every pointer event, the ones that hit nothing too (target null or the stage); a drag is not a tap. */
export function watchTaps(app: Application): void {
  if (!sampled || !able()) return;
  let armed = false, id = 0, x = 0, y = 0, at = 0, left = DEAD_MAX;
  const d = app.renderer.events.rootBoundary.dispatch;
  d.on("pointerdown", (e: FederatedPointerEvent) => {
    const t = e.target as Container | null;
    armed = !t || t === app.stage || inert.get(t)?.(e.global.x, e.global.y) === true;
    id = e.pointerId;
    x = e.global.x;
    y = e.global.y;
    at = performance.now();
  });
  d.on("pointerup", (e: FederatedPointerEvent) => {
    if (!armed || !left || e.pointerId !== id) return;
    const still = Math.abs(e.global.x - x) + Math.abs(e.global.y - y) < TAP_PX && performance.now() - at < TAP_MS;
    if (still) {
      left--;
      const s = app.screen;
      track("dead_tap", { scene: here, x: Math.round((x / s.width) * 100), y: Math.round((y / s.height) * 100) });
    }
    armed = false;
  });
}
