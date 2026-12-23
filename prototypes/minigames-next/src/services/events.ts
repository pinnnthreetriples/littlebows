// What players do, for the owner's numbers (PostHog, through our server: webapp/events.py takes only its own list of
// events and words, names nobody and sends them on). Only in the bot's build, only in Telegram (not on a site session,
// not in the demo), and only when the server takes them (/api/state `events`): until it says so they wait here (a few),
// and a «no» drops them. They go in batches: every FLUSH_MS, when the page hides, when a batch is full. Nothing runs per
// frame, except the frame look of a sampled session (perf_summary) for one spin.
import type { Application, Container, FederatedPointerEvent } from "pixi.js";
import { tg, inClient } from "../core/telegram";
import { watchFrames } from "../core/telemetry";
import { current } from "../core/quality";
import { DEMO, apiUrl } from "./api";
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
const SCENES = new Set(["home", "wheel", "profile", "staking", "room", "sapper", "samples"]);

const able = BOT && !DEMO && inClient();
// the bot build's own checks pick the sample (they set the flag before the page loads)
const sampled = able && ((globalThis as { __lbSample?: unknown }).__lbSample === true || Math.random() < SAMPLE);
const queue: { name: string; props: Record<string, Value>; at: number }[] = [];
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
let here = "boot";
const begun: Partial<Record<Game, { at: number; play?: number }>> = {};
let frames: (() => { p95: number; frames: number }) | null = null;
let framesDone = !sampled;

export const ms = (): number => Math.round(performance.now());
export const platform = (): string => (PLATFORMS.has(tg?.platform ?? "") ? tg!.platform : "unknown");
const took = (since: number): number => Math.min(MAX_MS, Math.round(performance.now() - since));

/** the screen the player is on: what a purchase was asked for from */
export const whereNow = (): string => here;
/** which build this page is: the hash in its main file's name */
export const build = (): string => /-([\w-]{8})\.js/.exec(import.meta.url)?.[1] ?? "";

export function track(name: string, props: Record<string, Value> = {}): void {
  if (!able || muted || taken === false || queue.length >= KEEP) return;
  queue.push({ name, props, at: performance.now() });
  if (taken && queue.length >= BATCH) flush();
}

/** The server's answer (/api/state `events`): the first «yes» starts the sending, a «no» drops what waited. */
export function setEventsTaken(on: boolean): void {
  if (!able || taken !== null) return;
  taken = on;
  if (!on) {
    queue.length = 0;
    return;
  }
  setInterval(flush, FLUSH_MS);
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  addEventListener("pagehide", flush);
  // a lost drawing context came back (core/app.ts): the one that is never back is sent by gpuGone
  addEventListener("lb:contextrestored", () => track("webgl_context_lost", { scene: here, restored: true }));
  flush();
}

export function flush(): void {
  if (!taken) return;
  const now = performance.now();
  while (queue.length) {
    // what waited longer than the server dates (a phone asleep with the page open) is dropped, not dated «now»
    const events = queue.splice(0, BATCH).filter((e) => now - e.at <= MAX_MS).map((e) => ({ name: e.name, props: e.props, ago: Math.round(now - e.at) }));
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
export function sceneViewed(scene: string): void {
  if (!SCENES.has(scene) || scene === here) return;
  track("scene_view", { scene, from: here });
  here = scene;
}

/** The drawing context is gone for good: the page starts over, this goes first. */
export function gpuGone(): void {
  track("webgl_context_lost", { scene: here, restored: false });
  flush();
}

const numbered = (play?: number): { play?: number } => (play ? { play } : {});
/** A play the server took (not the practice; `play`: its number there): its clock starts; a sampled session looks at the frames of its first spin. */
export function gameStarted(game: Game, paid: boolean, play?: number): void {
  // the one before never finished (a spin that failed after the server took it): it was left
  gameLeft(game);
  begun[game] = { at: performance.now(), play };
  track("game_start", { game, paid, ...numbered(play) });
  if (game === "wheel" && !framesDone) {
    framesDone = true;
    frames = watchFrames();
  }
}

export function gameEnded(game: Game, prize: string): void {
  const was = begun[game];
  if (!was) return;
  delete begun[game];
  track("game_finish", { game, ms: took(was.at), prize, ...numbered(was.play) });
  if (game === "wheel" && frames) {
    const f = frames();
    frames = null;
    const fps = f.p95 > 0 ? 1000 / f.p95 : 0;
    const bucket = fps < 20 ? "lt20" : fps < 30 ? "20_30" : fps < 45 ? "30_45" : fps < 55 ? "45_55" : "55_up";
    if (f.frames) track("perf_summary", { scene: "wheel", quality: current(), fps_p95: bucket, frames: f.frames });
  }
}

/** «Сапёр»: the hats opened, in order («481»: places 0…8), of the server's play; `done`: the last one was among them. The
 *  server keeps the longest story of a play, so it may be told twice (the page hidden, then the end). */
export function hatsOpened(hats: string, play: number | undefined, done: boolean): void {
  if (hats && play !== undefined) track("sapper_round", { hats, play, done });
}

const shortAt: Record<string, number> = {};
/** «не хватает» opened: what is missing, how many of it and on which screen (the same one again at once counts once). */
export function shortOpened(what: "stars" | "tries" | "keys", need: number): void {
  const now = performance.now();
  if (now - (shortAt[what] ?? -Infinity) < SHORT_GAP_MS) return;
  shortAt[what] = now;
  track("short_open", { what, need, scene: here });
}

/** A shop of the game opened: the stars' or the tries'. */
export const shopOpened = (what: "stars" | "tries"): void => track("shop_open", { what, scene: here });

/** A play begun and left unfinished (the player went away from it). */
export function gameLeft(game: Game): void {
  const was = begun[game];
  if (!was) return;
  delete begun[game];
  track("game_abort", { game, ms: took(was.at), ...numbered(was.play) });
  // the frames of a spin that never landed are not its summary
  if (game === "wheel" && frames) {
    frames();
    frames = null;
  }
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
  if (!sampled) return;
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
