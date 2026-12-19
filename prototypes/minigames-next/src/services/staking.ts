// Star staking: the player puts stars in, income drips every second, «ЗАБРАТЬ» takes the whole stars of it to the balance.
// Two kinds of plan: the flexible one (taken out at any moment, income per day) and fixed terms (the stars are locked
// until the end, more income for a longer term). The yield is told in stars, never in percent (owner 2026-12-19).
//
// For now a LOCAL SIMULATION for the look (owner 2026-12-19: «сначала сделай визуал»): no server, the positions live in
// memory and are lost on reload, and the screen is shown only in the demo (`stakingOn`). The functions below are the
// shape the server's answers will take; the rates are placeholders until the economy is decided.
import { DEMO, dev } from "./api";
import { getWallet, moveStars } from "./game";

export type PlanId = "flex" | "d7" | "d14" | "d30";
export interface Plan {
  id: PlanId;
  /** the term in days; 0: flexible (taken out at any moment) */
  days: number;
  /** income in stars for every 100 staked: per day for the flexible plan, for the whole term for the others */
  per100: number;
  /** the smallest stake */
  min: number;
  /** the plan the screen marks as the best deal */
  best?: boolean;
}
export interface Position {
  id: number;
  plan: PlanId;
  amount: number;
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
}

const DAY = 86_400_000;
export const PLANS: readonly Plan[] = [
  { id: "flex", days: 0, per100: 1, min: 10 },
  { id: "d7", days: 7, per100: 10, min: 50 },
  { id: "d14", days: 14, per100: 24, min: 50 },
  { id: "d30", days: 30, per100: 60, min: 100, best: true },
];
export const planOf = (id: PlanId): Plan => PLANS.find((p) => p.id === id)!;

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
  const plan = planOf(p.plan);
  const until = p.end === null ? now : Math.min(now, p.end);
  const ms = Math.max(0, until - p.start);
  if (p.end === null) return ((p.amount * plan.per100) / 100) * (ms / DAY);
  return ((p.amount * plan.per100) / 100) * (ms / (p.end - p.start));
}
/** what a stake of `amount` brings: per day (flexible) or over the term */
export const yieldOf = (plan: Plan, amount: number): number => Math.floor((amount * plan.per100) / 100);
/** how far the term has gone, 0..1 (the flexible plan: 0) */
export const progressOf = (p: Position, now = Date.now()): number => (p.end === null ? 0 : Math.min(1, (now - p.start) / (p.end - p.start)));
export const doneOf = (p: Position, now = Date.now()): boolean => p.end !== null && now >= p.end;
/** whole days left (a part of a day counts as a day) */
export const daysLeft = (p: Position, now = Date.now()): number => (p.end === null ? 0 : Math.max(0, Math.ceil((p.end - now) / DAY)));

export const list = (): readonly Position[] => positions;

export function totals(now = Date.now()): Totals {
  let staked = 0, open = 0;
  for (const p of positions) {
    staked += p.amount;
    open += incomeOf(p, now);
  }
  const earned = closedIncome + open;
  return { staked, income: Math.max(0, earned - taken), earned };
}

/** Puts `amount` stars into a plan (taken from the balance). False when the balance or the plan's minimum does not allow it. */
export function stake(plan: PlanId, amount: number): Position | null {
  const P = planOf(plan);
  if (amount < P.min || amount > getWallet().stars) return null;
  const now = Date.now();
  const p: Position = { id: ++seq, plan, amount, start: now, end: P.days ? now + P.days * DAY : null };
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

// the demo opens with three positions (`&stk=0`: none): a flexible one, a month half gone and a week that is over
if (DEMO && dev("stk") !== "0") {
  const now = Date.now();
  const seed = (plan: PlanId, stars: number, ago: number): Position => {
    const start = now - ago * DAY, days = planOf(plan).days;
    return { id: ++seq, plan, amount: stars, start, end: days ? start + days * DAY : null };
  };
  positions = [seed("d30", 500, 18.4), seed("flex", 300, 2.3), seed("d7", 200, 7.6)];
  taken = Math.floor(totals(now).earned) - 3;
}
