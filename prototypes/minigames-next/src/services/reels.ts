// «Барабаны» and the server: whether the reels are open to this player, and one spin of them. The server decides what comes; its part is
// not here yet, so the reels are open in the demo alone and the written results come one after another.
import type { Sym } from "../design/parts/reels";
import { ApiError, DEMO, dev } from "./api";
import { demoKeys, demoPay, demoTry, getWallet, moveOut, videoUnit } from "./game";

/** `path`: the line's row (from the top) on each reel; `n`: how many of its symbols from the left are alike */
export interface ReelsLine { path: readonly number[]; n: number }
/** What one spin shows: four rows of four, its lines, and what it gave (stars, else a video, else a discount in percent). */
export interface ReelsPlay { grid: readonly (readonly Sym[])[]; lines: readonly ReelsLine[]; stars: number; video: boolean; sale: number;
  /** the gears jump out after it («Лови шестерёнки») */
  catch?: boolean;
  /** which ticket paid for it and what it cost, stars (for the owner's numbers) */
  ticket?: "free" | "bonus" | "bought"; cost?: number }

export const reelsOpen = (): boolean => DEMO;

const rows = (...r: string[]): Sym[][] => r.map((x) => x.split(" ") as Sym[]);
const line = (path: string, n: number): ReelsLine => ({ path: [...path].map(Number), n });
const NONE = { stars: 0, video: false, sale: 0 };
/** what stands on the reels before the first spin */
export const REELS_START = rows("rose fan bird key", "seven bird gram masks", "horse key rose bird", "fan masks seven gram");
const SHOWS: readonly ReelsPlay[] = [
  { ...NONE, grid: rows("fan bird bird seven", "bird key rose bird", "horse masks gram key", "rose seven fan masks"), stars: 250, lines: [line("1001", 4)] },
  { ...NONE, grid: rows("gram bird key rose", "seven gram horse fan", "fan rose gram bird", "key horse seven masks"), video: true, lines: [line("0123", 3)] },
  { ...NONE, grid: rows("key bird rose horse", "masks rose seven gram", "fan horse key bird", "gram fan fan seven"), sale: 25, lines: [line("2332", 3)] },
  { ...NONE, grid: rows("key bird fan rose", "masks horse key horse", "horse gram horse masks", "bird rose seven key"), stars: 50, lines: [line("2121", 4)] },
  { ...NONE, grid: rows("key bird fan horse", "masks rose seven gram", "bird fan key rose", "gram horse masks seven"), lines: [] },
  { ...NONE, grid: rows("bird rose key fan", "seven seven seven seven", "seven seven seven seven", "masks gram horse bird"), stars: 1000, lines: [line("1111", 4), line("2222", 4)] },
  { ...NONE, grid: rows("gram seven horse rose", "fan key masks bird", "rose gram fan seven", "bird horse key masks"), lines: [] },
];
/** what the caught gears bring: only a small prize is added */
const BONUS: ReelsPlay = { ...NONE, grid: rows("key bird fan rose", "horse horse horse gram", "masks gram key bird", "bird rose seven fan"), stars: 5, lines: [line("1111", 3)] };
/** the demo's rules of the gears: the first time at once, then after every fourth plain spin; `base`: how often a spin wins without them */
const CATCH = { all: 8, percent: 5, first: 1, every: 4, base: 0.59, notAfter: 500 };
let caught = 0, wait = CATCH.first;
/** The gears caught: they are for the next spin alone. The demo only shows it; in the game the server will count them. */
export const reelsCaught = (n: number): void => void (caught = n);
function boosted(): ReelsPlay {
  const p = caught >= CATCH.all ? 1 : CATCH.base + (caught * CATCH.percent) / 100;
  caught = 0;
  return Math.random() < p ? BONUS : SHOWS[4];
}
const DEMO_VIDEO = 80;
/** `?reels=5` in the demo: the first spin shows the sixth result */
let turn = Number(dev("reels")) || 0;

/** do the gears come after this spin? `?catch`: after every plain one. Never without a ticket for the spin they are for */
function gears(show: ReelsPlay): boolean {
  if (show.video || show.sale || show.stars >= CATCH.notAfter || !getWallet().tries) return false;
  if (dev("catch") === null && --wait > 0) return false;
  wait = CATCH.every;
  return true;
}

/** The demo's button asks for a won video: the next spin brings it, for no ticket. */
let wanted = false;
export const reelsWant = (): void => void (wanted = true);

/** One spin: a try is spent. Throws ApiError no_tries. */
export async function reelsPlay(): Promise<ReelsPlay> {
  if (wanted) {
    wanted = false;
    return SHOWS.find((s) => s.video) ?? SHOWS[0];
  }
  if (!demoTry()) throw new ApiError("no tries", "no_tries", 400);
  const more = caught > 0, show = more ? boosted() : SHOWS[turn++ % SHOWS.length];
  // `?stars=700`: a win of stars in the demo is of so many
  const asked = Number(dev("stars"));
  return { ...show, ...(asked && show.stars ? { stars: asked } : {}), catch: !more && gears(show) };
}
/** The won stars are the player's. */
export const reelsPaid = (stars: number): void => moveOut(stars);
/** A video, a discount or the gears that a spin brought and the player left before he saw them: they wait for his next visit. The demo keeps
 *  them while its page is open; in the game it is the server that knows what waits. */
let waits: ReelsPlay | null = null;
export const reelsWaits = (): ReelsPlay | null => waits;
export const reelsKeep = (show: ReelsPlay | null): void => void (waits = show);
/** The won video was sold for a key. */
export const reelsSold = (): void => demoKeys(getWallet().keys + 1);
/** what a video costs without a discount, stars */
export const reelsVideo = (): number => videoUnit() || DEMO_VIDEO;
/** Videos bought at the won price; false: not enough stars. */
export async function reelsBuy(price: number): Promise<boolean> {
  if (getWallet().stars < price) return false;
  demoPay(price);
  return true;
}
