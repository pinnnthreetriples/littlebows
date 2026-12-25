// «Барабаны» and the server: whether the reels are open to this player, and one spin of them. The server decides what comes; its part is
// not here yet, so the reels are open in the demo alone and the written results come one after another.
import { SYMBOLS, type Sym } from "../design/parts/reels";
import { ApiError, DEMO, dev } from "./api";
import { demoGift, demoKeys, demoPay, demoTry, getWallet, moveOut, videoUnit } from "./game";

/** `path`: the line's row (from the top) on each reel; `n`: how many of its symbols from the left are alike */
export interface ReelsLine { path: readonly number[]; n: number }
/** What one spin shows: four rows of four, its lines, and what it gave (stars, else a video, else a discount in percent). */
export interface ReelsPlay { grid: readonly (readonly Sym[])[]; lines: readonly ReelsLine[]; stars: number; video: boolean; sale: number;
  /** tickets won; the percent of a coupon for the next purchase of videos (it waits for him on the main screen for 24 hours, no chests) */
  tries?: number; coupon?: number;
  /** the gears jump out after it («Лови шестерёнки») */
  catch?: boolean;
  /** which ticket paid for it and what it cost, stars (for the owner's numbers) */
  ticket?: "free" | "bonus" | "bought"; cost?: number }

export const reelsOpen = (): boolean => DEMO;

/** The grid as it can be drawn. A symbol this script does not know (a newer server) would throw in every frame of its reel: it stands as one that is
 *  nowhere else on the grid, the same for the same name, so a line stays a line and no other appears. */
export function drawable(grid: readonly (readonly string[])[]): Sym[][] {
  const known = (id: string): id is Sym => (SYMBOLS as readonly string[]).includes(id), all = grid.flat(), odd = [...new Set(all.filter((id) => !known(id)))];
  if (odd.length) console.error(`reels: unknown symbols ${odd.join(", ")}`);
  const free = [...SYMBOLS.filter((s) => !all.includes(s)), ...SYMBOLS];
  return grid.map((r) => r.map((id) => (known(id) ? id : free[odd.indexOf(id)])));
}
const rows = (...r: string[]): Sym[][] => drawable(r.map((x) => x.split(" ")));
const line = (path: string, n: number): ReelsLine => ({ path: [...path].map(Number), n });
const NONE = { stars: 0, video: false, sale: 0 };
/** what stands on the reels before the first spin */
export const REELS_START = rows("heart cards hat watch", "seven hat orb jester", "horse watch heart hat", "cards jester seven orb");
const SHOWS: readonly ReelsPlay[] = [
  { ...NONE, grid: rows("cards hat hat seven", "hat watch heart hat", "horse jester orb watch", "heart seven cards jester"), stars: 250, lines: [line("1001", 4)] },
  { ...NONE, grid: rows("orb hat watch heart", "seven orb horse cards", "cards heart orb hat", "watch horse seven jester"), video: true, lines: [line("0123", 3)] },
  { ...NONE, grid: rows("watch hat heart horse", "jester heart seven orb", "cards horse watch hat", "orb cards cards seven"), sale: 25, lines: [line("2332", 3)] },
  { ...NONE, grid: rows("watch hat cards heart", "jester horse watch horse", "horse orb horse jester", "hat heart seven watch"), stars: 50, lines: [line("2121", 4)] },
  { ...NONE, grid: rows("watch hat cards horse", "jester heart seven orb", "hat cards watch heart", "orb horse jester seven"), lines: [] },
  { ...NONE, grid: rows("hat heart watch cards", "seven seven seven seven", "seven seven seven seven", "jester orb horse hat"), stars: 1000, lines: [line("1111", 4), line("2222", 4)] },
  { ...NONE, grid: rows("orb seven horse heart", "cards watch jester hat", "heart orb cards seven", "hat horse watch jester"), lines: [] },
  { ...NONE, grid: rows("heart watch cards seven", "watch orb watch jester", "hat seven horse watch", "horse cards heart orb"), tries: 3, lines: [line("1012", 4)] },
  { ...NONE, grid: rows("seven orb heart watch", "jester cards jester hat", "horse jester seven cards", "heart watch hat orb"), coupon: 20, lines: [line("1212", 3)] },
  { ...NONE, grid: rows("cards heart orb hat", "horse seven hat heart", "watch watch watch jester", "orb hat cards seven"), tries: 1, lines: [line("2222", 3)] },
];
/** what the caught gears bring: only a small prize is added */
const BONUS: ReelsPlay = { ...NONE, grid: rows("watch hat cards heart", "horse horse horse orb", "jester orb watch hat", "hat heart seven cards"), stars: 5, lines: [line("1111", 3)] };
/** the demo's rules of the gears: after every fourth spin, but not after one that «Тапай, заводи» comes in (every `watch`th); `base`: how often a spin wins without them */
const CATCH = { all: 8, percent: 5, every: 4, watch: 3, base: 0.59, notAfter: 500 };
let caught = 0, spins = 0, since = 0;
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

/** Do the gears come after this spin? `?catch`: after every plain one. If something else comes with it they wait for the next one; never without a ticket for the spin they are for */
function gears(show: ReelsPlay, more: boolean): boolean {
  spins++;
  since++;
  const due = dev("catch") !== null || (since >= CATCH.every && spins % CATCH.watch > 0);
  if (!due || more || show.video || show.sale || show.stars >= CATCH.notAfter || !getWallet().tries) return false;
  since = 0;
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
  unseen = show;
  // `drawable`: the server's grid goes through it too
  return { ...show, grid: drawable(show.grid), ...(asked && show.stars ? { stars: asked } : {}), catch: gears(show, more) };
}
/** What the last spin gave besides stars and videos, until the reels stand on it. */
let unseen: ReelsPlay | null = null;
/** The reels stand on what came, or he has gone from them: his tickets and his coupon may say the rest of it. */
export function reelsSeen(): void {
  const show = unseen;
  unseen = null;
  if (show?.tries) demoGift("try", show.tries);
  if (show?.coupon) demoGift("coupon", show.coupon);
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
