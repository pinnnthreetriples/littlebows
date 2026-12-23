// The game's data: wheel sectors, wallet, keys, and the actions that change them. Every result comes from the
// server (or the demo) FIRST and is stored; the screens only show what is already decided.
import { ApiError, call, DEMO, dev, photo, type HistoryItem, type ServerState } from "./api";
import { setReportsTaken } from "./errors";
import { setEventsTaken } from "./events";
import { askLast, checkHeld } from "./game/deck";
import { demoHistory, demoPhoto, demoWorld } from "./game/demo";
import { fromState } from "./game/numbers";
import { isAsking, setPast } from "./game/plays";
import { asNewcomer } from "./game/practice";
import { practiceRestore } from "./game/practiceSwitch";
import { requestsOpen } from "./game/requests";
import { refresh, remember, setState } from "./game/state";
import { streakGift } from "./game/streak";
import { emit, wallet } from "./game/wallet";
import { buildWheels } from "./game/wheel";

export { chestsOf, chooseChests, chooseSale, saleOf } from "./game/chests";
export { checkHeld, choose, keepHeld, takeHeld } from "./game/deck";
export { demoKeys } from "./game/demo";
export { takeGift } from "./game/gifts";
export { demoGift } from "./game/madeUp";
export { DAY, freeLeft, getWithdraw, giftOf, giftsSpent, type Withdraw } from "./game/numbers";
export { couponLeft, getOffer, offerLeft, type Offer } from "./game/offer";
export { applyWin, askPlay, nextSpin, roomSpin, spin, spinForStars } from "./game/play";
export { deckChoices, last, saveDeckChoice, type SpinResult } from "./game/plays";
export { asNewcomer, inPractice, keysShown, onPractice, pickOf, pickSector, practiceCards, pretending, spinsForNothing, type Pretend } from "./game/practice";
export { alwaysNewcomer, setAlwaysNewcomer, setPractice, setPretend } from "./game/practiceSwitch";
export { payBegun } from "./game/requests";
export { buyTries, methods, packs, topup, topupMax, topupMin, topupPacks, videoUnit } from "./game/shop";
export { gameOf, isNewcomer, isOwner, playerName, refresh, sapperOpen, serverLang, telegramOnly, wasOwner, winsFeed } from "./game/state";
export { streakCoupon, streakGift, streakLanded, takeStreakGift, type StreakGift } from "./game/streak";
export { getWallet, moveOut, onWallet, tryComing, type Account, type Wallet } from "./game/wallet";
export { getRoom, getSectors, wheelChanged, type Sector } from "./game/wheel";
export { enterRoom, withdraw, withdrawSeen } from "./game/withdraw";

let lastWake = 0;

export async function load(): Promise<void> {
  if (DEMO) {
    demoWorld();
    practiceRestore(dev("owner") !== null);
    emit();
    await checkHeld();
    return;
  }
  // the last play is asked beside them: its answer is applied below, once the practice is known (checkHeld)
  const lastAsked = askLast();
  // the owner's switch is asked at once too: its gated endpoint answers 404 while the new game is off for this player
  const [s, hist] = await Promise.all([
    call<ServerState>("/api/state"),
    call<{ items?: unknown[]; next?: number | null }>("/api/wallet/history").catch((e) => {
      if (e instanceof ApiError && e.status === 404) throw e;
      return null;
    }),
  ]);
  setState(s);
  setPast({ historyEmpty: !!hist && Array.isArray(hist.items) && hist.items.length === 0 && !hist.next });
  buildWheels(s);
  fromState(s, s.games.find((x) => x.kind === "wheel")?.free_available ?? false);
  setReportsTaken(s.reports === true);
  remember(s.admin === true);
  practiceRestore(s.admin === true);
  setEventsTaken(s.events === true); // after the practice: the owner's start with it on is not sent
  lastWake = Date.now();
  await checkHeld(lastAsked);
}

/** After a failed action: the confirmed numbers and an undecided deck are read again (the server may have done it all
 * and only the answer was lost). Never throws; true when a deck waits. */
