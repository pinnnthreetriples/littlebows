// Star staking (owner 2026-12-19: «максимально просто»): one flexible stake. The player puts stars in and takes them out
// at any moment; income drips every second, «ЗАБРАТЬ» takes its whole stars to the balance. No plans, no terms. The
// yield is told in stars, never in percent.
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
/** stars a day for every 100 staked */
export const PER100 = 1;
/** stars bought or won can be taken out of the game only after this many days (services/game's withdrawal) */
export const withdrawDays = (): number => getWithdraw().days;
/** the days the window on the way in counts what the idle balance would bring */
export const EXAMPLE_DAYS = 30;

/** the test bot's address (games-test.…): the owner looks at staking there on the phone before the server has it */
const STAND = location.hostname.startsWith("games-test.");
/** the staking screen and the profile's card: in the demo and on the test bot until the server has staking (never on the
 *  production bot) */
export const stakingOn = (): boolean => (DEMO && dev("stk") !== "off") || STAND;

/** the stake, since when it stands as it is, the income earned before that, the income taken to the balance */
let staked = 0;
let since = Date.now();
let before = 0;
let taken = 0;
type Listener = () => void;
const listeners = new Set<Listener>();
const emit = (): void => listeners.forEach((f) => f());
/** called when stars go in or out or income is taken (the ticking itself is read each frame with `totals`) */
export const onStaking = (f: Listener): (() => void) => (listeners.add(f), () => listeners.delete(f));

/** stars a day `amount` staked brings */
export const perDayOf = (amount: number): number => (amount * PER100) / 100;

export function totals(now = Date.now()): Totals {
  const earned = before + perDayOf(staked) * (Math.max(0, now - since) / DAY);
  return { staked, income: Math.max(0, earned - taken), earned, perDay: perDayOf(staked) };
}

/** the income so far is set aside, the stake changes by `delta` from now on */
function change(delta: number): void {
  const now = Date.now();
  before = totals(now).earned;
  since = now;
  staked += delta;
  moveStars(-delta);
  emit();
}

/** Puts `amount` stars in (taken from the balance): any whole number up to the balance (owner 2026-12-19: no limits). */
export function stake(amount: number): boolean {
  if (amount < 1 || amount > getWallet().stars) return false;
  change(amount);
  return true;
}

/** Takes `amount` stars out of the stake back to the balance (its income so far stays to be taken). */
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
  moveStars(whole);
  emit();
  return whole;
}

// the demo opens with 1 000 stars staked for two days and a half, three stars waiting (`&stk=0`: nothing staked)
if (DEMO && dev("stk") !== "0") {
  staked = 1000;
  since = Date.now() - 2.5 * DAY;
  taken = Math.floor(totals().earned) - 3;
}
