// What a play, a choice or a payment comes to where no server is asked: in the demo (demo.ts) and in the owner's practice (practice.ts). The
// page takes the price and gives the win on its own numbers. Nothing of it may reach the server: this file imports no way to ask it
// (tests/unit/game-parts.test.ts); practice.ts alone reads its pieces and prices. The functions for real money call it in their first lines.
import type { Prize } from "../../design/catalog";
import { ApiError, DEMO, dev, type ChestChoice, type Chests, type GiftKind, type Sale, type SaleAction, type ServerGift } from "../api";
import { t } from "../i18n";
import { DEMO_CHESTS, DEMO_GIFTS, DEMO_HOURS, demoMoved, demoRefuse } from "./demo";
import { countSpent, DAY, getWithdraw, giftsNow, setGifts, setWithdraw, tookGift } from "./numbers";
import { better, clock, getOffer, setOffer } from "./offer";
import { dropDeck, last, setLast, type SpinResult } from "./plays";
import { inPractice, pickOf, practiceLoad, practiceNow, practicePeeks, practiceShuffle, pretending, spinsForNothing, videoStars } from "./practice";
import { emit, gain, setCounts, setOut, spend, triesToPay, wallet } from "./wallet";
import { getRoom, getSectors } from "./wheel";

// ---- a play and its win ----
/** the gift of the demo and of a made-up player */
export function demoGift(kind: string, n: number): void {
  if (!DEMO && !pretending()) return;
  if (kind === "try") setCounts({ tries: wallet.tries + n });
  else if (kind === "stars") gain(n, "out");
  else if (kind === "key") setCounts({ keys: wallet.keys + n });
  else if (kind === "coupon") setOffer(better(getOffer(), { pct: n, end: clock() + DEMO_HOURS * 3600, scope: "video", unit: videoStars() }));
  emit();
}

/** «Барабаны» in the demo and in the practice (services/reels/demo.ts): the made-up player's numbers change by so many. The owner's own never do. */
export function reelsHere(by: { tries?: number; stars?: number; keys?: number }): void {
  if (spinsForNothing() || (!DEMO && !pretending())) return;
  const { tries = 0, stars = 0, keys = 0 } = by;
  setCounts({ tries: wallet.tries + tries, keys: wallet.keys + keys });
  if (stars < 0) spend(-stars);
  else gain(stars, "out");
  emit();
}

/** what the play costs (play.ts `nextSpin`) */
type Mode = "try" | "stars" | "none";

/** A play of the demo or of a made-up player: its price is taken here, on the page. */
function payHere(mode: Mode): void {
  if (mode === "none") throw new ApiError("no tries", "no_tries", 400);
  if (mode === "try") {
    setCounts({ tries: wallet.tries - 1, free: false });
  } else {
    spend(wallet.price);
    countSpent(wallet.price);
  }
  emit();
}
/** The practice's play: a made-up player pays with his numbers, the owner himself nothing. */
export function practicePlay(mode: Mode): { play: null; prize: null; paid: boolean } {
  if (pretending()) payHere(mode);
  setLast(null);
  // every practice play shows other pieces: the ones at hand shuffled now, a new random set asked for the next plays
  // (owner 2026-12-19: the chests showed the same three pieces every time until the page was reloaded)
  practiceShuffle();
  void practiceLoad();
  return { play: null, prize: null, paid: pretending() && mode === "stars" };
}
export function demoPlay(mode: Mode): { play: null; prize: null; paid: boolean } {
  payHere(mode);
  setLast(null);
  return { play: null, prize: null, paid: mode === "stars" };
}
/** The sector a made-up spin stops on: the picked one, the address's (`&to=`), else by chance. */
export function spinHere(paid: boolean): SpinResult {
  const sectors = getSectors();
  const forced = pickOf("wheel") ?? (dev("to") !== null ? Number(dev("to")) : null);
  const index = forced !== null ? Math.max(0, Math.min(sectors.length - 1, forced)) : Math.floor(Math.random() * sectors.length);
  return { index, prize: sectors[index].prize, play: null, paid, wallet: { ...wallet } };
}
/** The win of a made-up play (play.ts `applyWin`). */
export function winHere(r: SpinResult): void {
  if (spinsForNothing()) return; // the practice gives nothing: the win window shows the prize, the numbers stay
  if (r.prize.kind === "ticket") setCounts({ tries: wallet.tries + r.prize.n });
  if (r.prize.kind === "discount" && r.prize.coupon) setOffer(better(getOffer(), { pct: r.prize.n, end: clock() + DEMO_HOURS * 3600, scope: "video", unit: videoStars() }));
  emit();
}
/** The room's spin of the owner himself, and of the demo or a made-up player: a key is spent and the stars are won on the page. */
export function roomForNothing(): { index: number; prize: Prize; res: null } {
  // the balance stays the real one: the practice gives nothing
  const roomSectors = getRoom();
  const index = pickOf("room") ?? Math.floor(Math.random() * roomSectors.length);
  return { index, prize: roomSectors[index], res: null };
}
export function roomHere(): { index: number; prize: Prize; res: null } {
  const roomSectors = getRoom();
  const index = pickOf("room") ?? (dev("to") !== null ? Number(dev("to")) : Math.floor(Math.random() * roomSectors.length));
  setCounts({ keys: wallet.keys - 1 });
  gain(roomSectors[index].n, "out");
  emit();
  return { index, prize: roomSectors[index], res: null };
}

