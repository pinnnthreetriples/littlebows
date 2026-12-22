// «Барабаны» and the server: whether the reels are open to this player, and one spin of them. The server decides what comes; its part is
// not here yet, so the reels are open in the demo alone and seven written results come one after another.
import type { Sym } from "../design/parts/reels";
import { ApiError, DEMO, dev } from "./api";
import { demoKeys, demoTry, getWallet, moveOut, videoUnit } from "./game";

/** `path`: the line's row (from the top) on each reel; `n`: how many of its symbols from the left are alike */
export interface ReelsLine { path: readonly number[]; n: number }
/** What one spin shows: four rows of four, its lines, and what it gave (stars, else a video, else a discount in percent). */
export interface ReelsPlay { grid: readonly (readonly Sym[])[]; lines: readonly ReelsLine[]; stars: number; video: boolean; sale: number }

export const reelsOpen = (): boolean => DEMO;

const rows = (...r: string[]): Sym[][] => r.map((x) => x.split(" ") as Sym[]);
const line = (path: string, n: number): ReelsLine => ({ path: [...path].map(Number), n });
const NONE = { stars: 0, video: false, sale: 0 };
/** what stands on the reels before the first spin */
export const REELS_START = rows("rose fan bird key", "seven bird gram masks", "horse key rose bird", "fan masks seven gram");
const SHOWS: readonly ReelsPlay[] = [
  { ...NONE, grid: rows("fan bird bird seven", "bird key rose bird", "horse masks gram key", "rose seven fan masks"), stars: 250, lines: [line("1001", 4)] },
  { ...NONE, grid: rows("gram bird key rose", "seven gram horse fan", "fan rose gram bird", "key horse seven masks"), video: true, lines: [line("0123", 3)] },
  { ...NONE, grid: rows("key bird rose horse", "masks rose seven gram", "fan horse key bird", "gram fan fan seven"), sale: 20, lines: [line("2332", 3)] },
  { ...NONE, grid: rows("key bird fan rose", "masks horse key horse", "horse gram horse masks", "bird rose seven key"), stars: 50, lines: [line("2121", 4)] },
  { ...NONE, grid: rows("key bird fan horse", "masks rose seven gram", "bird fan key rose", "gram horse masks seven"), lines: [] },
  { ...NONE, grid: rows("bird rose key fan", "seven seven seven seven", "seven seven seven seven", "masks gram horse bird"), stars: 5000, lines: [line("1111", 4), line("2222", 4)] },
  { ...NONE, grid: rows("gram seven horse rose", "fan key masks bird", "rose gram fan seven", "bird horse key masks"), lines: [] },
];
const DEMO_VIDEO = 80;
/** `?reels=5` in the demo: the first spin shows the sixth result */
let turn = Number(dev("reels")) || 0;

/** One spin: a try is spent. Throws ApiError no_tries. */
export async function reelsPlay(): Promise<ReelsPlay> {
  if (!demoTry()) throw new ApiError("no tries", "no_tries", 400);
  return SHOWS[turn++ % SHOWS.length];
}
/** The won stars are the player's. */
export const reelsPaid = (stars: number): void => moveOut(stars);
/** The won video was sold for a key. */
export const reelsSold = (): void => demoKeys(getWallet().keys + 1);
/** what a video costs without a discount, stars */
export const reelsVideo = (): number => videoUnit() || DEMO_VIDEO;
/** Videos bought at the won price; false: not enough stars. */
export async function reelsBuy(price: number): Promise<boolean> {
  if (getWallet().stars < price) return false;
  moveOut(-price);
  return true;
}
