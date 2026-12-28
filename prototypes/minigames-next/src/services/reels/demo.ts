// «Барабаны» with no server: the demo's written results, one after another. In the owner's practice they are shown too, so nothing real is
// spent or won there (services/game/practice.ts); a made-up player pays and wins with his made-up numbers.
import { ApiError, dev } from "../api";
import { chestsOf, demoGift, getWallet, reelsHere, spinsForNothing } from "../game";
import { chanceOf } from "./gears";
import { asks, drawable, type ReelsLine, type ReelsPlay, type ReelsPrize } from "./map";

const rows = (...r: string[]): ReelsPlay["grid"] => drawable(r.map((x) => x.split(" ")));
const line = (path: string, n: number): ReelsLine => ({ path: [...path].map(Number), n });
const NONE = { stars: 0, video: false, sale: 0 };
/** what stands on the reels before the first spin */
export const REELS_START = rows("heart cards hat watch", "seven hat orb jester", "horse watch heart hat", "cards jester seven orb");
const SHOWS: readonly ReelsPlay[] = [
  { ...NONE, grid: rows("cards hat hat seven", "hat watch heart hat", "horse jester orb watch", "heart seven cards jester"), stars: 250, lines: [line("1001", 4)] },
  { ...NONE, grid: rows("orb hat watch heart", "seven orb horse cards", "cards heart orb hat", "watch horse seven jester"), video: true, lines: [line("0123", 3)] },
  { ...NONE, grid: rows("watch hat heart horse", "jester heart seven orb", "cards horse watch hat", "orb cards cards seven"), sale: 25, lines: [line("2332", 3)] },
  { ...NONE, grid: rows("watch hat cards heart", "jester horse watch horse", "horse orb horse jester", "hat heart seven watch"), stars: 50, lines: [line("2121", 4)] },
  { ...NONE, grid: rows("watch hat cards horse", "orb orb seven cards", "hat cards watch heart", "jester horse heart seven"), lines: [] },
  { ...NONE, grid: rows("hat heart watch cards", "seven seven seven seven", "seven seven seven seven", "jester orb horse hat"), stars: 1000, lines: [line("1111", 4), line("2222", 4)] },
  { ...NONE, grid: rows("cards seven horse heart", "orb cards jester hat", "heart hat horse seven", "hat horse watch jester"), lines: [] },
  { ...NONE, grid: rows("heart watch cards seven", "watch orb watch jester", "hat seven horse watch", "horse cards heart orb"), tries: 3, lines: [line("1012", 4)] },
  { ...NONE, grid: rows("seven orb heart watch", "jester cards jester hat", "horse jester seven cards", "heart watch hat orb"), coupon: 20, lines: [line("1212", 3)] },
  { ...NONE, grid: rows("cards heart orb hat", "horse seven hat heart", "watch watch watch jester", "orb hat cards seven"), tries: 1, lines: [line("2222", 3)] },
];
/** several videos at once: `?reels=` with the number after the last one of `SHOWS` (5) and the next (10) */
const MANY: readonly ReelsPlay[] = [
  { ...NONE, grid: rows("orb hat watch heart", "seven orb horse cards", "cards heart orb hat", "watch horse seven orb"), videos: 5, lines: [line("0123", 4)] },
  { ...NONE, grid: rows("orb orb orb orb", "seven hat horse cards", "orb orb orb orb", "watch horse seven jester"), videos: 10, lines: [line("0000", 4), line("2222", 4)] },
];
const gives = (kind: string, symbol: ReelsPrize["symbol"], amount: number, length = 3, rows = 1, paid = false): ReelsPrize => ({ kind, amount, symbol, length, rows, paid });
/** what the server starts with (services/seed_reels.py) */
export const PRIZES: readonly ReelsPrize[] = [
  gives("stars", "horse", 5), gives("stars", "horse", 25, 4), gives("stars", "heart", 15), gives("stars", "heart", 50, 4), gives("stars", "hat", 30), gives("stars", "hat", 100, 4, 1, true),
  gives("stars", "seven", 250, 3, 1, true), gives("stars", "seven", 1000, 4, 1, true), gives("tries", "watch", 1), gives("tries", "watch", 3, 4, 1, true), gives("discount", "cards", 25), gives("discount", "cards", 50, 4),
  gives("coupon", "jester", 20), gives("videos", "orb", 1), gives("videos", "orb", 5, 4, 1, true), gives("videos", "orb", 10, 4, 2, true),
];
/** what the caught gears bring: only a small prize is added */
const BONUS: ReelsPlay = { ...NONE, grid: rows("watch hat cards heart", "horse horse horse orb", "jester orb watch hat", "hat heart seven cards"), stars: 5, lines: [line("1111", 3)] };
/** the demo's rules of the gears: after every fourth spin, but not after one that «Тапай, заводи» comes in (every `watch`th); `base`: how often a spin wins without them */
const CATCH = { every: 4, watch: 3, base: 0.59, notAfter: 500 };
let got = 0, spins = 0, since = 0;
/** may the gears come after the spin that is `n` from now? `?catch`: after any */
const due = (n: number): boolean => dev("catch") !== null || (since + n >= CATCH.every && (spins + n) % CATCH.watch > 0);
/** How many spins until they may come (1: after the next one; the spin made with some of them brings no more). */
export function gearsNext(): number {
  let n = got ? 2 : 1;
  while (!due(n)) n++;
  return n;
}
/** The gears caught: they are for the next spin alone. */
export const caught = (n: number): void => void (got = n);
export const chance = (): number => chanceOf(got);
function boosted(): ReelsPlay {
  const p = CATCH.base + chance() / 100;
  got = 0;
  return Math.random() < p ? BONUS : SHOWS[4];
}
/** `?reels=5` in the demo: the first spin shows the sixth result */
let turn = Number(dev("reels")) || 0;
let many: ReelsPlay | null = MANY[turn - SHOWS.length] ?? null;

