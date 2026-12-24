// «Барабаны» against the server: a spin and one whose answer was lost, what waits for the player, the way in and the return to the app. What he
// answers to a prize is in answers.ts. The numbers and the requests are kept by services/game.
import { ApiError, call, isUndecided, type Play, type ServerReels } from "../api";
import { askReels, onReturn, reelsHold, reelsLost, reelsTold, refresh, streakGift, unseenStreak, untilBack } from "../game";
import { REELS_START } from "./demo";
import { caughtNow, keepCaught, type Caught } from "./gears";
import { fits, playOf, type ReelsPlay } from "./map";
import { answer, drop, fill, first, put, until, type Wait } from "./queue";

const quiet = (): undefined => undefined;
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const codeOf = (e: unknown): string | undefined => (e instanceof ApiError ? e.code : undefined);

/** the player's ways into the reels on this page */
let visits = 0;
/** what the reels show or have shown last; null: the player has just come */
let shown: Wait | null = null;
export const onReels = (): Wait | null => shown;
/** what the reels stand on: the gears that wait come up over it */
let grid: ReelsPlay["grid"] = REELS_START;
/** the spins whose daily gift the home was told of */
const told = new Set<number>();

function waitOf(p: Play, ours: boolean): Wait {
  const show = playOf(p);
  return { id: p.play_id, show, play: p, until: until(show), ours };
}
function hand(w: Wait): ReelsPlay {
  shown = w;
  drop(w.id);
  grid = w.show.grid;
  return w.show;
}

// ---- a spin ----
/** the server lets two spins in half a second through one by one: a quick row is asked again */
const PACE = { more: 2, ms: 1000 };
async function ask(): Promise<Play> {
  for (let n = 0; ; n++) {
    try {
      const gears = caughtNow(), p = await askReels(gears, fits);
      if (gears) keepCaught(null);
      told.add(p.play_id);
      return p;
    } catch (e) {
      if (codeOf(e) !== "too_often" || n >= PACE.more) throw e;
      await pause(PACE.ms);
    }
  }
}
/** one request at a time: a press while a lost spin is being asked again gets that one */
let asked: Promise<Play> | null = null;
const asking = (): Promise<Play> => (asked ??= ask().finally(() => (asked = null)));
/** the presses: the search of a lost spin ends with the next one */
let presses = 0;

export async function spin(): Promise<ReelsPlay> {
  const visit = visits;
  presses++;
  reelsTold(Infinity, true);
  try {
    const p = await asking(), w = waitOf(p, true);
    if (visit === visits) {
      hand(w);
      reelsHold(w.show.stars, p.won_tries);
    } else {
      // he has left and is back: the reels he left are not those before him, which take it when they rest
      put(w);
      reelsTold(0, true);
    }
    return w.show;
  } catch (e) {
    if (reelsLost()) void find();
    else await refused(codeOf(e));
    throw e;
  }
}
/** Nothing was spent. What the page believed is read anew before the player is told. */
async function refused(code: string | undefined): Promise<void> {
  if (code === "busy" || code === "too_often") return;
  if (code === "gears_gone") {
    keepCaught(null);
    await list().catch(quiet);
  } else await refresh().catch(quiet);
}
/** The answer of a spin was lost. As soon as the server is back it says whether it had taken the ticket: then the same request brings the spin,
 *  and it waits for the reels to rest. Else nothing is asked: the next press sends the same request. */
async function find(): Promise<void> {
  const mine = presses, over = (): boolean => presses !== mine || !reelsLost();
  for (let n = 0; n < FIND.times; n++) {
    if (!(await untilBack(over))) return;
    // it may have won tries in place of its own: then the server's list or its gears tell of it
    if (reelsLost() !== "made" && !(await list().catch(quiet))?.news) return;
    if (over()) return;
    try {
      const w = waitOf(await asking(), true);
      if (presses !== mine) return;
      drop(w.id);
      put(w);
      return reelsTold(0, true);
    } catch (e) {
      if (!isUndecided(e)) return refused(codeOf(e));
    }
    await pause(FIND.ms);
  }
}
/** so many times in a row; then again at the way in and at the return to the app */
const FIND = { times: 5, ms: 3000 };

// ---- what waits ----
let reading: Promise<{ open: boolean; plays: Play[]; news: boolean }> | null = null;
/** Reads what the server keeps for the player. `news`: it named something this page did not know of. */
export const list = (): NonNullable<typeof reading> => (reading ??= read().finally(() => (reading = null)));
async function read(): Promise<{ open: boolean; plays: Play[]; news: boolean }> {
  const r = await call<ServerReels>("/api/reels");
  const all = r.waits.flatMap((p) => {
    try {
      fits(p);
      return p.play_id === shown?.id ? [] : [waitOf(p, false)];
    } catch {
      return []; // a prize this page cannot show goes to the chat by itself
    }
  }).filter((w) => w.show.video || w.show.sale);
  if (r.open) {
    const got = caughtNow();
    if (got && got.round !== r.gears?.round) keepCaught(null);
    else if (!got && r.gears && r.gears.round !== shown?.id) all.push(gearsOf(r.gears.round));
  }
  const news = fill(all);
  r.waits.forEach(tell);
  return { open: r.open, plays: r.waits, news };
}
/** the gears alone: the reels stay as they are, and the gears come */
const gearsOf = (round: number): Wait => ({ id: round, show: { grid, lines: [], stars: 0, video: false, sale: 0, catch: true, play: round, kind: "empty", amount: 0 }, play: null, until: Infinity, ours: false });
/** The daily gift that came with a spin the player did not see to the end: the home tells of it, once. */
function tell(p: Play): void {
  if (told.has(p.play_id) || streakGift()) return;
  told.add(p.play_id);
  unseenStreak(p);
}
/** What waits now (asked every frame while the reels rest: by then all of the last win has been seen). */
export function waiting(): ReelsPlay | null {
  reelsTold(Infinity, true);
  return first()?.show ?? null;
}
/** The reels take it, or the player has left `show` before he saw it. */
export function keep(show: ReelsPlay | null): void {
  if (show) {
    if (shown?.id !== show.play) return;
    put({ ...shown!, show, ours: false });
    shown = null;
    return;
  }
  const w = first();
  if (!w) return;
  hand(w);
  if (w.ours) reelsHold(w.show.stars, w.play?.won_tries ?? 0);
}

// ---- the gears ----
/** `n` of them were caught; none too: the round is over. */
export function caught(n: number): void {
  if (!shown) return;
  const c: Caught = { round: shown.id, caught: n };
  answer(shown.id);
  keepCaught(c);
}

// ---- the way in, the return ----
/** the way in does not wait longer for the server; what it says later comes to the reels all the same */
const PATIENCE_MS = 4000;
/** «off»: the reels are closed to this player and nothing waits for him there. */
export async function enter(): Promise<"in" | "off"> {
  visits++;
  shown = null;
  reelsTold(Infinity, true);
  if (reelsLost()) void find();
  return closed(await Promise.race([list().catch(quiet), pause(PATIENCE_MS)]));
}
function closed(r: { open: boolean } | void): "in" | "off" {
  if (!r || r.open || first()) return "in";
  void refresh().catch(quiet); // the home's card
  return "off";
}
/** The app is in front of the player again: another device may have spent, chosen or won meanwhile. Not while a spin is asked or shown (`busy`). */
export async function back(busy: () => boolean): Promise<"in" | "off"> {
  if (busy()) return "in";
  if (reelsLost()) void find();
  else await onReturn(busy);
  if (busy()) return "in";
  const r = await list().catch(quiet);
  return busy() ? "in" : closed(r);
}
