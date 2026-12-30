// The player's wallet as the page counts it: tries, keys and the two accounts of stars. Written only here: the server's answers, the demo
// and the owner's practice change it through these functions.
import type { ServerState } from "../api";

/** The player's stars on two accounts (owner 2026-12-19, the casino's rule): `play` — topped up, or given by the older
 * rule; it plays but is never staked or taken out; `out` — won in the games, given for days in a row, the staking's income and a stake come back; it
 * is taken out by the withdrawal's window. `stars` is their sum: tries are bought with both, from `play` first, then from `out`; a stake
 * is from `out` alone. */
export interface Wallet { tries: number; stars: number; play: number; out: number; keys: number; won: number; free: boolean; price: number }
/** the account stars go to: `play` (top-ups) or `out` (wins, gifts, the staking's income, a stake's body) */
export type Account = "play" | "out";
type Listener = (w: Wallet) => void;

const wallet: Wallet = { tries: 0, stars: 0, play: 0, out: 0, keys: 0, won: 0, free: false, price: 25 };
/** the wallet to read: a write of it in another file does not compile */
const seen: Readonly<Wallet> = wallet;
export { seen as wallet };
const listeners = new Set<Listener>();
/** what the server has given already and the numbers do not say yet: it shows once the gift has flown to its place */
const hidden = { tries: 0, stars: 0, keys: 0 };
const seenHidden: Readonly<typeof hidden> = hidden;
export { seenHidden as hidden };
export const setHidden = (n: typeof hidden): void => void Object.assign(hidden, n);
/** nothing is on its way */
export const NOTHING = { tries: 0, stars: 0, keys: 0 };
/** What a spin of «Барабаны» won and its screen has not told yet: the server's numbers have it, those of the page say it once it is seen
 *  there. Apart from `hidden`, which is the daily gift's. */
const untold = { stars: 0, tries: 0 };

/** Monotonic counter bumped whenever the shared tries balance hits 0 or leaves 0 anywhere in the app. */
let zeroEpoch = 0;
let wasZero = true;
function trackTries(): void {
  if (wallet.tries < 1) {
    if (!wasZero) zeroEpoch++;
    wasZero = true;
  } else if (wasZero) {
    wasZero = false;
    zeroEpoch++;
  }
}
export const triesZeroEpoch = (): number => zeroEpoch;

export const emit = () => {
  trackTries();
  listeners.forEach((f) => f({ ...wallet }));
};
export const onWallet = (f: Listener): (() => void) => (listeners.add(f), () => listeners.delete(f));
export const getWallet = (): Wallet => ({ ...wallet });
/** `n` stars spent: from `play` first, then from `out` */
export function spend(n: number): void {
  const a = Math.min(wallet.play, n);
  wallet.play -= a;
  wallet.out = Math.max(0, wallet.out - (n - a));
  wallet.stars = wallet.play + wallet.out;
}
export function gain(n: number, to: Account): void {
  wallet[to] += n;
  wallet.stars = wallet.play + wallet.out;
}
/** A server's answer that tells the sum alone (`stars_balance`): the change is spent by the rule, or added to `to`. */
export function setTotal(total: number, to: Account): void {
  const d = total - hidden.stars - untold.stars - wallet.stars;
  if (d < 0) spend(-d);
  else gain(d, to);
}
/** The two accounts as the server will send them; until it does (`/api/state` without `wallet`), the whole balance is `out`:
 * today's server lets the whole balance be taken out. */
function accountsOf(s: ServerState): void {
  wallet.play = s.wallet?.play ?? 0;
  wallet.out = Math.max(0, (s.wallet?.out ?? s.stars ?? 0) - hidden.stars);
  // spent meanwhile on another device: there is no more to tell of than is left
  untold.stars = Math.min(untold.stars, wallet.out);
  wallet.out -= untold.stars;
  wallet.stars = wallet.play + wallet.out;
}
/** The tries as the server counts them; the free one of the day is one more. */
export function setTries(balance: number): void {
  untold.tries = Math.min(untold.tries, Math.max(0, balance));
  told = balance;
  countTries();
}
/** The tries a video can be paid with: the day's free one is for a play alone. */
export const triesToPay = (): number => Math.max(0, wallet.tries - (wallet.free ? 1 : 0));
/** The numbers have these already: they wait for the player to see them won (`tellWon`). */
export function holdWon(stars: number, tries: number): void {
  const s = Math.min(stars, wallet.out), n = Math.min(tries, wallet.tries);
  gain(-s, "out");
  wallet.tries -= n;
  untold.stars += s;
  untold.tries += n;
  trackTries();
}
/** So many of them are seen. It says whether there were any. */
export function tellWon(stars: number, tries: number): boolean {
  const s = Math.min(stars, untold.stars), n = Math.min(tries, untold.tries);
  if (!s && !n) return false;
  untold.stars -= s;
  untold.tries -= n;
  wallet.tries += n;
  gain(s, "out");
  trackTries();
  return true;
}

/** stars to or from the account that can be taken out, and no other, by the client's own simulation (staking,
 *  services/staking.ts: only won stars are staked, and they come back where they were; demo only for now) */
export function moveOut(delta: number): void {
  wallet.out = Math.max(0, wallet.out + delta);
  wallet.stars = wallet.play + wallet.out;
  emit();
}
/** a gift try is on its way to the counter: the next spin will be free */
export const tryComing = (): boolean => hidden.tries > 0;
/** the balance of tries the server told last, and the won ones still waiting for their window, by play */
let told = 0;
const pocket = new Map<number, number>();
/** The tries the counter shows: the server's balance less what waits for a window, for the reels or a gift's flight, and the free one. */
export function countTries(): void {
  let waiting = hidden.tries + untold.tries;
  for (const n of pocket.values()) waiting += n;
  wallet.tries = Math.max(0, told - waiting) + (wallet.free ? 1 : 0);
  trackTries();
}
/** A play's answer: the balance with what it won, which shows only once its window is up (`openPocket`). */
export function playedTries(balance: number, playId: number, won: number): void {
  told = balance;
  if (won > 0) pocket.set(playId, won);
  countTries();
}
export function openPocket(playId: number): void {
  if (pocket.delete(playId)) countTries();
}
/** The wallet as the server's state says it. */
export function walletFrom(s: ServerState, free: boolean): void {
  wallet.free = !!free;
  setTries(s.tries.balance);
  accountsOf(s);
  wallet.keys = (s.keys ?? 0) - hidden.keys;
  wallet.won = s.won_total ?? 0;
  wallet.price = s.tries.price_stars ?? s.spin_price ?? 25;
  emit();
}
/** Tries, keys and the free try, as an answer tells them; the stars go through the functions above alone. */
export const setCounts = (n: Partial<Pick<Wallet, "tries" | "keys" | "free">>): void => {
  Object.assign(wallet, n);
  trackTries();
};
/** The topped-up stars after a withdrawal. */
export function setPlay(n: number): void {
  wallet.play = Math.max(0, n);
  wallet.stars = wallet.play + wallet.out;
}
/** The won stars after a withdrawal. */
export function setOut(n: number): void {
  wallet.out = Math.max(0, n);
  wallet.stars = wallet.play + wallet.out;
}
/** All the numbers of a made-up player (the demo's, the practice's). */
export const setWallet = (n: Partial<Wallet>): void => {
  Object.assign(wallet, n);
  trackTries();
};
