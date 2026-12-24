// The player's numbers beside the wallet and the discount, as the server's state said them last (or the demo and the practice made them
// up): the gifts for the stars spent, the window of the withdrawal, the wheel's next free try. What is done with them: gifts.ts, withdraw.ts.
import { ApiError, type GiftKind, type ServerGift, type ServerGifts, type ServerState, type ServerWithdraw, type WithdrawState } from "../api";
import { t } from "../i18n";
import { clock, offerOf, setOffer } from "./offer";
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
/** The window of the withdrawal: «none» — not opened yet (or the stars were taken out), «run» — open, its days go by,
 *  «ready» — the days are over, the whole balance can be taken out. `end` is on this page's clock; `days` and `min` are
 *  the owner's settings; `ask`: the window of the last day is still to be shown. Time is the server's: it says seconds left. */
export interface Withdraw { state: WithdrawState; end: number; days: number; min: number; ask: boolean; needDeposit: boolean; wagerLeft: number }
/** seconds in a day */
export const DAY = 86400;
let wd: Withdraw = { state: "none", end: 0, days: 21, min: 500, ask: false, needDeposit: false, wagerLeft: 0 };
export const wdOf = (w: ServerWithdraw): Withdraw => ({ state: w.state, end: clock() + Math.max(0, w.left), days: w.days, min: w.min, ask: !!w.ask, needDeposit: !!w.need_deposit, wagerLeft: Math.max(0, w.wager_left ?? 0) });
/** Its fields told change, the others stay. */
export const setWithdraw = (w: Partial<Withdraw>): void => void (wd = { ...wd, ...w });
/** The window now: «run» whose time is over reads as «ready» until the server says it. */
export function getWithdraw(): Withdraw & { left: number } {
  const left = Math.max(0, Math.ceil(wd.end - clock()));
  return { ...wd, state: wd.state === "run" && left === 0 ? "ready" : wd.state, left };
}

// ---- the free try ----
/** When the wheel's next free try comes, on this page's clock (null: it is here, or the server did not say). */
let freeEnd: number | null = null;
export const setFreeEnd = (end: number | null): void => void (freeEnd = end);
/** Seconds until the next free try of the wheel (null: unknown, or the try is here). */
export const freeLeft = (): number | null => (freeEnd === null ? null : Math.max(0, Math.ceil(freeEnd - clock())));

/** The server's state is put into every number of the player. */
export function fromState(s: ServerState, free: boolean): void {
  setOffer(offerOf(s.offer));
  if (s.withdraw) wd = wdOf(s.withdraw);
  gifts = s.gifts ?? NO_GIFTS;
  const resets = s.games.find((x) => x.kind === "wheel")?.free_resets_in;
  freeEnd = !free && resets && resets > 0 ? clock() + resets : null;
  walletFrom(s, free);
}
