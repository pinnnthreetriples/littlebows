// «Барабаны» against the server: a spin and one whose answer was lost, what waits for the player, the way in and the return to the app. What he
// answers to a prize is in answers.ts. The numbers and the requests are kept by services/game.
import { PREVIEW_COLS } from "../../design/parts/reels";
import { ApiError, call, isUndecided, type Play, type ServerReels } from "../api";
import { askReels, onReturn, reelsHold, reelsLost, reelsTold, refresh, netBack, streakGift, unseenStreak } from "../game";
import { REELS_START } from "./demo";
import { activeCaught, caughtNow, keepCaught, type Caught } from "./gears";
import { asks, fits, playOf, prizesOf, type ReelsPlay, type ReelsPrize } from "./map";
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
/** how often this page has asked the server to change something here: a list asked before that is older than what the page knows */
let deeds = 0;
export const acted = (): void => void deeds++;
/** how many spins at least until the gears may come again, by the server's last word (null: it has not said, or they are switched off) */
let soon: number | null = null;
export const gearsNext = (): number | null => soon;

/** he stands before the reels: asked what waits (`waiting`), not gone since (`left`) */
let inside = false;
/** the spin found while he stands there: its win is in none of his numbers until the reels show it, or he goes */
let held: number | null = null;

function waitOf(p: Play, ours: boolean): Wait {
  const show = playOf(p);
  return { id: p.play_id, show, play: p, until: until(show), ours };
}
function hand(w: Wait): ReelsPlay {
  shown = w;
  drop(w.id);
  // the reels do not go to one whose time is over
  if (!w.show.lapsed) grid = w.show.grid;
  return w.show;
}

// ---- a spin ----
/** the server lets two spins in half a second through one by one: a quick row is asked again */
const PACE = { more: 2, ms: 1000 };
/** the round that the request on its way names: a lost one is sent again as it was, whatever was caught since */
let named: number | null = null;
async function ask(): Promise<Play> {
  if (!reelsLost()) named = activeCaught()?.round ?? null;
  for (let n = 0; ; n++) {
    try {
      const p = await askReels(activeCaught(), fits), { gears } = p.reels!, mine = caughtNow();
      // not after every answer: that of a lost spin may be older than the gears that wait
      if (mine && mine.round === named && typeof gears?.used === "number") {
        answer(mine.round);
        keepCaught(null);
      }
      soon = gears?.next ?? null;
      told.add(p.play_id);
      return p;
    } catch (e) {
      if (codeOf(e) !== "too_often" || n >= PACE.more) throw e;
      await pause(PACE.ms);
    } finally {
      acted();
    }
  }
}
/** one request at a time: a press while a lost spin is being asked again gets that one */
let asked: Promise<Play> | null = null;
const asking = (): Promise<Play> => (asked ??= ask().finally(() => (asked = null)));
/** the searches of a lost spin: a press, or a new search, ends the one before */
let searches = 0;

export async function spin(): Promise<ReelsPlay> {
  const visit = visits;
  searches++;
  tellAll();
  try {
    const p = await asking(), w = waitOf(p, true);
    if (visit === visits) {
      showPeeks(p.reels?.tease_peeks ?? []);
      hand(w);
      reelsHold(w.show.stars, p.won_tries);
      if (w.show.other) void refresh().catch(quiet);
      return w.show;
    }
    // he has left and is back: the reels before him take it when they rest, and those he left have nothing to pay and nothing to put away
    found(w);
    return { ...w.show, lines: [], stars: 0, video: false, videos: 0, sale: 0, tries: 0, coupon: 0, catch: false, kind: "empty", amount: 0, late: false };
  } catch (e) {
    if (reelsLost()) void find();
    else await refused(codeOf(e));
    throw e;
  }
}
/** It waits for the reels to rest. On the home the numbers have all of it; before the reels they would tell of the win ahead of them. */
function found(w: Wait): void {
  drop(w.id);
  const wait = w.id !== shown?.id;
  if (wait) put(w);
  if (inside && wait) {
    held = w.id;
    return reelsHold(w.show.stars, w.play?.won_tries ?? 0);
  }
  reelsHold(0, 0);
  reelsTold(0, true);
}
function tellAll(): void {
  held = null;
  reelsTold(Infinity, true);
}
/** He has gone from the reels. */
export function left(): void {
  inside = false;
  if (held !== null) tellAll();
}
/** Nothing was spent. What the page believed is read anew before the player is told. */
async function refused(code: string | undefined): Promise<void> {
  if (code === "busy" || code === "too_often") return;
  const gone = code === "gears_gone", paused = code === "gears_paused";
  const mine = caughtNow();
  if (gone && mine?.round === named) keepCaught(null);
  else if (paused && mine?.round === named) keepCaught({ round: mine.round, caught: mine.caught, paused: true });
  await Promise.all([refresh().catch(quiet), (gone || paused) && list().catch(quiet)]);
}
/** The player's last spin, once the server is back. The numbers are not read on the way: they would show the stars of the lost spin before the reels do. */
async function lastSpin(stop: () => boolean): Promise<string | null | undefined> {
  while (!stop())
    try {
      return (await call<ServerReels>("/api/reels")).last;
    } catch (e) {
      if (!isUndecided(e)) throw e;
      await netBack();
    }
}
/** The answer of a spin was lost. Once the server is back it says which spin of the player was the last it has made. If it is this one, the same request
 *  brings it for no more ticket. Else nothing is asked, for it would take one: the next press sends the same request. */
