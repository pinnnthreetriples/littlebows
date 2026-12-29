// The player's numbers beside the wallet and the discount, as the server's state said them last (or the demo and the practice made them
// up): the gifts for the stars spent, the withdrawal eligibility, the wheel's next free try. What is done with them: gifts.ts, withdraw.ts.
import { ApiError, type GiftKind, type ServerGift, type ServerGifts, type ServerState, type ServerWithdraw } from "../api";
import { t } from "../i18n";
import { clock, offerOf, setOffer } from "./offer";
import { forget } from "./requests";
import { roundHere } from "./round";
import { emit, walletFrom } from "./wallet";

// ---- the gifts for the stars spent (server: /api/state `gifts`, /api/gift) ----
const NO_GIFTS: ServerGifts = { spent: 0, items: [] };
let gifts: ServerGifts = NO_GIFTS;
export const giftsNow = (): ServerGifts => gifts;
export const setGifts = (g: ServerGifts): void => void (gifts = g);
/** a paid play moves the counter at once */
export function countSpent(n: number): void {
  const spent = gifts.spent + n;
  gifts = { spent, items: gifts.items.map((g) => (g.state === "save" && spent >= g.goal ? { ...g, state: "ready" } : g)) };
}
export const giftsSpent = (): number => gifts.spent;
/** The gift as it is now; null: the owner has not set it up (its card is not shown). */
export const giftOf = (kind: GiftKind): ServerGift | null => gifts.items.find((g) => g.kind === kind) ?? null;
/** The gift just taken; the screens are told first. */
export function tookGift(kind: GiftKind): ServerGift {
  emit();
  const got = giftOf(kind);
  if (!got) throw new ApiError(t("net.error"), "net");
  return got;
}

// ---- the withdrawal of stars (server: /api/state `withdraw`, /api/withdraw) ----
/** Withdrawal eligibility: `min` is the owner's setting; `available` is the amount withdrawable right now (partial up to the
 *  wagering cap if >= min, else 0); `needDeposit`, `wagerLeft`: what else is asked of the player; `pending`: the stars asked
 *  for that the owner has not sent yet. */
export interface Withdraw { min: number; available: number; needDeposit: boolean; wagerLeft: number; pending: number }
let wd: Withdraw = { min: 500, available: 0, needDeposit: false, wagerLeft: 0, pending: 0 };
export const wdOf = (w: ServerWithdraw): Withdraw => ({
  min: w.min, available: Math.max(0, w.available ?? 0), needDeposit: !!w.need_deposit, wagerLeft: Math.max(0, w.wager_left ?? 0), pending: w.pending ?? 0,
});
/** Its fields told change, the others stay. */
export const setWithdraw = (w: Partial<Withdraw>): void => void (wd = { ...wd, ...w });
export const getWithdraw = (): Withdraw => ({ ...wd });

export const WITHDRAW = "/api/withdraw";
/** the stars asked for before the withdrawal under way */
let askedBefore = Infinity;
/** A withdrawal is asked of the server for the first time (not again after its answer was lost). */
export const withdrawAsked = (): void => void (askedBefore = wd.pending);
/** What the server has taken of it by its own word; 0: nothing it tells of. */
export const withdrawTaken = (): number => Math.max(0, wd.pending - askedBefore);

// ---- the free try ----
/** When the next free try comes, on this page's clock (null: it is here, or the server did not say). */
let freeEnd: number | null = null;
export const setFreeEnd = (end: number | null): void => void (freeEnd = end);
/** Seconds until the next free try (null: unknown, or the try is here). */
export const freeLeft = (): number | null => (freeEnd === null ? null : Math.max(0, Math.ceil(freeEnd - clock())));

/** The server's state is put into every number of the player. */
export function fromState(s: ServerState): void {
  // a coupon won by the round on the table is the hats' to tell first: the plate stays as it is
  const round = roundHere()?.play.result;
  if (!(round?.play && round.prize.kind === "discount" && round.prize.coupon)) setOffer(offerOf(s.offer));
  if (s.withdraw) wd = wdOf(s.withdraw);
  // a withdrawal whose answer was lost: the server has it
  if (withdrawTaken() > 0) forget(WITHDRAW);
  gifts = s.gifts ?? NO_GIFTS;
  // one free try a day for all the games: any of them tells it, or the state itself when only «Барабаны» are open
  const { free_available: free = false, free_resets_in: resets } = s.games[0] ?? s;
  freeEnd = !free && resets && resets > 0 ? clock() + resets : null;
  walletFrom(s, free);
}