/** the owner himself needs no ticket in his practice */
const tickets = (): boolean => spinsForNothing() || getWallet().tries > 0;
/** Do the gears come after this spin (`more`: it was made with some)? If something else comes with it they wait for the next one; never without a
 *  ticket for the spin they are for */
function gears(show: ReelsPlay, more: boolean): boolean {
  const now = due(1);
  spins++;
  since++;
  if (!now || more || asks(show) || show.stars >= CATCH.notAfter || !tickets()) return false;
  since = 0;
  return true;
}

/** The demo's button asks for a won video: the next spin brings it, for no ticket. */
let wanted = false;
export const want = (): void => void (wanted = true);

/** The three of one won video or a won discount: the demo's, or with the real blurred pieces the owner sees in his practice. */
function chests({ video, sale }: ReelsPlay): Pick<ReelsPlay, "chests" | "peeks"> {
  if (!video && !sale) return {};
  const three = chestsOf(null, { kind: "video", n: 1, rarity: 0 });
  if (video) return three ? { chests: three, peeks: three.peeks } : {};
  return three?.peeks?.length ? { peeks: three.peeks } : {};
}

/** One spin: a try is spent. Throws ApiError no_tries. */
export async function spin(): Promise<ReelsPlay> {
  sale = null;
  if (wanted) {
    wanted = false;
    const show = SHOWS.find((s) => s.video) ?? SHOWS[0];
    return { ...show, ...chests(show) };
  }
  if (!tickets()) throw new ApiError("no tries", "no_tries", 400);
  reelsHere({ tries: -1 });
  const more = got > 0, show = more ? boosted() : many ?? SHOWS[turn++ % SHOWS.length];
  many = null;
  won = show.videos ?? 1;
  unseen = show;
  // `?stars=700`: a win of stars in the demo is of so many
  const asked = Number(dev("stars"));
  // `drawable`: the server's grid goes through it too
  return { ...show, ...chests(show), grid: drawable(show.grid), ...(asked && show.stars ? { stars: asked } : {}), catch: gears(show, more) };
}
/** What the last spin gave besides stars and videos, until the reels stand on it. */
let unseen: ReelsPlay | null = null;
export function seen(): void {
  const show = unseen;
  unseen = null;
  if (show?.tries) demoGift("try", show.tries);
  if (show?.coupon) demoGift("coupon", show.coupon);
}
export const paid = (stars: number): void => reelsHere({ stars });
/** What the player left before he saw it: the page keeps it while it is open. */
let waits: ReelsPlay | null = null;
export const waiting = (): ReelsPlay | null => waits;
export const keep = (show: ReelsPlay | null): void => void (waits = show);
/** the videos of the last spin */
let won = 1;
export const sold = (): void => reelsHere({ keys: won });

/** the chests bought of the discount on the screen */
let sale: number[] | null = null;
export const taken = (): readonly number[] => (sale ??= []);
/** Paid with tickets; not enough of them: false. */
export function buy(chests: readonly number[], price: number): boolean {
  if (!spinsForNothing() && getWallet().tries < price) return false;
  reelsHere({ tries: -price });
  sale = [...taken(), ...chests];
  return true;
}
