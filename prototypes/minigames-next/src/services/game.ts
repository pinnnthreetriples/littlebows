// The game's data: wheel sectors, wallet, keys, and the actions that change them. Every result comes from the
// server (or the demo) FIRST and is stored; the screens only show what is already decided.
import { prizeOf, samePrize, type Prize } from "../design/catalog";
import { ApiError, call, DEMO, dev, isRetryable, once, photo, requestId, type ChestAnswer, type Chests, type HistoryItem, type Play, type Sale, type SaleAction, type RoomSpin, type GiftKind, type ServerStreakGift, type ServerGift, type ServerGifts, type ServerState, type ServerWin, type ServerWithdraw, type TelegramOnly, writesDone } from "./api";
import { landOn } from "./retry";
import { setReportsTaken } from "./errors";
import { setEventsTaken } from "./events";
import { DEMO_FEED, DEMO_GIFTS, DEMO_HOURS, DEMO_PACKS, demoDeck, demoHeld, demoHistory, demoNumbers, demoPhoto, demoWorld } from "./game/demo";
import { demoChests, demoChoice, demoPlay, demoRoom, demoSell, fakeChoice, giftHere, giftSlow, noSaleHere, practiceChests, practiceChoice, practicePlay, practiceSell, pretendRoom, roomForNothing, roomHere, saleHere, saleIsHere, spinHere, topupHere, triesHere, winHere, withdrawHere } from "./game/madeUp";
import { countSpent, DAY, fromState, giftsNow, giftsSpent, setFreeEnd, setGifts, setWithdraw, tookGift, wdOf } from "./game/numbers";
import { better, clock, getOffer, offerOf, setOffer, type Offer } from "./game/offer";
import { dropDeck, isAsking, last, past, prizeOfPlay, setAsking, setLast, setPast, type SpinResult } from "./game/plays";
import { asNewcomer, dropPicks, inPractice, practiceGone, practiceLoad, practiceNow, pretending, setPlayer, spinsForNothing, switchPractice, tellPractice, videoStars, type Pretend } from "./game/practice";
import { forgetPlays, paid, requestsOpen, writesSoFar, wrote } from "./game/requests";
import { emit, gain, hidden, NOTHING, setCounts, setHidden, setOut, setTotal, setWallet, tryComing, wallet } from "./game/wallet";
import { buildWheels, compareWheels, getRoom, getSectors, noteEditedWheel, wheelGame, wheelTier } from "./game/wheel";

export { demoKeys } from "./game/demo";
export { demoGift } from "./game/madeUp";
export { DAY, freeLeft, getWithdraw, giftOf, giftsSpent, type Withdraw } from "./game/numbers";
export { couponLeft, getOffer, offerLeft, type Offer } from "./game/offer";
export { deckChoices, last, saveDeckChoice, type SpinResult } from "./game/plays";
export { asNewcomer, inPractice, keysShown, onPractice, pickOf, pickSector, practiceCards, pretending, spinsForNothing, type Pretend } from "./game/practice";
export { payBegun } from "./game/requests";
export { getWallet, moveOut, onWallet, tryComing, type Account, type Wallet } from "./game/wallet";
export { getRoom, getSectors, wheelChanged, type Sector } from "./game/wheel";

let state: ServerState | null = null;
let lastWake = 0;

// ---- «ДНИ ПОДРЯД»: the gift of the daily streak (server: services/games/streak.py), given with a play's answer ----
export interface StreakGift { days: number; kind: ServerStreakGift["kind"]; n: number;
  /** a coupon: when it burns, on this page's clock; the percent of a bigger discount the shop would take first (0: none) */
  end?: number; bigger?: number }
let streak: StreakGift | null = null;
let streakOffer: Offer | null = null;
/** The gift of this play waits for its window. `hide`: the window opens right after the play, so the numbers wait for it; a gift of
 *  another game is shown on the home, and until then the player must be able to use it. */
