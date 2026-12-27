// The sound as the game sees it. The part that plays (src/audio/engine.ts) comes once the home rests; until then, and wherever the
// browser has no Web Audio, every call here does nothing.
import type { Award } from "../audio/mix";
import type { Engine, MusicUnder, Sfx } from "../audio/engine";
import type { Prize } from "../design/catalog";
import { soundLook } from "../design/parts/sound";
import type { SpinSound, SpinState } from "../audio/wheel";

let engine: Engine | null = null;
let place: MusicUnder = "rest", scene = "home", over = "";

/** The player's two switches (screens/profile/sound.ts), kept on the phone. */
export type Part = "music" | "effects";
const OFF = { music: "lbMusicOff", effects: "lbSoundOff" } as const;
const session: Partial<Record<Part, boolean>> = {};
export function soundOn(part: Part): boolean {
  try {
    return session[part] ?? (localStorage.getItem(OFF[part]) !== "1");
  } catch {
    return session[part] ?? true;
  }
}
export function turnSound(part: Part, on: boolean): void {
  try {
    if (on) localStorage.removeItem(OFF[part]);
    else localStorage.setItem(OFF[part], "1");
    delete session[part];
  } catch {
    session[part] = on; // storage blocked: keep the switch and its label in sync
  }
  engine?.turn(part, on);
}

export async function fetchSound(): Promise<void> {
  if (engine) return;
  const { startEngine } = await import("../audio/engine");
  engine ??= startEngine();
  engine?.at(place);
  soundFor(scene);
  soundFor(over, true);
}
/** The player is on his way to a place with sounds of its own (audio/bank.ts), or to what opens over it (`above`; "": it has closed).
 *  Gives back where he was. */
export function soundFor(where: string, above = false): string {
  const was = above ? over : scene;
  if (above) over = where;
  else scene = where;
  engine?.need(where, above);
  return was;
}
/** Plays `name` so that its blow is heard `hitIn` seconds from now. `rate`: higher and shorter over 1. */
export const sfx = (name: Sfx, hitIn = 0, level = 1, rate = 1, side = 0): void => void engine?.play(name, hitIn, level, rate, side);
type Accent = keyof typeof soundLook.accents;
const due: Partial<Record<Accent, number>> = {};
/** Several animation marks can arrive in one frame when a show is skipped. */
export function accent(name: Accent, pitch = 1, pan = 0): void {
  const now = performance.now();
  if (now < (due[name] ?? 0)) return;
  const [sample, level, rate, spacing] = soundLook.accents[name];
  due[name] = now + spacing;
  sfx(sample, 0, level, pitch * rate, pan);
}

export const earliestHit = (): number => engine?.earliest ?? 0;
export const clearAward = (): void => engine?.clearAward();
export const award = (stars = 0, rarity: Award = 0, videos = 0, quick = false): void => engine?.award(stars, rarity, videos, quick);
export const reelBed = () => {
  engine?.clearAward();
  return engine?.reels();
};
/** Puts `name` on a show's timeline: its blow is heard as the show comes to `at`. It is asked for ahead, by its own rise and the phone's
 *  delay; a show made faster by the player keeps it on the picture. */
export function cue(tl: gsap.core.Timeline, name: Sfx, at: number, level = 1, rate = 1, side = 0): void {
  const from = Math.max(0, at - (engine?.lead(name, rate) ?? 0));
  tl.call(() => {
    let speed = 1;
    for (let t: gsap.core.Timeline | null = tl; t; t = t.parent as gsap.core.Timeline | null) speed *= t.timeScale();
    // (by the show's own clock: after a long frame it is past `from` already)
    sfx(name, (at - tl.time()) / speed, level, rate, side);
  }, [], from);
}
/** How loud a prize of a rank is told: the big wins of stars are all of one rank, so their own size tells them apart. */
export const prizeLevel = (p: Prize, tier: number): number =>
  tier === 3 && p.kind === "stars" ? soundLook.win.stars.find(([least]) => p.n >= least)![1] : 1;
/** A won prize's rise; its blow falls on the burst of the window that opens `wait` s from now. */
export const winSound = (p: Prize, wait = 0): void => engine?.win(p, wait);
/** A long sound of a show: `hurryShow` when the player skips the show, `endShow` when it is closed (`again`: a spin comes next). */
export const showSound = (name: Sfx, hitIn: number): void => engine?.show(name, hitIn);
export const hurryShow = (speed: number): void => engine?.hurry(speed);
export const endShow = (again = false): void => engine?.endShow(again);
/** How loud the music stays under what happens now ("rest": nothing does; `wait`: that many seconds from now, unless something else comes
 *  first), and in the place the player has come to (core/nav.ts): a show that plays meanwhile keeps its own. */
export const musicUnder = (what: MusicUnder, wait = 0): void => engine?.under(what, wait);
export const musicAt = (where: MusicUnder): void => engine?.at((place = where));

const SILENT: SpinSound = { step: () => {}, launch: () => {}, slowing: () => {}, stands: () => {}, tap: () => {}, land: () => {} };
/** The sound of one spin (games/wheel/spin.ts). */
export const spinSound = (S: SpinState, n: number, ahead: (s: number) => number): SpinSound => engine?.spin(S, n, ahead) ?? SILENT;
