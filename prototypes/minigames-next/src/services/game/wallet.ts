// The player's wallet as the page counts it: tries, keys and the two accounts of stars. Written only here: the server's answers, the demo
// and the owner's practice change it through these functions.
import type { ServerState } from "../api";

/** The player's stars on two accounts (owner 2026-12-19, the casino's rule): `play` — topped up and free; it plays but is
 * never staked or taken out; `out` — won in the games, the staking's income and a stake come back; it plays, stakes and
 * is taken out by the withdrawal's window. `stars` is their sum. A bet takes from `play` first, then from `out`; a stake
 * from `out` alone. */
export interface Wallet { tries: number; stars: number; play: number; out: number; keys: number; won: number; free: boolean; price: number }
/** the account stars go to: `play` (top-ups, free stars) or `out` (wins, the staking's income, a stake's body) */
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

export const emit = () => listeners.forEach((f) => f({ ...wallet }));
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
  const d = total - hidden.stars - wallet.stars;
  if (d < 0) spend(-d);
  else gain(d, to);
}
/** The two accounts as the server will send them; until it does (`/api/state` without `wallet`), the whole balance is `out`:
 * today's server lets the whole balance be taken out. */
function accountsOf(s: ServerState): void {
  wallet.play = Math.max(0, (s.wallet?.play ?? 0) - (s.wallet ? hidden.stars : 0));
  wallet.out = s.wallet?.out ?? Math.max(0, (s.stars ?? 0) - hidden.stars);
  wallet.stars = wallet.play + wallet.out;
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
/** The tries the counter shows: the server's balance less what waits for a window or a gift's flight, and the free one. */
export function countTries(): void {
  let waiting = hidden.tries;
  for (const n of pocket.values()) waiting += n;
  wallet.tries = Math.max(0, told - waiting) + (wallet.free ? 1 : 0);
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
  told = s.tries.balance;
  countTries();
  accountsOf(s);
  wallet.keys = (s.keys ?? 0) - hidden.keys;
  wallet.won = s.won_total ?? 0;
  wallet.price = s.tries.price_stars ?? s.spin_price ?? 25;
  emit();
}
/** Tries, keys and the free try, as an answer tells them; the stars go through the functions above alone. */
export const setCounts = (n: Partial<Pick<Wallet, "tries" | "keys" | "free">>): void => void Object.assign(wallet, n);
/** The won stars after a withdrawal: only `out` is taken out. */
export function setOut(n: number): void {
  wallet.out = n;
  wallet.stars = wallet.play + wallet.out;
}
/** The player's tries as an answer tells them (`balance`: without the day's free one, which is counted among the page's). */
export function setTries(balance: number): void {
  told = balance;
  countTries();
}
/** The tries a video can be paid with: the day's free one is for a play alone. */
export const triesToPay = (): number => Math.max(0, wallet.tries - (wallet.free ? 1 : 0));
/** All the numbers of a made-up player (the demo's, the practice's). */
export const setWallet = (n: Partial<Wallet>): void => void Object.assign(wallet, n);