// ---- the chests: a won video's three, a discount's ----
/** the tries the two others of a win cost: the bot's in the practice, the demo's own */
const chestsPrice = (): number => (inPractice() && practiceNow().chest_price) || DEMO_CHESTS.price;
export const practiceChests = (prize: Prize): Chests | null =>
  prize.kind === "video" && prize.n === 1 ? { count: 3, price: chestsPrice(), left: DEMO_CHESTS.left, peeks: practicePeeks(3) } : null;
// demo: `&cards=N` asks for a deck of N cards instead
export const demoChests = (prize: Prize): Chests | null => (prize.kind === "video" && prize.n === 1 && dev("cards") === null ? DEMO_CHESTS : null);

/** Videos of the chests are paid with tries (services/games/video_price.py). */
function payTries(n: number): void {
  if (triesToPay() < n) throw new ApiError(t("trio.needTries", { n: n - triesToPay() }), "no_tries", 400);
  setCounts({ tries: wallet.tries - n });
}
/** What the choice costs or brings, counted on the page (the demo, a made-up player). */
function chestsHere(action: string): void {
  if (action === "sell") setCounts({ keys: wallet.keys + 1 });
  emit();
}
type ChestAction = "one" | "some" | "all" | "sell" | "rest" | "skip";
/** the chests a made-up player has taken of the three on the screen: the first is free, the others one price each */
let mine: number[] = [];
function takeHere(action: ChestAction, chest: number | null, chests: readonly number[], price: number, pays: boolean): number[] {
  if (action === "sell" || action === "skip") return mine;
  const left = [0, 1, 2].filter((i) => !mine.includes(i)), want = action === "one" ? (chest === null ? [] : [chest]) : action === "some" ? left.filter((i) => chests.includes(i)) : left;
  if (pays) payTries((price / 2) * (want.length - (mine.length ? 0 : 1)));
  return (mine = [...mine, ...want].sort((a, b) => a - b));
}
export function practiceChoice(action: ChestAction, chest: number | null, chests: readonly number[] = []): ChestChoice {
  const taken = takeHere(action, chest, chests, chestsPrice(), pretending());
  if (pretending()) chestsHere(action);
  // the owner himself pays nothing: «all» and «rest» open as if the stars were there; the two others wait when there are pieces
  return answerHere(action, chest, taken);
}
export function demoChoice(action: ChestAction, chest: number | null, chests: readonly number[] = []): ChestChoice {
  const taken = takeHere(action, chest, chests, DEMO_CHESTS.price, true);
  chestsHere(action);
  sessionStorage.setItem("lbDemoTrioDone", "1");
  return answerHere(action, chest, taken);
}
function answerHere(action: ChestAction, chest: number | null, taken: number[]): ChestChoice {
  const rest = action === "skip" ? "gone" : action === "sell" ? null : taken.length === 3 ? "taken" : "held", outcome = action === "all" || action === "sell" ? action : "one";
  if (rest !== "held") mine = [];
  return { outcome, chest, keys: wallet.keys, tries: triesToPay(), rest, taken };
}

