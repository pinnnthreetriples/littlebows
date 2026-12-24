// A play for real money: what it costs, the request that must not be paid twice, the sector it stops on, its win; and the room's spin for a key.
// The demo and the owner's practice leave each of them in one line, for madeUp.ts.
import { prizeOf, samePrize, type Prize } from "../../design/catalog";
import { ApiError, call, DEMO, requestId, type Play, type RoomSpin } from "../api";
import { landOn } from "../retry";
import { demoPlay, practicePlay, roomForNothing, roomHere, spinHere, winHere } from "./madeUp";
import { deckLeft } from "./deck";
import { countSpent, giftsSpent, setWithdraw, wdOf } from "./numbers";
import { offerOf, setOffer } from "./offer";
import { isAsking, prizeOfPlay, setAsking, setLast, setPast, type SpinResult } from "./plays";
import { inPractice, spinsForNothing } from "./practice";
import { isLost, paid, playKey, wrote } from "./requests";
import { keepStreak } from "./streak";
import { emit, hidden, setCounts, setTotal, setTries, tryComing, wallet, walletReads } from "./wallet";
import { getRoom, getSectors, noteEditedWheel, wheelGame, wheelTier } from "./wheel";

/** What the next spin costs: a try, stars, or nothing possible. */
export function nextSpin(): "try" | "stars" | "none" {
  if (spinsForNothing() || wallet.tries > 0) return "try";
  if (wallet.stars >= wallet.price) return "stars";
  return "none";
}
/** The next spin will cost stars, those of a gift on their way counted: the button must say so. Chests left undecided open first, for nothing. */
export const spinForStars = (): boolean => !deckLeft() && nextSpin() !== "try" && !tryComing() && wallet.stars + hidden.stars >= wallet.price;

/** One play of a game: a try or stars are spent, the server decides. Every game goes through here, so the wallet, the last
 *  play and a lost answer are kept in one place. The demo answers `play: null` (the game's own demo decides then). Throws
 *  ApiError no_tries/no_stars. */
export function askPlay(game: number, tier: number): Promise<{ play: Play | null; prize: Prize | null; paid: boolean }> {
  return alone(async () => {
    const mode = nextSpin();
    if (inPractice()) return practicePlay(mode);
    if (DEMO) return demoPlay(mode);
    const res = await paid<Play>("/api/play", () => ({ game_id: game, tier_id: tier, request_id: requestId(), deck: true, ...(mode === "stars" ? { pay: "stars", price: wallet.price } : {}) }), `/api/play:${game}`);
    setLast(res);
    took(res, game === wheelGame());
    readsAtPlay = walletReads();
    emit();
    return { play: res, prize: prizeOfPlay(res), paid: mode === "stars" };
  });
}
/** One play at a time, whatever the game (reels.ts too). Throws ApiError busy. */
export async function alone<T>(ask: () => Promise<T>): Promise<T> {
  if (isAsking()) throw new ApiError("busy", "busy");
  setAsking(true);
  setPast({ played: true });
  try {
    return await ask();
  } finally {
    setAsking(false);
  }
}
/** The answer of a play is in the numbers. `hideGift`: the window of its daily gift opens right after it (streak.ts). */
export function took(res: Play, hideGift: boolean): void {
  wrote();
  keepStreak(res, hideGift);
  if (res.free) setCounts({ free: false });
  // the try is spent now; won tries arrive with the win window (applyWin)
  setTries(res.tries - res.won_tries);
  setTotal(res.stars_balance, "out");
  if (res.keys !== undefined) setCounts({ keys: res.keys - hidden.keys });
  // a bought try counts too, by what its pack cost: only the server knows
  if (res.gifts_spent !== undefined) countSpent(res.gifts_spent - giftsSpent());
}

/** A play of this game (the wheel's) whose answer was lost: asked again it is the same play, already paid for or free to be. */
export const playLost = (game = wheelGame()): boolean => isLost(playKey(game));

/** Asks for a spin. Resolves with the decided sector BEFORE any animation. Throws ApiError no_tries/no_stars. */
export async function spin(): Promise<SpinResult> {
  const { play: res, prize, paid } = await askPlay(wheelGame(), wheelTier());
  if (!res || !prize) return spinHere(paid);
  const sectors = getSectors();
  let index = sectors.findIndex((s, i) => (res.sector == null ? res.prize_id !== null && s.ids.includes(res.prize_id) : (s.index ?? i) === res.sector));
  if (index < 0) index = res.params?.segment ?? 0;
  // the server's sector of a wheel edited since this one was built: the wheel lands on a sector that shows the prize
  // won (the win window always shows the play's own prize), and the edited wheel is read for the next start
  if (!sectors[index] || !samePrize(sectors[index].prize, prize)) {
    const same = sectors.findIndex((s) => samePrize(s.prize, prize));
    if (same >= 0) index = same;
    index = Math.max(0, Math.min(sectors.length - 1, index));
    noteEditedWheel();
  }
  return { index, prize, play: res, paid, wallet: { ...wallet } };
}

let readsAtPlay = 0;
/** The win window opens: numbers the win adds become visible (before the window reads them), the server learns the
 * prize was shown. */
export function applyWin(r: SpinResult): void {
  if (!r.play) return winHere(r);
  // a state read since the play has the won tries already, and those bought meanwhile too
  if (walletReads() === readsAtPlay) setTries(r.play.tries);
  // a play that won a discount says which one the player has now (it may be a bigger one he had before)
  if (r.play.offer) setOffer(offerOf(r.play.offer));
  emit();
  if (!r.play.held) call("/api/play/shown", { order_id: r.play.order_id, play_id: r.play.play_id }).catch(() => undefined);
}

const ROOM_SPIN = "/api/room/spin";
let keysBefore = 0;
/** A spin of the room whose answer was lost. «made»: the server took its key, so asked again it answers with that spin's prize;
 *  «asked»: it is not known to have taken it; null: there is none. */
export const roomSpinLost = (): "made" | "asked" | null => (!isLost(ROOM_SPIN) ? null : wallet.keys < keysBefore ? "made" : "asked");
/** `opened`: this spin started the window of the withdrawal (the entry's own request was lost) */
export async function roomSpin(): Promise<{ index: number; prize: Prize; res: RoomSpin | null; opened?: boolean }> {
  if (spinsForNothing()) return roomForNothing();
  if (wallet.keys <= 0 && !isLost(ROOM_SPIN)) throw new ApiError("no keys", "no_keys", 400);
  if (DEMO || inPractice()) return roomHere();
  if (!isLost(ROOM_SPIN)) keysBefore = wallet.keys;
  const res = await paid<RoomSpin>(ROOM_SPIN, () => ({ request_id: requestId() }));
  wrote();
  if (res.withdraw) setWithdraw(wdOf(res.withdraw));
  setCounts({ keys: res.keys - hidden.keys });
  setTotal(res.stars_balance, "out");
  emit();
  // the prize is the server's amount, never the sector's of a wheel drawn before the owner edited the room: the wheel
  // lands on a sector that shows it, and the edited room is read for the next start
  const roomSectors = getRoom();
  const at = landOn(roomSectors.map((p) => p.n), res.index, res.stars);
  if (at !== res.index) noteEditedWheel();
  const opened = !!res.opened_now;
  if (at >= 0) return { index: at, prize: roomSectors[at], res, opened };
  return { index: Math.max(0, Math.min(roomSectors.length - 1, res.index)), prize: prizeOf({ stars: res.stars }), res, opened };
}
