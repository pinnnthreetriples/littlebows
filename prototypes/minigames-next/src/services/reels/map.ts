// What the server says of a spin of «Барабаны» and what the reels show of it. The only place where a symbol's name on the server meets its
// picture, and the shape of the answer is looked at before anything of it is used.
import { SYMBOLS, type Sym } from "../../design/parts/reels";
import { ApiError, type Chests, type Play, type PlayReels, type ReelsKind, type ServerReels } from "../api";

/** `path`: the line's row (from the top) on each reel; `n`: how many of its symbols from the left are alike */
export interface ReelsLine { path: readonly number[]; n: number }
/** What one spin shows: four rows of four, its lines, and what it gave (stars, else a video, else a discount in percent). `video`: one, as three chests (`chests`). */
export interface ReelsPlay { grid: readonly (readonly Sym[])[]; lines: readonly ReelsLine[]; stars: number; video: boolean; sale: number;
  /** the gears jump out after it («Лови шестерёнки») */
  catch?: boolean;
  chests?: Chests;
  /** which ticket paid for it and what it cost, stars (for the owner's numbers) */
  ticket?: "free" | "bonus" | "bought"; cost?: number;
  /** the server's number of the spin; none in the demo and in the practice */
  play?: number;
  /** what was won, whether the screen can say it or not (for the owner's numbers), and how much of it */
  kind?: ReelsKind; amount?: number;
  /** the blurred pieces of the videos the chests hold ("": none) */
  peeks?: readonly string[];
  /** the time to choose was over before he saw it: the videos are in the chat, or the discount is gone */
  late?: boolean;
  /** it waited longer than the server keeps it, before the reels could take it: only a word is left of it */
  lapsed?: boolean;
  /** videos with one choice for all of them: several at once, or the one of an archive that has none for the other chests */
  videos?: number;
  /** a prize this page does not know (a newer server): it is in the player's numbers */
  other?: boolean;
  /** its answer had been lost, and was found again */
  found?: boolean;
  /** tickets won; the percent of the 24-hour coupon for a purchase of videos (a discount whose chests could not be made comes as one too) */
  tries?: number; coupon?: number;
  /** its stars opened the window of the withdrawal */
  opened?: boolean }

/** The names are the server's and never change; which picture stands for one is decided here and nowhere else. */
export const PICTURES = { s1: "horse", s2: "heart", s3: "hat", s4: "seven", s5: "watch", s6: "cards", s7: "jester", s8: "orb" } as const satisfies Record<string, Sym>;
const picture = (id: string): string => (id in PICTURES ? PICTURES[id as keyof typeof PICTURES] : id);

/** What a picture gives, in how many alike and on how many lines. `paid`: with a bought ticket alone. */
export interface ReelsPrize { kind: string; amount: number; symbol: Sym; length: number; rows: number; paid: boolean }
/** The server's list as the rules show it: what can be won now, by the pictures the reels have. */
export const prizesOf = (list: ServerReels["prizes"]): ReelsPrize[] =>
  list.flatMap((p) => {
    const symbol = picture(p.symbol);
    return p.kind !== "empty" && p.free + p.bought > 0 && (SYMBOLS as readonly string[]).includes(symbol) ? [{ kind: p.kind, amount: p.amount, symbol: symbol as Sym, length: p.length, rows: p.rows, paid: !p.free }] : [];
  });

/** The prizes the reels can say, any number of each. One of a newer server comes without its lines: the machine would have nothing to show for it. Its
 *  win is the player's all the same and stands in his numbers. */
const SAYS: Record<ReelsKind, true> = { empty: true, stars: true, videos: true, tries: true, discount: true, coupon: true };

/** The grid as it can be drawn. A symbol this script does not know (a newer server) would throw in every frame of its reel: it stands as one that is
 *  nowhere else on the grid, the same for the same name, so a line stays a line and no other appears. */
export function drawable(grid: readonly (readonly string[])[]): Sym[][] {
  const known = (id: string): id is Sym => (SYMBOLS as readonly string[]).includes(id), all = grid.flat(), odd = [...new Set(all.filter((id) => !known(id)))];
  if (odd.length) console.error(`reels: unknown symbols ${odd.join(", ")}`);
  const free = [...SYMBOLS.filter((s) => !all.includes(s)), ...SYMBOLS];
  return grid.map((r) => r.map((id) => (known(id) ? id : free[odd.indexOf(id)])));
}

/** It waits for an answer of the player: the server keeps it for him a while. */
export const asks = (s: Pick<ReelsPlay, "video" | "videos" | "sale">): boolean => s.video || !!s.videos || s.sale > 0;

/** four reels of four rows */
const SIDE = 4;
const four = (a: unknown, fits: (x: unknown) => boolean): boolean => Array.isArray(a) && a.length === SIDE && a.every(fits);
const row = (x: unknown): boolean => Number.isInteger(x) && (x as number) >= 0 && (x as number) < SIDE;
const count = (x: unknown): boolean => typeof x === "number" && Number.isFinite(x) && x >= 0;
/** Throws when the reels cannot stand on this answer: half of it must not be shown, nor written into the numbers. */
export function fits(p: Play): void {
  const r = p?.reels as Partial<PlayReels> | undefined;
  const grid = !!r && four(r.grid, (line) => four(line, (id) => typeof id === "string"));
  const lines = !!r && Array.isArray(r.lines) && r.lines.every((l) => four(l?.path, row) && (l.n === SIDE || l.n === SIDE - 1));
  if (grid && lines && typeof r.kind === "string" && count(r.amount) && count(p.play_id) && count(p.tries) && count(p.won_tries) && count(p.stars_balance)) return;
  console.error("reels: an answer of another shape", JSON.stringify(p).slice(0, 500));
  throw new ApiError("network", "network");
}

/** What the reels show of a spin (`fits` has let it through). */
export function playOf(p: Play): ReelsPlay {
  const r = p.reels!, { kind, amount } = r, other = !(kind in SAYS);
  const cards = p.held && p.cards?.length ? p.cards : null, chests = p.held && kind === "videos" ? (p.chests ?? null) : null, sale = p.sale && p.sale.state !== "done" ? p.sale : null;
  const stars = kind === "stars" ? amount : 0, won = kind === "videos" && cards ? cards.length : 0, percent = kind === "discount" && sale ? sale.percent : 0;
  const tries = kind === "tries" ? amount : 0, coupon = !other && p.coupon ? amount : 0;
  const late = !p.coupon && ((kind === "videos" && !cards && !chests) || (kind === "discount" && !sale));
  return {
    // a line with nothing to pay would hold the machine for ever
    grid: drawable(r.grid.map((line) => line.map(picture))), lines: stars || won || chests || percent || tries || coupon ? r.lines : [], stars, video: !!chests, sale: percent,
    catch: !!r.gears?.offered, ticket: r.ticket, cost: r.cost, play: p.play_id, kind, amount, late, opened: !!p.opened_now,
    ...(tries ? { tries } : {}), ...(coupon ? { coupon } : {}), ...(won ? { videos: won } : {}), ...(other ? { other } : {}),
    ...(chests ? { chests, peeks: chests.peeks ?? [] } : percent ? { peeks: sale!.peeks ?? [] } : {}),
  };
}
