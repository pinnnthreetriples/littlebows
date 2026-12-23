// The game's data: wheel sectors, wallet, keys, and the actions that change them. Every result comes from the
// server (or the demo) FIRST and is stored; the screens only show what is already decided.
import { type Prize } from "../design/catalog";
import { ApiError, call, DEMO, dev, isRetryable, once, photo, requestId, type ChestAnswer, type Chests, type HistoryItem, type Play, type Sale, type SaleAction, type GiftKind, type ServerGift, type ServerGifts, type ServerState, type ServerWithdraw, writesDone } from "./api";
import { setReportsTaken } from "./errors";
import { setEventsTaken } from "./events";
import { DEMO_GIFTS, DEMO_HOURS, DEMO_PACKS, demoDeck, demoHeld, demoHistory, demoNumbers, demoPhoto, demoWorld } from "./game/demo";
import { demoChests, demoChoice, demoRoom, demoSell, fakeChoice, giftHere, giftSlow, noSaleHere, practiceChests, practiceChoice, practiceSell, pretendRoom, saleHere, saleIsHere, topupHere, triesHere, withdrawHere } from "./game/madeUp";
import { DAY, fromState, giftsNow, setFreeEnd, setGifts, setWithdraw, tookGift, wdOf } from "./game/numbers";
import { clock, getOffer, offerOf, setOffer,  } from "./game/offer";
import { dropDeck, isAsking, last, prizeOfPlay, setLast, setPast, type SpinResult } from "./game/plays";
import { asNewcomer, dropPicks, inPractice, practiceLoad, practiceNow, pretending, setPlayer, spinsForNothing, switchPractice, tellPractice, videoStars, type Pretend } from "./game/practice";
import { forgetPlays, paid, requestsOpen, wrote } from "./game/requests";
import { isOwner, refresh, remember, serverState, setState, telegramOnly } from "./game/state";
import { dropStreak, streakGift, unseenStreak } from "./game/streak";
import { emit, hidden, NOTHING, setCounts, setHidden, setOut, setTotal, setWallet, wallet } from "./game/wallet";
import { buildWheels, getSectors,  } from "./game/wheel";

export { demoKeys } from "./game/demo";
export { demoGift } from "./game/madeUp";
export { DAY, freeLeft, getWithdraw, giftOf, giftsSpent, type Withdraw } from "./game/numbers";
export { couponLeft, getOffer, offerLeft, type Offer } from "./game/offer";
export { applyWin, askPlay, nextSpin, roomSpin, spin, spinForStars } from "./game/play";
export { deckChoices, last, saveDeckChoice, type SpinResult } from "./game/plays";
export { asNewcomer, inPractice, keysShown, onPractice, pickOf, pickSector, practiceCards, pretending, spinsForNothing, type Pretend } from "./game/practice";
export { payBegun } from "./game/requests";
export { gameOf, isNewcomer, isOwner, playerName, refresh, sapperOpen, serverLang, telegramOnly, wasOwner, winsFeed } from "./game/state";
export { streakCoupon, streakGift, streakLanded, takeStreakGift, type StreakGift } from "./game/streak";
export { getWallet, moveOut, onWallet, tryComing, type Account, type Wallet } from "./game/wallet";
export { getRoom, getSectors, wheelChanged, type Sector } from "./game/wheel";

let lastWake = 0;

export const packs = () => serverState()?.tries.packs ?? DEMO_PACKS;
export const topupPacks = () => serverState()?.topup.packs.slice(0, 6) ?? [50, 100, 250, 500];
/** the bounds of one's own amount (wallet.py CUSTOM_MIN/MAX; an older bot sends none) */
export const topupMin = () => serverState()?.topup.min ?? 10;
export const topupMax = () => serverState()?.topup.max ?? 10_000;
export const methods = () => serverState()?.tries.methods ?? ["stars"];

/** The shop's price of one video in stars for the discount window: the offer's, else in the owner's practice the shop's own
 * (a practice win reaches no server and brings no offer: the window had no price row and no struck-out price, owner
 * 2026-12-21), else the price the wheel's own video prizes carry (an offer without counts: the bot's name was not known
 * to the server); 0: no star price anywhere. */
