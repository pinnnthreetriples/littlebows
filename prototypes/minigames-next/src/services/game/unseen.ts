// Plays whose outcome the player has not seen. The device keeps the last of each game, so a page that was gone can ask how it ended;
// memory keeps those this page is still playing, which are not to be told yet.
import type { Play } from "../api";

const KEY = "lbUnseen";
/** the longest the server holds a win for the player */
const HOLD_MS = 30 * 60_000;
/** the plays this page is still playing, by when they were made */
const mine = new Map<number, number>();
/** «Скидка» plays whose window is up but whose chests have not stood yet: the end of a round does not let them go */
const unstood = new Set<number>();

/** [game, play] as stored; nothing when the storage is off or holds something else */
function stored(): [number, number][] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return Object.entries(all && typeof all === "object" ? all : {}).flatMap(([game, play]): [number, number][] => (typeof play === "number" ? [[Number(game), play]] : []));
  } catch {
    return [];
  }
}
function store(list: [number, number][]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(list)));
  } catch {
    /* storage off: the play is known to this page alone */
  }
}

export function madeUnseen(p: Play): void {
  mine.set(p.play_id, Date.now());
  store([...stored().filter(([game]) => game !== p.game_id), [p.game_id, p.play_id]]);
}
/** Nothing is left to tell of it. */
export const forgetUnseen = (playId: number): void => store(stored().filter(([, play]) => play !== playId));
/** This page plays it no more, and it was not shown: the next look finds it owed. */
export const letGo = (playId: number): void => void (unstood.has(playId) || mine.delete(playId));
/** Its chests are still to stand: this page keeps playing it, and a page after it is told. */
export function awaitChests(playId: number): void {
  unstood.add(playId);
  if (!mine.has(playId)) mine.set(playId, Date.now());
}
export function seenPlay(p: Play): void {
  unstood.delete(p.play_id);
  letGo(p.play_id);
  forgetUnseen(p.play_id);
}
export const underWay = (playId: number): boolean => mine.has(playId);
/** A round may still be going on: the page must not start itself over. */
export const anyUnderWay = (): boolean => [...mine.values()].some((made) => Date.now() - made < HOLD_MS);
/** The stored plays of a page before this one, those of the game `first` first. */
export function leftUnseen(first?: number): number[] {
  return stored().filter(([, play]) => !mine.has(play)).sort(([a], [b]) => Number(b === first) - Number(a === first)).map(([, play]) => play);
}
