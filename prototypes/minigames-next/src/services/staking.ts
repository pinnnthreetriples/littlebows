// Star staking: the player puts stars in, income drips every second, «ЗАБРАТЬ» takes the whole stars of it to the balance.
// Two plans: the flexible one (taken out at any moment, income per day) and the locked one for 30–120 days the player
// picks (the stars are locked until the end, more income a day for a longer term). The yield is told in stars, never in percent (owner 2026-12-19).
//
// For now a LOCAL SIMULATION for the look (owner 2026-12-19: «сначала сделай визуал»): no server, the positions live in
// memory and are lost on reload, and the screen is shown only in the demo (`stakingOn`). The functions below are the
// shape the server's answers will take; the rates are placeholders until the economy is decided.
import { DEMO, dev } from "./api";
import { getWallet, getWithdraw, moveStars } from "./game";

export type PlanId = "flex" | "lock";
export interface Plan {
  id: PlanId;
  /** the smallest stake */
  min: number;
  /** the plan the screen marks as the best deal */
  best?: boolean;
}
export interface Position {
  id: number;
  plan: PlanId;
  amount: number;
  /** the term in days; 0: flexible */
  days: number;
  /** epoch ms */
  start: number;
  /** epoch ms; null for the flexible plan */
  end: number | null;
}
export interface Totals {
  /** stars in all open positions */
  staked: number;
  /** income not taken yet (a fraction keeps dripping; only whole stars are taken) */
  income: number;
  /** income earned in all (taken and not) */
  earned: number;
  /** stars a day the open positions bring now (a term that is over brings nothing) */
  perDay: number;
}

const DAY = 86_400_000;
/** two plans (owner 2026-12-19): the flexible one, taken out at any moment, and a locked one for a term the player picks */
export const PLANS: readonly Plan[] = [
  { id: "flex", min: 10 },
  { id: "lock", min: 50, best: true },
];
export const planOf = (id: PlanId): Plan => PLANS.find((p) => p.id === id)!;
/** the locked plan's term: from `min` to `max` days, picked in `step`s */
export const TERM = { min: 30, max: 120, step: 5 } as const;
/** the flexible plan: stars a day for every 100 staked */
export const FLEX_PER100 = 1;
/** a locked stake: stars for every 100 over its whole term, 2 a day at the shortest term rising to 3 a day at the longest
 *  (a placeholder until the economy is decided) */
export const lockPer100 = (days: number): number => Math.round(days * (2 + (days - TERM.min) / (TERM.max - TERM.min)));
/** the term the screen offers as its example and the slider's first stand (the middle of the range, owner 2026-12-19) */
export const SUGGEST_DAYS = 60;
/** stars bought or won can be taken out of the game only after this many days (services/game's withdrawal) */
export const withdrawDays = (): number => getWithdraw().days;

/** the staking screen and the profile's card: only in the demo until the server has staking */
export const stakingOn = (): boolean => DEMO && dev("stk") !== "off";

let positions: Position[] = [];
let seq = 0;
/** income of the positions already closed (it still counts as earned) and income taken to the balance */
let closedIncome = 0;
let taken = 0;
type Listener = () => void;
const listeners = new Set<Listener>();
const emit = (): void => listeners.forEach((f) => f());
/** called when a position opens or closes or income is taken (the ticking itself is read each frame with `totals`) */
export const onStaking = (f: Listener): (() => void) => (listeners.add(f), () => listeners.delete(f));

/** income of one position by `now`: it grows evenly and stops at the end of its term */
export function incomeOf(p: Position, now = Date.now()): number {
  const until = p.end === null ? now : Math.min(now, p.end);
  const ms = Math.max(0, until - p.start);
  if (p.end === null) return ((p.amount * FLEX_PER100) / 100) * (ms / DAY);
  return ((p.amount * lockPer100(p.days)) / 100) * (ms / (p.end - p.start));
}
/** what a stake of `amount` brings: per day (flexible) or over its `days` */
export const yieldOf = (plan: Plan, amount: number, days = 0): number =>
  Math.floor((amount * (plan.id === "flex" ? FLEX_PER100 : lockPer100(days))) / 100);
/** how far the term has gone, 0..1 (the flexible plan: 0) */
export const progressOf = (p: Position, now = Date.now()): number => (p.end === null ? 0 : Math.min(1, (now - p.start) / (p.end - p.start)));
export const doneOf = (p: Position, now = Date.now()): boolean => p.end !== null && now >= p.end;
/** whole days left (a part of a day counts as a day) */
export const daysLeft = (p: Position, now = Date.now()): number => (p.end === null ? 0 : Math.max(0, Math.ceil((p.end - now) / DAY)));

export const list = (): readonly Position[] => positions;

export function totals(now = Date.now()): Totals {
  let staked = 0, open = 0, perDay = 0;
  for (const p of positions) {
    staked += p.amount;
    open += incomeOf(p, now);
    if (p.end === null) perDay += (p.amount * FLEX_PER100) / 100;
    else if (now < p.end) perDay += (p.amount * lockPer100(p.days)) / 100 / p.days;
  }
  const earned = closedIncome + open;
  return { staked, income: Math.max(0, earned - taken), earned, perDay };
}

/** Puts `amount` stars into a plan (the locked one for `days`) (taken from the balance). False when the balance or the plan's minimum does not allow it. */
export function stake(plan: PlanId, amount: number, days = 0): Position | null {
  const P = planOf(plan), term = plan === "lock" ? Math.min(TERM.max, Math.max(TERM.min, days)) : 0;
  if (amount < P.min || amount > getWallet().stars) return null;
  const now = Date.now();
  const p: Position = { id: ++seq, plan, amount, days: term, start: now, end: term ? now + term * DAY : null };
  positions = [p, ...positions];
  moveStars(-amount);
  emit();
  return p;
}

/** Takes the whole stars of the income to the balance; returns how many (0: less than one star dripped yet). */
export function claim(): number {
  const whole = Math.floor(totals().income);
  if (whole < 1) return 0;
  taken += whole;
  moveStars(whole);
  emit();
  return whole;
}

/** Closes a position (the flexible one at any moment, a fixed one once its term is over): its stars go back to the
 *  balance, its income stays to be taken. Returns the stars given back (0: still locked). */
export function unstake(id: number): number {
  const p = positions.find((x) => x.id === id);
  if (!p || (p.end !== null && !doneOf(p))) return 0;
  closedIncome += incomeOf(p);
  positions = positions.filter((x) => x !== p);
  moveStars(p.amount);
  emit();
  return p.amount;
}

// the demo opens with three positions (`&stk=0`: none): two months a third gone, a flexible one and a month that is over
if (DEMO && dev("stk") !== "0") {
  const now = Date.now();
  const seed = (days: number, stars: number, ago: number): Position => {
    const start = now - ago * DAY;
    return { id: ++seq, plan: days ? "lock" : "flex", amount: stars, days, start, end: days ? start + days * DAY : null };
  };
  positions = [seed(60, 500, 18.4), seed(0, 300, 2.3), seed(30, 200, 30.6)];
  taken = Math.floor(totals(now).earned) - 3;
}