export async function resync(): Promise<boolean> {
  if (DEMO) return checkHeld();
  await refresh().catch(() => undefined);
  return checkHeld();
}

/** Re-reads the wallet until `changed` (the server settles a payment late): 8 times over ~15 s (old watchBalance). */
export function watchWallet(changed: () => boolean): Promise<boolean> {
  const run = async (): Promise<boolean> => {
    for (let i = 0; i < 8; i++) {
      await new Promise<void>((r) => setTimeout(r, i ? 2000 : 800));
      await refresh().catch(() => undefined);
      if (changed()) return true;
    }
    return false;
  };
  const mine = run().finally(() => void (watching === mine && (watching = null)));
  return (watching = mine);
}
let watching: Promise<boolean> | null = null;
/** Only this page knows of it: a paid request without its answer (the next tap sends the same one, a new page would pay again), a
 *  payment on its way, a gift not shown yet. */
export const unsettled = (): boolean => isAsking() || requestsOpen() || watching !== null || streakGift() !== null;
/** After a payment in stars on the top-up sheet: are there `need` stars? They show in the wallet a moment after the sheet has
 * gone, so the payment's watch is waited for. */
export async function starsCome(need: number): Promise<boolean> {
  if (wallet.stars < need) await watching;
  return wallet.stars >= need;
}

/** The server refused a purchase for want of `need` stars: when the page counted enough (they were spent on another device),
 * the wallet is read again. Else the purchase would be asked again after the top-up sheet, and refused, without end. */
export async function recount(need: number): Promise<void> {
  if (wallet.stars >= need) await refresh().catch(() => undefined);
}

/** Back from the background, back on the home, or every 45 s there: the confirmed numbers are read again (another
 * device or the bot may have changed them), and an undecided deck is looked up. Nothing happens while a spin is being
 * asked or shown (`busy`), nor twice within 3 s. */
export async function onReturn(busy: () => boolean): Promise<boolean> {
  if (DEMO || Date.now() - lastWake < 3000 || isAsking() || busy()) return false;
  lastWake = Date.now();
  await refresh().catch(() => undefined);
  return checkHeld();
}

/** The bot's «Вывести» (its profile, the message of the last day) opens the game at the withdrawal: `?open=withdraw`
 *  asks the home for the sheet, once a page. */
let withdrawLink = typeof location !== "undefined" && new URLSearchParams(location.search).get("open") === "withdraw";
export const wantsWithdraw = (): boolean => withdrawLink;
export function withdrawOpened(): void {
  withdrawLink = false;
}
/** The bot's «🎞 Пробники» opens the game with «ВИДЕО БЕСПЛАТНО»: `?open=video` (or the old buttons' `?p=samples`, not the
 *  owner's editor with `&edit=`) asks the home for the sheet, once a page. */
const linkParams = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
let videoLink = linkParams.get("open") === "video" || (linkParams.get("p") === "samples" && !linkParams.has("edit"));
export const wantsFreeVideo = (): boolean => videoLink;
export function freeVideoOpened(): void {
  videoLink = false;
}

let shot: Promise<ImageBitmap | null> | null = null;
/** The player's Telegram photo for the home's avatar and the profile, asked for once (asked again after it did not
 *  come); the demo has none: its player shows the silhouette and the initial. */
export function playerPhoto(): Promise<ImageBitmap | null> {
  shot ??= (DEMO ? demoPhoto() : photo()).then((img) => {
    if (!img) shot = null;
    return img;
  });
  return shot;
}

/** A page of the ledger, newest first: stars (topup, spin, win) and the wheel's wins (won_video, won_tries, won_key,
 * won_discount). `next` is the server's cursor for the page after it, sent back as it came (an opaque string; older
 * servers give a number). */
export async function history(before?: string | number): Promise<{ items: HistoryItem[]; next: string | number | null }> {
  if (asNewcomer()) return { items: [], next: null };
  if (DEMO) return demoHistory();
  const q = before !== undefined && before !== "" ? `?before=${encodeURIComponent(String(before))}` : "";
  return call<{ items: HistoryItem[]; next: string | number | null }>(`/api/wallet/history${q}`).catch(() => ({ items: [], next: null }));
}
