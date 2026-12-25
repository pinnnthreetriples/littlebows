// «БАРАБАНЫ» of the owner's editor (the server's services/games/reels/table.py and page.py): the answers, the draft the owner changes
// and what it changes, in words. A chance is a whole number of `units` (1 is 0.001 %): the owner changes the wins alone and «Пусто» is
// the rest of 100 %, so one chance never moves another. What a table gives and whether it may be saved is not worked out here: the
// server judges the draft by the code that saves it.
import type { Change, ChangeGroup } from "./economySet";
import { num, t, type Key } from "./i18n";

const tk = (k: string, v?: Record<string, string | number>): string => t(k as Key, v);

export const REELS_PATH = "/api/admin/reels";
export const REELS_CHECK = `${REELS_PATH}/check`;
export const REELS_SPINS = `${REELS_PATH}/spins`;
export const REELS_REPORT = `${REELS_PATH}/report`;

export type Side = "free" | "bought";
export type ReelKind = "stars" | "videos" | "tries" | "discount" | "coupon" | "empty";
/** One prize: its picture's name and how it stands (`length` in a row, in `rows` rows), and its chance for each kind of ticket. */
export interface ReelRow { id: number; kind: ReelKind; amount: number; symbol: string | null; length: number; rows: number; free: number; bought: number }
export const NUMBERS = ["reels_week_stars_cap", "reels_week_video_cap", "reels_day_tries_cap", "reels_big_stars", "reels_fund_pct"] as const;
export const SWITCHES = ["reels_enabled", "reels_gears_enabled"] as const;
export type ReelNumber = (typeof NUMBERS)[number];
export type ReelSwitch = (typeof SWITCHES)[number];
export type ReelSettings = Record<ReelNumber, number> & Record<ReelSwitch, boolean>;
/** What a ticket of one kind gives on average, a share of its price: as the table stands, and `most` with every gear caught, which
 *  is what the `limit` is for (null: the won tickets would never end). `hit`: the share of spins that win anything. */
export interface SideFigures { hit: number; back: number | null; most: number | null; limit: number; over: boolean }
/** What the server says of a draft. `never`: the prizes free tickets cannot draw, by id; `dollars`: what a ticket bought for dollars
 *  gives back, when that is too much. */
export interface Verdict { sides: Record<Side, SideFigures> | null; refusal: string | null; never: Record<string, "big" | "cap">; dollars: number | null }
export interface ReelsState {
  units: number;
  prizes: ReelRow[];
  settings: ReelSettings;
  ranges: Record<ReelNumber, [number, number]>;
  verdict: Verdict;
  terms: { price: number; cents: number; key_stars: number };
  /** what is there for the big prizes now: below 0 while the bought tickets have won more than their share */
  fund: number;
  /** the last 7 days: the spins of free and won tickets, of bought ones, the stars paid for them and what all of them gave */
  week: { free: number; bought: number; income: number; given: number };
  main_admin: boolean;
}
export type Ticket = "free" | "bonus" | "bought";
export interface ReelSpinRow { id: number; at: number; player: string; ticket: Ticket; kind: ReelKind; amount: number; cost: number; gears: number | null; added: boolean }
export interface ReelSpins { spins: ReelSpinRow[]; next: number | null }
/** How the spins of the period came out against the plan; `early`: too few to judge by. `stray`: how far chance alone may take it. */
export interface ReelsReport {
  days: number; players: number; spins: number; bought: number;
  hits: { fact: number; plan: number; early: boolean } | null;
  back: { fact: number | null; plan: number | null; stray: number | null; early: boolean } | null;
  prizes: { kind: ReelKind; amount: number; came: number; plan: number; early: boolean }[];
}

/** What the owner changes: the chances of the wins by the prize's id, and the settings. */
export interface ReelsDraft { chances: Record<number, Record<Side, number>>; settings: ReelSettings }
export const SIDES: readonly Side[] = ["free", "bought"];
const wins = (s: ReelsState): ReelRow[] => s.prizes.filter((p) => p.kind !== "empty");
export const draftOf = (s: ReelsState): ReelsDraft => ({
  chances: Object.fromEntries(wins(s).map((p) => [p.id, { free: p.free, bought: p.bought }])),
  settings: { ...s.settings },
});
/** What is left for «Пусто»; below 0: the wins together are over 100 %. */
export const emptyOf = (d: ReelsDraft, side: Side, units: number): number => Object.values(d.chances).reduce((a, c) => a - c[side], units);

/** the table has this very prize: the bot may have removed it, or turned it into another under the same id */
export const stands = (s: ReelsState, p: ReelRow): boolean => s.prizes.some((x) => x.id === p.id && x.kind === p.kind && x.amount === p.amount);
/** the same prizes in both, whatever their chances */
export const samePrizes = (a: ReelsState, b: ReelsState): boolean => a.prizes.length === b.prizes.length && a.prizes.every((p) => stands(b, p));

/** The owner's changes put on what the server has now: what they did not touch is as it is there (someone may have changed it in the
 *  bot meanwhile). `old`: the table they were made in; a chance of a prize that is gone or is another by now is dropped. */