export function videoUnit(): number {
  const u = getOffer()?.unit;
  if (u) return u;
  if (inPractice() && practiceNow().video_stars > 0) return practiceNow().video_stars;
  for (const s of getSectors()) if (s.prize.kind === "video" && s.prize.n > 0 && s.prize.priceStars) return s.prize.priceStars / s.prize.n;
  return 0;
}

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

// ---- a deck left undecided (the app was closed or reloaded in the middle of it) ----
let held: Play | null = null;
const askLast = (): Promise<Play | null> => call<Play | null>("/api/plays/last").catch(() => null);
/** Asks the server whether the last play still waits for the deck's choice. Never throws. `asked`: the question
 * already on its way (load). */
export async function checkHeld(asked?: Promise<Play | null>): Promise<boolean> {
  // the practice keeps its own made-up deck and never opens a real one (its choice would not reach the server)
  if (inPractice()) return !!held;
  if (DEMO) return !!(held = demoDeck());
  const p = await (asked ?? askLast());
  if (inPractice()) return !!held; // switched on meanwhile
  if (p) setPast({ played: true });
  unseenStreak(p);
  held = p?.held && (p.cards?.length || p.chests) ? p : null;
  // the deck of a play whose answer was lost opens from here: its request is over (sent again after the deck is decided,
  // it would bring the finished play back as a new one)
  if (held) forgetPlays();
  return !!held;
}
/** A game left before its win window: the deck it won waits for the home, which opens it as after a reload. */
export function keepHeld(r: SpinResult): void {
  if (r.play ? r.play.held : r.prize.kind === "video") held = r.play ?? demoHeld(r.prize.n);
}
/** The undecided deck, once: it becomes the last play (choose() answers for it). */
export function takeHeld(): { play: Play; prize: Prize } | null {
  const p = held;
  held = null;
  if (!p) return null;
  setLast(p);
  return { play: p, prize: prizeOfPlay(p) };
}

const PRACTICE_KEY = "lbPractice";
/** Switches the practice; only for the owner. Off: the server's numbers are read again and a made-up deck is dropped. */
export async function setPractice(on: boolean): Promise<void> {
  if (on && !(await isOwner())) return;
  // an answer to his real game still on its way belongs to his own numbers
  if (on) await writesDone();
  switchPractice(on);
  dropPicks();
  try {
    localStorage.setItem(PRACTICE_KEY, on ? "1" : "0");
  } catch {
    /* storage off: the practice lasts this page */
  }
  if (on) {
    if (newbie) wear(NEWCOMER);
    await practiceLoad();
  } else {
    held = null;
    setLast(null);
    ownNumbers();
    keepNewbie(false);
    await refresh().catch(() => undefined);
  }
  tellPractice(on);
  emit();
}
function practiceRestore(owner: boolean): void {
  let stored = false;
  try {
    stored = localStorage.getItem(PRACTICE_KEY) === "1";
    newbie = localStorage.getItem(NEWBIE_KEY) === "1";
  } catch {
    /* storage off */
  }
  switchPractice(owner && stored);
  if (!inPractice()) return;
  if (newbie) wear(NEWCOMER);
  void practiceLoad();
}