// ---- the chests of a «Скидка» sector (server: services/games/sale.py) ----
/** the server's price after the discount (services/games/video_price.py `less`): whole tries, never free */
const takeOff = (price: number, pct: number): number => Math.max(1, Math.floor((price * (100 - pct)) / 100));
/** the made-up sale of the demo and the practice: nothing reaches the server */
let fakeSale: Sale | null = null;
export const saleIsHere = (): boolean => fakeSale !== null;
/** A real sale is on the screen now. */
export const noSaleHere = (): void => void (fakeSale = null);
export function saleHere(prize: Prize): Sale {
  const price = chestsPrice() / 2, taken = prize.had ?? []; // one video of the two that «open all» sells
  fakeSale = { percent: prize.n, price, unit: takeOff(price, prize.n), state: taken.length ? "rest" : "held", chest: null, bought: taken.length, taken, count: 3, peeks: inPractice() ? practicePeeks(3) : [] };
  return fakeSale;
}
/** the server's rule (services/games/sale.py) for the demo and the practice: any chest still offered, in any order */
export function fakeChoice(action: SaleAction, chest: number | null, chests: readonly number[] = []): Sale {
  const s: Omit<Sale, "taken"> & Partial<Pick<Sale, "taken">> = fakeSale ?? { percent: 0, price: 0, unit: 0, state: "done", chest: null, bought: 0 };
  const count = s.count ?? 3, taken = s.taken ?? [], open = s.state !== "done";
  const left = Array.from({ length: count }, (_, i) => i).filter((i) => !taken.includes(i));
  const one = action === "one" && open && chest !== null && left.includes(chest);
  const some = action === "some" && open && chests.length > 0 && chests.every((c) => left.includes(c));
  const bought = one ? [chest] : some ? [...chests] : (action === "all" && s.state === "held") || (action === "rest" && s.state === "rest") ? left : [];
  const n = bought.length;
  if (n && !spinsForNothing()) payTries(s.unit * n);
  const now = [...taken, ...bought].sort((a, b) => a - b);
  const state = action === "skip" || now.length === count ? "done" : n ? "rest" : s.state;
  const next: Sale = { ...s, bought: s.bought + n, taken: now, chest: one ? chest : s.chest, state, tries: triesToPay() };
  fakeSale = next.state === "done" ? null : next;
  emit();
  return next;
}

// ---- the deck, the payments, the gift, the withdrawal ----
/** `sold` cards of a made-up deck give a made-up player their keys. */
export function practiceSell(sold: number): number {
  setLast(null);
  if (pretending()) setCounts({ keys: wallet.keys + sold });
  emit();
  return wallet.keys;
}
export function demoSell(sold: number): number {
  const lastPlay = last();
  if (DEMO && lastPlay) {
    dropDeck(lastPlay.play_id);
    try {
      localStorage.setItem("lbDemoHeldDone", "1");
    } catch {
      /* storage off */
    }
  }
  setCounts({ keys: wallet.keys + sold });
  emit();
  return wallet.keys;
}

/** `stars`: paid with the game's own ones */
export function triesHere(count: number, stars = 0): { url?: string } {
  demoRefuse();
  spend(stars);
  setCounts({ tries: wallet.tries + count });
  emit();
  return {};
}
export function topupHere(stars: number): { url?: string } {
  demoRefuse();
  gain(stars, "play");
  emit();
  return {};
}

export const giftSlow = (): Promise<unknown> => new Promise((r) => setTimeout(r, DEMO_GIFTS.slow));
export function giftHere(kind: GiftKind): ServerGift {
  if (DEMO && dev("gifterr") === "1") throw new ApiError(t("net.error"), "net");
  const gifts = giftsNow();
  setGifts({ ...gifts, items: gifts.items.map((g) => (g.kind === kind ? { ...g, state: "taken", url: DEMO && kind === "full" ? DEMO_GIFTS.url : null } : g)) });
  return tookGift(kind);
}
export function withdrawHere(): number {
  const w = getWithdraw();
  demoRefuse();
  if (w.state !== "ready") throw new ApiError(t("wd.notReady"), "not_ready", 400);
  if (wallet.out < w.min) throw new ApiError(t("wd.short", { n: w.min - wallet.out }), "below_min", 400);
  const n = wallet.out;
  setOut(0);
  setWithdraw({ state: "none", ask: false, pending: w.pending + n });
  if (DEMO) demoMoved(n);
  emit();
  return n;
}
/** The room's window opens for a made-up player, and in the demo. */
export function pretendRoom(): boolean {
  // the server's rule for the made-up player: a key and no window yet
  if (getWithdraw().state !== "none" || wallet.keys <= 0) return false;
  setWithdraw({ state: "run", end: clock() + getWithdraw().days * DAY, ask: false });
  emit();
  return true;
}
let demoOpened = false;
export function demoRoom(): boolean {
  if (dev("wdnew") !== "1" || demoOpened || getWithdraw().state !== "none" || wallet.keys <= 0) return false;
  demoOpened = true;
  setWithdraw({ state: "run", end: clock() + getWithdraw().days * DAY, ask: false });
  emit();
  return true;
}