function keepStreak(res: Play, hide: boolean): void {
  const g = res.streak_gift;
  if (!g || seen(res)) return; // an answer sent again after its gift was shown: the numbers have it
  presentStreak(res, g);
  if (hide) setHidden({ tries: g.kind === "try" ? g.amount : 0, stars: g.kind === "stars" ? g.amount : 0, keys: g.kind === "key" ? g.amount : 0 });
  else if (g.kind === "stars") gain(g.amount, "play"); // to play with only: the total after it must not take them for won ones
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
function unseenStreak(res: Play | null): void {
  if (res?.streak_gift && !streak && !seen(res)) presentStreak(res, res.streak_gift);
}
/** The next spin will cost stars, those of a gift on their way counted: the button must say so. */
export const spinForStars = (): boolean => nextSpin() !== "try" && !tryComing() && wallet.stars + hidden.stars >= wallet.price;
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
  setCounts({ tries: wallet.tries + hidden.tries, keys: wallet.keys + hidden.keys });
  gain(hidden.stars, "play");
  // stars spent while these were on their way: which of them went, only the server knows
  if (hidden.stars && !DEMO) void refresh().catch(() => undefined);
  setHidden(NOTHING);
  streakCoupon();
  emit();
}
/** A game of the state by its kind; null while it is closed for this player. */
export const gameOf = (kind: string): ServerState["games"][number] | null => state?.games.find((g) => g.kind === kind) ?? null;
/** «Сапёр» is open to this player: a game the owner closed is not in the state. Demo: with ?sapper. */
export const sapperOpen = (): boolean => (DEMO ? dev("sapper") !== null : !!gameOf("mines")?.tiers.length);
export const packs = () => state?.tries.packs ?? DEMO_PACKS;
export const topupPacks = () => state?.topup.packs.slice(0, 6) ?? [50, 100, 250, 500];
/** the bounds of one's own amount (wallet.py CUSTOM_MIN/MAX; an older bot sends none) */
export const topupMin = () => state?.topup.min ?? 10;
export const topupMax = () => state?.topup.max ?? 10_000;
export const methods = () => state?.tries.methods ?? ["stars"];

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
  state = s;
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

/** Never played: no spin, no key, no stars won, an empty wallet history (so no paid spin or top-up either). The demo has
 * no past: it stands in for a newcomer only when asked (`&intro=auto`). */
export function isNewcomer(demoAsNew = false): boolean {
  if (pretending()) return asNewcomer();
  if (DEMO) return demoAsNew && !past.played;
  return past.historyEmpty && !past.played && wallet.keys === 0 && wallet.won === 0;
}
/** The latest wins of other players for the home's ticker (newest first); empty when the server sent none (an older
 * server, the new game off for the player) — the ticker is then not shown. */
export const winsFeed = (): ServerWin[] => (DEMO ? DEMO_FEED : state?.wins_feed ?? []);

/** The player's first name in the bot (the server's), if it said one. */
export const playerName = (): string | undefined => state?.name || undefined;

/** The player's language in the bot (the server's), if it said one. */
export const serverLang = (): string | undefined => state?.lang || undefined;
export const telegramOnly = (): TelegramOnly | null => state?.telegram_only ?? null;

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
  streak = streakOffer = held = null;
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

// ---- the owner sees the editor's gear (/api/state says `admin` to him alone) ----
function remember(owner: boolean): void {
  try {
    localStorage.setItem("lbOwner", owner ? "1" : "0");
  } catch {
    /* storage off */
  }
}
export async function isOwner(): Promise<boolean> {
  if (DEMO) return dev("owner") !== null;
  return state?.admin === true;
}
export const wasOwner = (): boolean => {
  try {
    return !DEMO && localStorage.getItem("lbOwner") === "1";
  } catch {
    return false;
  }
};