const NEWBIE_KEY = "lbNewbie";
/** a newcomer has the day's free try and nothing else */
const NEWCOMER: Pretend = { tries: 1, free: true, newcomer: true };
const PRETEND_FREE_IN = 11565, PRETEND_SPENT = 0.4;
let newbie = false;
/** The switch «Всегда как новичок». */
export const alwaysNewcomer = (): boolean => newbie;
function wear(p: Pretend): void {
  setPlayer(p);
  const play = p.play ?? 0, out = p.out ?? 0, w = p.withdraw;
  setWallet({ tries: p.tries ?? 0, free: !!p.free, play, out, stars: play + out, keys: p.keys ?? 0, won: out });
  setHidden(NOTHING);
  dropStreak();
  held = null;
  setLast(null);
  setFreeEnd(p.free ? null : clock() + PRETEND_FREE_IN);
  setOffer(p.offer ? { pct: p.offer, end: clock() + DEMO_HOURS * 3600, scope: "video", unit: videoStars() } : null);
  setWithdraw({ state: w?.state ?? "none", end: clock() + (w?.left ?? 0) * DAY, ask: false, needDeposit: !!w?.needDeposit, wagerLeft: w?.wagerLeft ?? 0 });
  const st = p.gifts ?? "save", own = giftsNow().items;
  // the owner's own goals; a gift he has not set up is shown only when its state is asked for
  const items = (["super", "full"] as const).flatMap((kind): ServerGift[] => {
    const g = own.find((x) => x.kind === kind) ?? (p.gifts ? { kind, goal: DEMO_GIFTS[kind], count: kind === "super" ? DEMO_GIFTS.count : 0, state: st, url: null } : null);
    return g ? [{ ...g, state: st, url: null }] : [];
  });
  const goals = items.map((g) => g.goal);
  setGifts({ spent: !items.length || p.newcomer ? 0 : st === "save" ? Math.floor(Math.min(...goals) * PRETEND_SPENT) : Math.max(...goals), items });
}
/** the owner's own numbers again, as the server said them last */
function ownNumbers(): void {
  const state = serverState();
  setPlayer(null);
  if (DEMO) demoNumbers();
  else if (state) fromState(state, state.games.find((x) => x.kind === "wheel")?.free_available ?? false);
}
/** Puts a made-up player on the screen (null: the owner himself, or the newcomer while his switch is on); the practice goes on by itself. */
export async function setPretend(p: Pretend | null): Promise<void> {
  if (!inPractice()) await setPractice(true);
  if (!inPractice()) return;
  // from the server's numbers, not from the player before
  ownNumbers();
  dropPicks();
  const who = p ?? (newbie ? NEWCOMER : null);
  if (who) wear(who);
  else void refresh().then(emit, () => undefined);
  tellPractice(true);
  emit();
}
/** «Всегда как новичок»: kept on the device, so the game opens as a newcomer sees it until it, or the practice, is switched off. */
export async function setAlwaysNewcomer(on: boolean): Promise<void> {
  keepNewbie(on);
  await setPretend(null);
}
function keepNewbie(on: boolean): void {
  newbie = on;
  try {
    localStorage.setItem(NEWBIE_KEY, on ? "1" : "0");
  } catch {
    /* storage off: it lasts this page */
  }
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

// ---- the newbie's three chests (server: services/games/chests.py) ----
/** The chests of this play (a win of one video, every time: owner 2026-12-17), or null: the cards as usual. */
export function chestsOf(play: Play | null, prize: Prize): Chests | null {
  if (inPractice()) return practiceChests(prize);
  if (DEMO) return demoChests(prize);
  return play?.chests ?? null;
}

/** The newbie's choice of the chests; after «one», «rest» (buy the two others) or «skip». Throws ApiError no_stars when
 * «all» or «rest» costs more than the balance (the page offers
 * a top-up and asks again); a repeat is answered with the choice already made, so the answer may differ from the ask. */
export async function chooseChests(action: "one" | "all" | "sell" | "rest" | "skip", chest: number | null): Promise<ChestAnswer> {
  if (inPractice()) return practiceChoice(action, chest);
  const lastPlay = last();
  if (DEMO || !lastPlay) return demoChoice(action, chest);
  const r = await once<ChestAnswer>("/api/play/chest", { play_id: lastPlay.play_id, action, chest });
  wrote();
  setCounts({ keys: r.keys - hidden.keys });
  setTotal(r.stars_balance, "out");
  // the scenario's offer comes with the choice: the lobby's badge is there on the way back
  if (r.offer) setOffer(offerOf(r.offer));
  emit();
  return { ...r, keys: wallet.keys, stars_balance: wallet.stars };
}

/** The chests of this play's discount, or null: a coupon, or a sale already over. */
export function saleOf(play: Play | null, prize: Prize): Sale | null {
  if (prize.kind !== "discount" || prize.coupon) return null;
  if (inPractice() || DEMO || !play) return saleHere(prize);
  noSaleHere();
  return play.sale && play.sale.state !== "done" ? play.sale : null;
}

/** The player's choice of the sale's chests: «one» buys `chest`, «all» the three, «rest» the other two after «one», «skip»
 * gives them up (the page closes them). Throws ApiError no_stars when it costs more than the balance (the page offers a
 * top-up and asks again); a repeat is answered with the state as it is. The practice pays nothing. */
export async function chooseSale(action: SaleAction, chest: number | null): Promise<Sale> {
  const lastPlay = last();
  if (saleIsHere() || !lastPlay) return fakeChoice(action, chest);
  const r = await once<Sale>("/api/play/sale", { play_id: lastPlay.play_id, action, chest });
  wrote();
  if (r.stars_balance !== undefined) setTotal(r.stars_balance, "out");
  emit();
  return r;
}

/** Deck decision: sold cards give keys. */
export async function choose(sell: number[]): Promise<number> {
  if (inPractice()) return practiceSell(sell.length);
  const lastPlay = last();
  if (DEMO || !lastPlay) return demoSell(sell.length);
  const playId = lastPlay.play_id;
  let r: { keys: number };
  try {
    r = await call<{ keys: number }>("/api/play/choose", { play_id: playId, sell });
  } catch (e) {
    // a refusal is final (the time to choose ran out, the deck went to the chat): the stored choices go, the numbers are
    // read again
    if (!isRetryable(e)) {
      dropDeck(playId);
      void refresh().catch(() => undefined);
    }
    throw e;
  }
  wrote();
  dropDeck(playId);
  setCounts({ keys: r.keys - hidden.keys });
  emit();
  return wallet.keys;
}

export async function buyTries(count: number, method: string): Promise<{ url?: string }> {
  if (DEMO || inPractice()) return triesHere(count);
  return call<{ url: string }>("/api/tries/buy", { count, method });
}
export async function topup(stars: number, method: string): Promise<{ url?: string }> {
  if (DEMO || inPractice()) return topupHere(stars);
  return call<{ url: string }>("/api/wallet/topup", { stars, method });
}

/** Takes the gift: the videos go to the chat, the archive's link comes back. The server gives it once, a repeat answers the
 *  same. Throws ApiError with the server's words. */
export async function takeGift(kind: GiftKind): Promise<ServerGift> {
  if (DEMO || inPractice()) {
    if (DEMO && dev("giftslow") === "1") await giftSlow();
    return giftHere(kind);
  }
  const r = await paid<{ gifts: ServerGifts }>("/api/gift", () => ({ kind }), `/api/gift:${kind}`);
  wrote();
  setGifts(r.gifts);
  return tookGift(kind);
}

/** Takes the whole balance out. Throws ApiError not_ready / below_min (the server's words). A second tap while the first
 *  is on its way waits for the same answer: one request_id, the server answers a repeat with what it already did. */
export async function withdraw(): Promise<number> {
  if (DEMO || inPractice()) return withdrawHere();
  const r = await paid<{ amount: number; stars_balance: number; withdraw: ServerWithdraw }>("/api/withdraw", () => ({ request_id: requestId() }));
  wrote();
  // only `out` is taken out
  setOut(Math.max(0, r.stars_balance - wallet.play));
  setWithdraw(wdOf(r.withdraw));
  emit();
  return r.amount;
}
/** The room was opened: the server starts a window when the player has a key and none runs. True only at that moment
 *  (the room shows «ОКНО ОТКРЫТО» once a window). Never throws. Demo: &wdnew=1, once a page. */
export async function enterRoom(): Promise<boolean> {
  if (spinsForNothing() || telegramOnly()) return false; // never start a withdrawal window in practice or site preview
  if (pretending()) return pretendRoom();
  if (DEMO) return demoRoom();
  const r = await call<{ withdraw: ServerWithdraw; opened_now: boolean }>("/api/room/enter", {}).catch(() => null);
  if (!r) return false;
  setWithdraw(wdOf(r.withdraw));
  emit();
  return r.opened_now;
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
/** The last day's window was shown: once a window (the server remembers it). */
export function withdrawSeen(): void {
  setWithdraw({ ask: false });
  if (!DEMO && !inPractice() && !telegramOnly()) call("/api/withdraw/seen", {}).catch(() => undefined);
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
