// ---- «ДНИ ПОДРЯД»: the gift of the daily streak (server: services/games/streak.py), given with a play's answer ----
import { DEMO, type Play, type ServerStreakGift } from "../api";
import { better, clock, getOffer, offerOf, setOffer, type Offer } from "./offer";
import { refresh } from "./state";
import { countTries, emit, gain, hidden, NOTHING, setCounts, setHidden, wallet } from "./wallet";

export interface StreakGift { days: number; kind: ServerStreakGift["kind"]; n: number;
  /** a coupon: when it burns, on this page's clock; the percent of a bigger discount the shop would take first (0: none) */
  end?: number; bigger?: number }
let streak: StreakGift | null = null;
let streakOffer: Offer | null = null;
export const dropStreak = (): void => void (streak = streakOffer = null);
/** An expired, used, or unavailable streak coupon (`left === 0`, or no `left` and no active offer) must not open a fake gift sheet. */
function deadCoupon(res: Play, g: ServerStreakGift): boolean {
  return g.kind === "coupon" && (g.left === 0 || (!g.left && !offerOf(res.offer)));
}
/** The gift of this play waits for its window. `hide`: the window opens right after the play, so the numbers wait for it; a gift of
 *  another game is shown on the home, and until then the player must be able to use it. */
export function keepStreak(res: Play, hide: boolean): void {
  const g = res.streak_gift;
  if (!g || seen(res) || deadCoupon(res, g)) return; // an answer sent again after its gift was shown or expired: do not present
  presentStreak(res, g);
  if (hide) setHidden({ tries: g.kind === "try" ? g.amount : 0, stars: g.kind === "stars" ? g.amount : 0, keys: g.kind === "key" ? g.amount : 0 });
  else if (g.kind === "stars") gain(g.amount, "out"); // taken out like the won ones (owner 2026-12-25)
}
/** the last play whose gift had its window: after a reload it is not shown again */
const SHOWN = "lbStreakShown";
let streakPlay = 0;
function seen(res: Play): boolean {
  try {
    return res.play_id === streakPlay || localStorage.getItem(SHOWN) === String(res.play_id);
  } catch {
    return false; // storage off
  }
}
function presentStreak(res: Play, g: ServerStreakGift): void {
  streak = { days: res.streak_days ?? 0, kind: g.kind, n: g.amount };
  streakOffer = g.kind === "coupon" ? offerOf(res.offer) : null;
  if (streakOffer && streakOffer.pct > g.amount) streak.bigger = streakOffer.pct;
  else if (g.left) streak.end = clock() + g.left;
  streakPlay = res.play_id;
}
/** a gift whose window the player never saw (the app was closed before it): the numbers have it already */
export function unseenStreak(res: Play | null): void {
  if (res?.streak_gift && !streak && !seen(res) && !deadCoupon(res, res.streak_gift)) presentStreak(res, res.streak_gift);
}
/** The gift waiting for its window (null: none). */
export const streakGift = (): StreakGift | null => streak;
/** Its window opens: it is shown once. */
export function takeStreakGift(): StreakGift | null {
  const g = streak;
  streak = null;
  try {
    if (g) localStorage.setItem(SHOWN, String(streakPlay));
  } catch {
    /* storage off: it may show again after a reload */
  }
  return g;
}
/** The coupon among the gifts is the player's discount from now on (the home puts its plate in place before it lands). */
export function streakCoupon(): void {
  if (streakOffer) setOffer(better(getOffer(), streakOffer));
  streakOffer = null;
}
/** The gift is in its place: the numbers say it. */
export function streakLanded(): void {
  const tries = hidden.tries;
  setCounts({ keys: wallet.keys + hidden.keys });
  gain(hidden.stars, "out");
  // a withdrawal while these were on their way took them too: only the server knows
  if (hidden.stars && !DEMO) void refresh().catch(() => undefined);
  setHidden(NOTHING);
  // a try on its way is a real play's: counted again from the server's balance
  if (tries) countTries();
  streakCoupon();
  emit();
}