export async function refresh(): Promise<void> {
  if (DEMO) return emit();
  const mine = ++reads, before = writesSoFar();
  const s = await call<ServerState>("/api/state");
  // an answer older than what the page already knows never comes back over it: a later read is on its way (it will
  // tell), or an action's answer wrote the numbers since this was asked (the state is read once more)
  if (mine !== reads) return;
  if (before !== writesSoFar()) return refresh();
  state = s;
  if (inPractice() && s.admin !== true) practiceGone();
  // a made-up player keeps his numbers: the server's wait in `state`
  if (!pretending()) fromState(s, s.games.find((x) => x.kind === "wheel")?.free_available ?? false);
  remember(s.admin === true);
  // the wheel itself, while no spin is asked: an edited (or emptied) wheel is noted; the idle home starts the page over
  if (!isAsking()) compareWheels(s);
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
export const unsettled = (): boolean => isAsking() || requestsOpen() || watching !== null || streak !== null;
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

/** What the next spin costs: a try, stars, or nothing possible. */
export function nextSpin(): "try" | "stars" | "none" {
  if (spinsForNothing() || wallet.tries > 0) return "try";
  if (wallet.stars >= wallet.price) return "stars";
  return "none";
}

let reads = 0;

/** One play of a game: a try or stars are spent, the server decides. Every game goes through here, so the wallet, the last
 *  play and a lost answer are kept in one place. The demo answers `play: null` (the game's own demo decides then). Throws
 *  ApiError no_tries/no_stars. */
export async function askPlay(game: number, tier: number): Promise<{ play: Play | null; prize: Prize | null; paid: boolean }> {
  if (isAsking()) throw new ApiError("busy", "busy");
  setAsking(true);
  setPast({ played: true });
  try {
    const mode = nextSpin();
    if (inPractice()) return practicePlay(mode);
    if (DEMO) return demoPlay(mode);
    const res = await paid<Play>("/api/play", () => ({ game_id: game, tier_id: tier, request_id: requestId(), deck: true, ...(mode === "stars" ? { pay: "stars", price: wallet.price } : {}) }), `/api/play:${game}`);
    wrote();
    setLast(res);
    keepStreak(res, game === wheelGame());
    if (res.free) setCounts({ free: false });
    // the try is spent now; won tries arrive with the win window (applyWin)
    setCounts({ tries: res.tries - res.won_tries - hidden.tries + (wallet.free ? 1 : 0) });
    setTotal(res.stars_balance, "out");
    if (res.keys !== undefined) setCounts({ keys: res.keys - hidden.keys });
    // a bought try counts too, by what its pack cost: only the server knows
    if (res.gifts_spent !== undefined) countSpent(res.gifts_spent - giftsSpent());
    emit();
    return { play: res, prize: prizeOfPlay(res), paid: mode === "stars" };
  } finally {
    setAsking(false);
  }
}

/** Asks for a spin. Resolves with the decided sector BEFORE any animation. Throws ApiError no_tries/no_stars. */
export async function spin(): Promise<SpinResult> {
  const { play: res, prize, paid } = await askPlay(wheelGame(), wheelTier());
  if (!res || !prize) return spinHere(paid);
  const sectors = getSectors();
  let index = sectors.findIndex((s, i) => (res.sector == null ? s.ids.includes(res.prize_id) : (s.index ?? i) === res.sector));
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

/** The win window opens: numbers the win adds become visible (before the window reads them), the server learns the
 * prize was shown. */
export function applyWin(r: SpinResult): void {
  if (!r.play) return winHere(r);
  setCounts({ tries: r.play.tries - hidden.tries + (wallet.free ? 1 : 0) });
  // a play that won a discount says which one the player has now (it may be a bigger one he had before)
  if (r.play.offer) setOffer(offerOf(r.play.offer));
  emit();
  if (!r.play.held) call("/api/play/shown", { order_id: r.play.order_id, play_id: r.play.play_id }).catch(() => undefined);
}

export async function roomSpin(): Promise<{ index: number; prize: Prize; res: RoomSpin | null }> {
  if (spinsForNothing()) return roomForNothing();
  if (wallet.keys <= 0) throw new ApiError("no keys", "no_keys", 400);
  if (DEMO || inPractice()) return roomHere();
  const res = await paid<RoomSpin>("/api/room/spin", () => ({ request_id: requestId() }));
  wrote();
  setCounts({ keys: res.keys - hidden.keys });
  setTotal(res.stars_balance, "out");
  emit();
  // the prize is the server's amount, never the sector's of a wheel drawn before the owner edited the room: the wheel
  // lands on a sector that shows it, and the edited room is read for the next start
  const roomSectors = getRoom();
  const at = landOn(roomSectors.map((p) => p.n), res.index, res.stars);
  if (at !== res.index) noteEditedWheel();
  if (at >= 0) return { index: at, prize: roomSectors[at], res };
  return { index: Math.max(0, Math.min(roomSectors.length - 1, res.index)), prize: prizeOf({ stars: res.stars }), res };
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