export function rebase(d: ReelsDraft, was: ReelsDraft, old: ReelsState, now: ReelsState): ReelsDraft {
  const next = draftOf(now);
  for (const p of wins(old).filter((x) => stands(now, x))) {
    const { id } = p, from = was.chances[id] ?? p; // not in `was`: it was added since
    for (const side of SIDES) if (d.chances[id][side] !== from[side]) next.chances[id][side] = d.chances[id][side];
  }
  for (const key of [...NUMBERS, ...SWITCHES]) if (d.settings[key] !== was.settings[key]) Object.assign(next.settings, { [key]: d.settings[key] });
  return next;
}
const rowsOf = (d: ReelsDraft): object[] => Object.entries(d.chances).map(([id, c]) => ({ id: +id, ...c }));
/** What is sent: every chance, and the settings that become others. */
export const bodyOf = (d: ReelsDraft, now: ReelsState): { prizes: object[]; settings: object } => ({
  prizes: rowsOf(d),
  settings: Object.fromEntries(Object.entries(d.settings).filter(([key, v]) => v !== now.settings[key as ReelNumber])),
});

/** What a save sends: what «было → станет» was drawn from too, the prizes with their chances and the old values of the settings it changes.
 *  The server refuses when it has others by now: the older ones would come back without a word. */
export function saveOf(d: ReelsDraft, now: ReelsState): object {
  const body = bodyOf(d, now), old = Object.keys(body.settings).map((key) => [key, now.settings[key as ReelNumber]]);
  return { ...body, was: { prizes: wins(now).map(({ id, kind, amount, free, bought }) => ({ id, kind, amount, free, bought })), settings: Object.fromEntries(old) } };
}

/** The newest spins put over those that are here (`had`: with the address of the page after them). When more than a page of them came
 *  meanwhile there is a gap between the two: the older ones go. */
export function newestOver(fresh: ReelSpins, had: ReelSpins | null): ReelSpins {
  const top = had?.spins[0]?.id, last = fresh.spins[fresh.spins.length - 1]?.id;
  if (!had || top === undefined || last === undefined || last > top) return fresh;
  return { spins: [...fresh.spins.filter((s) => s.id > top), ...had.spins], next: had.next };
}

const GIVES: Record<ReelKind, string> = {
  stars: "editor.reelsStars", videos: "editor.amtVideos", tries: "editor.reelsTickets", discount: "editor.amtDiscount", coupon: "editor.amtCoupon", empty: "editor.kindEmpty",
};
/** «5 звёзд», «1 видео», «3 попытки», «Скидка 25 %», «Пусто». */
export const givesOf = (p: { kind: ReelKind; amount: number }): string => tk(GIVES[p.kind], { n: p.amount });
/** «Лошадь ×3», «Сердце ×4 в 2 ряда». */
export const lineOf = (p: ReelRow): string => tk(p.rows > 1 ? "editor.reelsLineTwo" : "editor.reelsLine", { name: p.symbol ?? "?", n: p.length });

/** a chance in percent, to its last digit: 13 500 of 100 000 → «13,5» */
export const percentOf = (n: number, units: number): string => num((n * 100) / units);
/** «1 из 7,7», «1 из 2 000»; «не выпадает» for none. Tenths while they say something. */
export function oneIn(n: number, units: number): string {
  if (n <= 0) return tk("editor.oddsNever");
  const of = units / n;
  return tk("editor.reelsOneIn", { n: num(of < TENTHS_BELOW ? Math.round(of * 10) / 10 : Math.round(of)) });
}
const TENTHS_BELOW = 10;

export const SETTING_NAMES: Record<ReelNumber | ReelSwitch, string> = {
  reels_enabled: "editor.reelsOn", reels_gears_enabled: "editor.reelsGears", reels_week_stars_cap: "editor.reelsWeekStars", reels_week_video_cap: "editor.reelsWeekVideos",
  reels_day_tries_cap: "editor.reelsDayTickets", reels_big_stars: "editor.reelsBig", reels_fund_pct: "editor.reelsPct",
};
/** what a 0 of a setting means (a share has no such word) */
const ZERO: Partial<Record<ReelNumber, string>> = {
  reels_week_stars_cap: "editor.allNoLimit", reels_week_video_cap: "editor.allNoLimit", reels_day_tries_cap: "editor.allNoLimit", reels_big_stars: "editor.reelsNoBig",
};
export function settingText(key: ReelNumber | ReelSwitch, v: number | boolean): string {
  if (typeof v === "boolean") return tk(v ? "editor.on" : "editor.off");
  const zero = ZERO[key as ReelNumber];
  return !v && zero ? tk(zero) : num(v);
}

/** What the draft changes of what the server has, in groups: «Пусто» goes last, as what is left. */
export function reelChanges(now: ReelsState, d: ReelsDraft): ChangeGroup[] {
  const was = draftOf(now);
  const side = (s: Side): Change[] => {
    const line = (name: string, a: number, b: number): Change[] => (a === b ? [] : [{ name, was: percentOf(a, now.units), next: percentOf(b, now.units) }]);
    const same = wins(now).filter((p, i, all) => all.some((x, j) => j !== i && givesOf(x) === givesOf(p)));
    const name = (p: ReelRow): string => (same.includes(p) ? `${givesOf(p)} (${lineOf(p)})` : givesOf(p));
    return [...wins(now).flatMap((p) => line(name(p), p[s], d.chances[p.id][s])), ...line(tk("editor.kindEmpty"), emptyOf(was, s, now.units), emptyOf(d, s, now.units))];
  };
  const settings = [...SWITCHES, ...NUMBERS].filter((k) => d.settings[k] !== now.settings[k])
    .map((k) => ({ name: tk(SETTING_NAMES[k]), was: settingText(k, now.settings[k]), next: settingText(k, d.settings[k]) }));
  return [
    { tab: tk("editor.reelsFreeSide"), lines: side("free") },
    { tab: tk("editor.reelsBoughtSide"), lines: side("bought") },
    { tab: tk("editor.reelsLimits"), lines: settings },
  ].filter((g) => g.lines.length);
}
