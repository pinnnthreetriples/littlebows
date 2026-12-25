// «Набор целиком» (the server's services/games/economy_set.py): all the chances of the game as one text, the JSON the server takes.
// Here: the text the owner pastes is read, and what it changes is told apart from what is there now. Only the shape is looked at: what
// the numbers may be is for the server to say, which checks the whole set before it writes any of it.
import { amountOf, GIVES, kindOf, type Prize } from "./admin";
import { num, t, type Key } from "./i18n";

const tk = (k: string, v?: Record<string, string | number>): string => t(k as Key, v);

export interface EconomySet {
  sectors: { stars: number; weight: number }[];
  top_deposit: number;
  free_cap: number;
  prizes: Pick<Prize, "videos" | "tries" | "discount" | "weight" | "paid_weight">[];
  week_video_cap: number;
  first_plays: number;
  first_boost: number;
}
/** the numbers now, and the ones the last set replaced (null: none was put yet) */
export interface SetAnswer { set: EconomySet; before: EconomySet | null }

const whole = (x: unknown, ...keys: string[]): boolean => typeof x === "object" && x !== null && keys.every((k) => Number.isInteger((x as Record<string, unknown>)[k]));
const each = (x: unknown, ...keys: string[]): boolean => Array.isArray(x) && x.every((it) => whole(it, ...keys));

/** The set in a pasted text; null: it is not one. */
export function readSet(text: string): EconomySet | null {
  try {
    const s = JSON.parse(text) as EconomySet;
    const good = whole(s, "top_deposit", "free_cap", "week_video_cap", "first_plays", "first_boost") && each(s.sectors, "stars", "weight") && each(s.prizes, "videos", "tries", "discount", "weight", "paid_weight");
    return good ? s : null;
  } catch {
    return null;
  }
}

/** One number of a set: a plain one, one whose 0 means that there is no limit, or a chance in percents with the weight behind it. */
interface Cell { n: number; limit?: boolean; weight?: number }

/** The weights as chances: a weight alone says nothing, the sums of two sets differ. */
const chances = (weights: number[]): Cell[] => {
  const all = weights.reduce((a, b) => a + b, 0);
  return weights.map((weight) => ({ n: all ? (weight * 100) / all : 0, weight }));
};

/** Every number of a set by the name the owner knows it by, under the name of its tab. */
function named(s: EconomySet): Map<string, Map<string, Cell>> {
  const room = new Map<string, Cell>(), wheel = new Map<string, Cell>();
  const sector = chances(s.sectors.map((x) => x.weight)), free = chances(s.prizes.map((p) => p.weight)), paid = chances(s.prizes.map((p) => p.paid_weight));
  s.sectors.forEach((x, i) => room.set(tk("editor.allStars", { n: i + 1 }), { n: x.stars }).set(tk("editor.allChance", { n: i + 1 }), sector[i]));
  room.set(tk("editor.topDeposit"), { n: s.top_deposit, limit: true }).set(tk("editor.freeCap"), { n: s.free_cap, limit: true });
  s.prizes.forEach((p, i) => {
    const kind = kindOf(p), gives = tk(GIVES[kind], { n: amountOf(p, kind) });
    wheel.set(tk("editor.allFree", { gives }), free[i]).set(tk("editor.allPaid", { gives }), paid[i]);
  });
  wheel.set(tk("editor.firstPlays"), { n: s.first_plays }).set(tk("editor.firstBoost"), { n: s.first_boost });
  return new Map([[tk("editor.tabRoom"), room], [tk("editor.tabWheel"), wheel], [tk("editor.tabSettings"), new Map([[tk("editor.limitWeek"), { n: s.week_video_cap, limit: true }]])]]);
}

/** the most digits a chance is told with */
const FINEST = 3;
const cut = (n: number, digits: number): number => Math.round(n * 10 ** digits) / 10 ** digits;
/** Whether the owner has to see it. A chance whose own weight stays moves a little with the sum of the others: that is told from a tenth on. */
function differs(a: Cell, b: Cell): boolean {
  if (a.weight === undefined || b.weight === undefined) return a.n !== b.n;
  return Math.abs(a.n - b.n) > 1e-9 && (a.weight !== b.weight || cut(a.n, 1) !== cut(b.n, 1));
}
/** Both sides in words: a chance in tenths, or finer where tenths would say the same twice or «0» of what does come out. */
function said(a?: Cell, b?: Cell): { was: string; next: string } {
  const both = [a, b].filter((x) => x?.weight !== undefined) as Cell[];
  const vague = (d: number): boolean => both.some((x) => x.n > 0 && !cut(x.n, d)) || (both.length > 1 && cut(both[0].n, d) === cut(both[1].n, d));
  let digits = 1;
  while (digits < FINEST && vague(digits)) digits++;
  const text = (x?: Cell): string => {
    if (!x) return tk("editor.noName");
    if (x.limit && !x.n) return tk("editor.allNoLimit");
    return num(x.weight === undefined ? x.n : x.n > 0 ? Math.max(cut(x.n, digits), 10 ** -FINEST) : 0);
  };
  return { was: text(a), next: text(b) };
}

export interface Change { name: string; was: string; next: string }
/** the changes under one name */
export interface ChangeGroup { tab: string; lines: Change[] }
/** What `next` changes, by tabs: only the numbers that become others; «нет» for one that is not there on that side (a sector more or less). */
export function changes(now: EconomySet, next: EconomySet): ChangeGroup[] {
  const after = named(next);
  return [...named(now)].map(([tab, was]) => {
    const to = after.get(tab)!, names = [...new Set([...was.keys(), ...to.keys()])];
    const other = names.filter((n) => { const a = was.get(n), b = to.get(n); return !a || !b || differs(a, b); });
    return { tab, lines: other.map((name) => ({ name, ...said(was.get(name), to.get(name)) })) };
  }).filter((g) => g.lines.length);
}