async function find(): Promise<void> {
  const id = reelsLost(), mine = ++searches, over = (): boolean => searches !== mine || !id || reelsLost() !== id;
  for (let n = 0; n < FIND.times; n++) {
    if (n) await pause(FIND.ms);
    try {
      const last = await lastSpin(over);
      if (over()) return;
      // the server has never seen it: the numbers are as they were, or another device has changed them
      if (last !== id) return void (await refresh().catch(quiet));
      const w = waitOf(await asking(), true);
      if (searches === mine) found({ ...w, show: { ...w.show, found: true } });
      return;
    } catch (e) {
      if (!isUndecided(e)) return refused(codeOf(e));
    }
  }
}
/** so many times in a row; then again at the way in and at the return to the app */
const FIND = { times: 5, ms: 3000 };

// ---- what waits ----
let reading: Promise<{ open: boolean; plays: Play[] }> | null = null;
/** Reads what the server keeps for the player. */
export const list = (): NonNullable<typeof reading> => (reading ??= read().finally(() => (reading = null)));
/** what can be won, by the server's last word (a closed game says nothing of it) */
let table: ReelsPrize[] = [];
export const prizes = (): readonly ReelsPrize[] => table;
/** blurred preview addresses for the reels' near-miss video flip (empty when video previews are off) */
let peeks: string[] = [];
let notifyPeeks: ((urls: readonly string[]) => void) | null = null;
function showPeeks(urls: string[]): void {
  peeks = urls.slice(0, PREVIEW_COLS);
  notifyPeeks?.(peeks);
}
/** The first list may arrive after entry. Later lists can withdraw the previous previews. */
export function watchPeeks(show: (urls: readonly string[]) => void): () => void {
  notifyPeeks = show;
  show(peeks);
  return () => { if (notifyPeeks === show) notifyPeeks = null; };
}
/** a list that the page's own deeds have overtaken is asked for anew, but he may spin faster than the lists come */
const READS = 3;
async function read(): Promise<{ open: boolean; plays: Play[] }> {
  let r: ServerReels, at: number, n = 0;
  do {
    at = deeds;
    r = await call<ServerReels>("/api/reels");
  } while (at !== deeds && ++n < READS);
  const old = at !== deeds;
  if (r.prizes.length) table = prizesOf(r.prizes);
  if (!old) {
    // Older servers can still send a fourth sheet. Discard it before any image is loaded.
    showPeeks(r.tease_peeks ?? []);
  }
  const all = r.waits.flatMap((p) => {
    try {
      fits(p);
      return p.play_id === shown?.id ? [] : [waitOf(p, false)];
    } catch {
      return []; // a prize this page cannot show goes to the chat by itself
    }
  }).filter((w) => asks(w.show));
  if (r.open) {
    const got = caughtNow();
    if (!old) {
      if (got && got.round !== r.gears?.round) keepCaught(null);
      else if (got && r.gears && !!got.paused !== !!r.gears.paused) {
        keepCaught(r.gears.paused ? { round: got.round, caught: got.caught, paused: true } : { round: got.round, caught: got.caught });
      }
    }
    if (!caughtNow() && r.gears && !r.gears.paused && r.gears.round !== shown?.id) all.push(gearsOf(r.gears.round));
  }
  if (!old) soon = r.gears_next ?? null;
  fill(all, old);
  r.waits.forEach(tell);
  return { open: r.open, plays: r.waits };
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
  inside = true;
  if (held === null) reelsTold(Infinity, true);
  return first()?.show ?? null;
}
/** What the reels stand on has waited for his answer longer than the server keeps it. */
export const over = (): boolean => !!shown && shown.until < Date.now();
/** The reels take it, or the player has left `show` before he saw it. */
export function keep(show: ReelsPlay | null): void {
  if (show) {
    // it may be on the reels again by then, as another show of the same spin: those he left take nothing from these
    if (shown?.id !== show.play || shown?.show.grid !== show.grid) return;
    put({ ...shown!, show, ours: false });
    shown = null;
    return;
  }
  const w = first();
  if (!w) return;
  hand(w);
  if (held === w.id) held = null;
  else if (w.ours) reelsHold(w.show.stars, w.play?.won_tries ?? 0);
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
  peeks = [];
  shown = null;
  tellAll();
  return closed(await Promise.race([look().catch(quiet), pause(PATIENCE_MS)]));
}
/** A lost spin comes before the list: that names a part of what it won (its gears alone), its own answer brings it whole. */
async function look(): ReturnType<typeof list> {
  if (reelsLost()) await find();
  return list();
}
function closed(r: { open: boolean } | void): "in" | "off" {
  if (!r || r.open || first()) return "in";
  void refresh().catch(quiet); // the numbers; the home builds its cards anew by them
  return "off";
}
/** The app is in front of the player again: another device may have spent, chosen or won meanwhile. Not while a spin is asked or shown (`busy`). */
export async function back(busy: () => boolean): Promise<"in" | "off"> {
  if (busy()) return "in";
  if (!reelsLost()) await onReturn(busy);
  if (busy()) return "in";
  const r = await look().catch(quiet);
  return busy() ? "in" : closed(r);
}
