// Star staking (owner 2026-12-19): the player puts stars in without a term (taken out at any moment) or for a term of
// 30–120 days picked on a slider (more income a day, the stars come back to the balance by themselves when it ends).
// Income drips every second, «ЗАБРАТЬ» takes its whole stars to the balance. The yield is told in stars, never in percent.
//
// For now a LOCAL SIMULATION for the look (owner 2026-12-19: «сначала сделай визуал»): no server, the stake lives in
// memory and is lost on reload, and the screen is shown only in the demo and on the test bot (`stakingOn`). The functions below are the
// shape the server's answers will take; the rate is a placeholder until the economy is decided.
import { DEMO, dev } from "./api";
import { getWallet, getWithdraw, moveStars } from "./game";

export interface Totals {
  /** stars in the stake */
  staked: number;
  /** income not taken yet (a fraction keeps dripping; only whole stars are taken) */
  income: number;
  /** income earned in all (taken and not) */
  earned: number;
  /** stars a day the stake brings now */
  perDay: number;
}

const DAY = 86_400_000;
/** without a term: stars a day for every 100 staked */
export const PER100 = 1;
/** a term: from `min` to `max` days, picked in `step`s; the slider starts on `suggest` */
export const TERM = { min: 30, max: 120, step: 5, suggest: 60 } as const;
/** a term's stars for every 100 over its whole term: 2 a day at the shortest rising to 3 a day at the longest
 *  (a placeholder until the economy is decided) */
export const lockPer100 = (days: number): number => Math.round(days * (2 + (days - TERM.min) / (TERM.max - TERM.min)));
export interface Locked {
  amount: number;
  days: number;
  /** epoch ms */
  start: number;
  end: number;
}
/** stars bought or won can be taken out of the game only after this many days (services/game's withdrawal) */
export const withdrawDays = (): number => getWithdraw().days;
/** the days the window on the way in counts what the idle balance would bring */
export const EXAMPLE_DAYS = 30;

/** the test bot's address (games-test.…): the owner looks at staking there on the phone before the server has it */
const STAND = location.hostname.startsWith("games-test.");
/** the staking screen and the profile's card: in the demo and on the test bot until the server has staking (never on the
 *  production bot) */
export const stakingOn = (): boolean => (DEMO && dev("stk") !== "off") || STAND;

/** the stake without a term, since when it stands as it is, the income earned before that, the income taken to the balance;
 *  the stakes on a term (a finished one leaves the list, its stars and income counted in `back` and `before`) */
let staked = 0;
let locked: Locked[] = [];
let since = Date.now();
let before = 0;
let taken = 0;
type Listener = () => void;
const listeners = new Set<Listener>();
const emit = (): void => listeners.forEach((f) => f());
/** called when stars go in or out or income is taken (the ticking itself is read each frame with `totals`) */
export const onStaking = (f: Listener): (() => void) => (listeners.add(f), () => listeners.delete(f));

/** stars a day `amount` staked without a term brings */
export const perDayOf = (amount: number): number => (amount * PER100) / 100;
/** stars a stake of `amount` on a term of `days` brings over its whole term */
export const termIncome = (amount: number, days: number): number => (amount * lockPer100(days)) / 100;
const lockedIncome = (l: Locked, now: number): number => termIncome(l.amount, l.days) * Math.min(1, Math.max(0, now - l.start) / (l.end - l.start));

/** the stakes on a term still running, the nearest end first */
export const lockedList = (): readonly Locked[] => (settle(), locked);

/** terms that ended: their stars go back to the balance, their whole income stays to be taken */
function settle(now = Date.now()): void {
  const over = locked.filter((l) => now >= l.end);
  if (!over.length) return;
  locked = locked.filter((l) => now < l.end);
  for (const l of over) {
    before += termIncome(l.amount, l.days);
    moveStars(l.amount);
  }
  emit();
}

export function totals(now = Date.now()): Totals {
  settle(now);
  let earned = before + perDayOf(staked) * (Math.max(0, now - since) / DAY), perDay = perDayOf(staked), all = staked;
  for (const l of locked) {
    earned += lockedIncome(l, now);
    perDay += termIncome(l.amount, l.days) / l.days;
    all += l.amount;
  }
  return { staked: all, income: Math.max(0, earned - taken), earned, perDay };
}

/** stars that can be taken out now (the stake without a term) */
export const free = (): number => staked;

/** the income so far is set aside, the stake changes by `delta` from now on */
function change(delta: number): void {
  const now = Date.now();
  before += perDayOf(staked) * (Math.max(0, now - since) / DAY);
  since = now;
  staked += delta;
  moveStars(-delta);
  emit();
}

/** Puts `amount` stars in (taken from the balance): any whole number up to the balance (owner 2026-12-19: no limits);
 *  `days` 0 without a term, else for that many days. */
export function stake(amount: number, days = 0): boolean {
  if (amount < 1 || amount > getWallet().stars) return false;
  if (!days) return change(amount), true;
  const now = Date.now();
  locked = [...locked, { amount, days, start: now, end: now + days * DAY }].sort((a, b) => a.end - b.end);
  moveStars(-amount);
  emit();
  return true;
}

/** Takes `amount` stars out of the stake without a term back to the balance (its income so far stays to be taken). */
export function unstake(amount: number): boolean {
  if (amount < 1 || amount > staked) return false;
  change(-amount);
  return true;
}

/** Takes the whole stars of the income to the balance; returns how many (0: less than one star dripped yet). */
export function claim(): number {
  const whole = Math.floor(totals().income);
  if (whole < 1) return 0;
  taken += whole;
  // income goes to the account that can be taken out; a stake's body always comes back to `play`
  moveStars(whole, "out");
  emit();
  return whole;
}

// the demo opens with 1 000 stars without a term for two days and a half and 500 on a 60-day term 18 days in, three stars
// waiting (`&stk=0`: nothing staked)
if (DEMO && dev("stk") !== "0") {
  const now = Date.now();
  staked = 1000;
  since = now - 2.5 * DAY;
  locked = [{ amount: 500, days: 60, start: now - 18 * DAY, end: now + 42 * DAY }]; // not-look: the demo's stake on a term
  taken = Math.floor(totals().earned) - 3;
}
