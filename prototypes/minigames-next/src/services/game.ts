// The game's data: wheel sectors, wallet, keys, and the actions that change them. Every result comes from the
// server (or the demo) FIRST and is stored; the screens only show what is already decided.
import { prizeOf, samePrize, type Prize } from "../design/catalog";
import { unitOf } from "./offerUnit";
import { ApiError, call, DEMO, dev, isRetryable, isUndecided, once, photo, requestId, type ChestAnswer, type Chests, type HistoryItem, type Play, type Sale, type SaleAction, type RoomSpin, type GiftKind, type ServerStreakGift, type ServerGift, type ServerGifts, type GiftState, type ServerOffer, type ServerState, type ServerWin, type ServerWithdraw, type TelegramOnly, type WithdrawState, writesDone } from "./api";
import { t } from "./i18n";
import { landOn } from "./retry";
import { setReportsTaken } from "./errors";
import { muteEvents, setEventsTaken } from "./events";

export interface Sector { prize: Prize; ids: number[]; index?: number }
/** The player's stars on two accounts (owner 2026-12-19, the casino's rule): `play` — topped up and free; it plays but is
 * never staked or taken out; `out` — won in the games, the staking's income and a stake come back; it plays, stakes and
 * is taken out by the withdrawal's window. `stars` is their sum. A bet takes from `play` first, then from `out`; a stake
 * from `out` alone. */
export interface Wallet { tries: number; stars: number; play: number; out: number; keys: number; won: number; free: boolean; price: number }
/** the account stars go to: `play` (top-ups, free stars) or `out` (wins, the staking's income, a stake's body) */
export type Account = "play" | "out";
export interface SpinResult { index: number; prize: Prize; play: Play | null; paid: boolean; wallet: Wallet }
type Listener = (w: Wallet) => void;

let state: ServerState | null = null;
let lastWake = 0;
let sectors: Sector[] = [];
let roomSectors: Prize[] = [];
let gameId = 1;
let tierId = 1;
const wallet: Wallet = { tries: 0, stars: 0, play: 0, out: 0, keys: 0, won: 0, free: false, price: 25 };
const listeners = new Set<Listener>();
let lastPlay: Play | null = null;
/** What the client can tell of a player's past: the wallet history came back empty, a play was ever seen (the last one, a
 * spin of this session). The server has no «plays so far» number: a player with none of these has surely not spun. */
const past = { historyEmpty: false, played: false };

const emit = () => listeners.forEach((f) => f({ ...wallet }));
export const onWallet = (f: Listener): (() => void) => (listeners.add(f), () => listeners.delete(f));
export const getWallet = (): Wallet => ({ ...wallet });
/** `n` stars spent: from `play` first, then from `out` */
function spend(n: number): void {
  const a = Math.min(wallet.play, n);
  wallet.play -= a;
  wallet.out = Math.max(0, wallet.out - (n - a));
  wallet.stars = wallet.play + wallet.out;
}
function gain(n: number, to: Account): void {
  wallet[to] += n;
  wallet.stars = wallet.play + wallet.out;
}
/** A server's answer that tells the sum alone (`stars_balance`): the change is spent by the rule, or added to `to`. */
function setTotal(total: number, to: Account): void {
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
/** Stars paid in the demo for what the server does not sell yet. */
export function demoPay(n: number): void {
  if (!DEMO) return;
  spend(n);
  emit();
}
/** The demo's checks set the keys (the home's slide wakes or falls asleep); nothing outside the demo. */
export function demoKeys(n: number): void {
  if (!DEMO) return;
  wallet.keys = n;
  emit();
}
/** One try of the demo's wallet for a game the server does not have yet («Барабаны»); false: none is left. */
export function demoTry(): boolean {
  if (!DEMO || wallet.tries < 1) return false;
  wallet.tries -= 1;
  emit();
  return true;
}
// ---- «ДНИ ПОДРЯД»: the gift of the daily streak (server: services/games/streak.py), given with a play's answer ----
export interface StreakGift { days: number; kind: ServerStreakGift["kind"]; n: number;
  /** a coupon: when it burns, on this page's clock; the percent of a bigger discount the shop would take first (0: none) */
  end?: number; bigger?: number }
let streak: StreakGift | null = null;
let streakOffer: Offer | null = null;
/** what the server has given already and the numbers do not say yet: it shows once the gift has flown to its place */
const hidden = { tries: 0, stars: 0, keys: 0 };
/** The gift of this play waits for its window. `hide`: the window opens right after the play, so the numbers wait for it; a gift of
 *  another game is shown on the home, and until then the player must be able to use it. */
function keepStreak(res: Play, hide: boolean): void {
  const g = res.streak_gift;
  if (!g || seen(res)) return; // an answer sent again after its gift was shown: the numbers have it
  presentStreak(res, g);
  if (hide) Object.assign(hidden, { tries: g.kind === "try" ? g.amount : 0, stars: g.kind === "stars" ? g.amount : 0, keys: g.kind === "key" ? g.amount : 0 });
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
/** a gift try is on its way to the counter: the next spin will be free */
export const tryComing = (): boolean => hidden.tries > 0;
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
  if (streakOffer) offer = better(getOffer(), streakOffer);
  streakOffer = null;
}
/** The gift is in its place: the numbers say it. */
export function streakLanded(): void {
  wallet.tries += hidden.tries;
  wallet.keys += hidden.keys;
  gain(hidden.stars, "play");
  // stars spent while these were on their way: which of them went, only the server knows
  if (hidden.stars && !DEMO) void refresh().catch(() => undefined);
  hidden.tries = hidden.stars = hidden.keys = 0;
  streakCoupon();
  emit();
}
/** the gift of the demo and of a made-up player */
export function demoGift(kind: string, n: number): void {
  if (!DEMO && !pretend) return;
  if (kind === "try") wallet.tries += n;
  else if (kind === "stars") gain(n, "play");
  else if (kind === "key") wallet.keys += n;
  else if (kind === "coupon") offer = better(getOffer(), { pct: n, end: clock() + DEMO_HOURS * 3600, scope: "video", unit: videoStars() });
  emit();
}
export const getSectors = (): Sector[] => sectors;
/** A game of the state by its kind; null while it is closed for this player. */
export const gameOf = (kind: string): ServerState["games"][number] | null => state?.games.find((g) => g.kind === kind) ?? null;
/** «Сапёр» is open to this player: a game the owner closed is not in the state. Demo: with ?sapper. */
export const sapperOpen = (): boolean => (DEMO ? dev("sapper") !== null : !!gameOf("mines")?.tiers.length);
export const getRoom = (): Prize[] => roomSectors;
export const last = (): Play | null => lastPlay;
export const packs = () => state?.tries.packs ?? DEMO_PACKS;
export const topupPacks = () => state?.topup.packs.slice(0, 6) ?? [50, 100, 250, 500];
/** the bounds of one's own amount (wallet.py CUSTOM_MIN/MAX; an older bot sends none) */
export const topupMin = () => state?.topup.min ?? 10;
export const topupMax = () => state?.topup.max ?? 10_000;
export const methods = () => state?.tries.methods ?? ["stars"];

// ---- the player's own discount ----
/** The discount the player's next purchase of videos gets, as the server chose it (game_discount_offer.offer_json): its
 * percent, its end on this page's clock (performance.now() in seconds) and what it is for (`scope`, "video": the regular
 * videos; null when the server did not say). One source for the home's plate and the «ЛИЧНАЯ СКИДКА» sheet. */
export interface Offer { pct: number; end: number; scope: string | null; unit: number | null;
  /** the bot's screen where the videos are bought ("" or none: not known) */
  url?: string }
/** The shop's price of one video in stars for the discount window: the offer's, else in the owner's practice the shop's own
 * (a practice win reaches no server and brings no offer: the window had no price row and no struck-out price, owner
 * 2026-12-21), else the price the wheel's own video prizes carry (an offer without counts: the bot's name was not known
 * to the server); 0: no star price anywhere. */
export function videoUnit(): number {
  const u = getOffer()?.unit;
  if (u) return u;
  if (practice && practiceInfo.video_stars > 0) return practiceInfo.video_stars;
  for (const s of sectors) if (s.prize.kind === "video" && s.prize.n > 0 && s.prize.priceStars) return s.prize.priceStars / s.prize.n;
  return 0;
}
let offer: Offer | null = null;
const clock = (): number => performance.now() / 1000;
const offerOf = (o: ServerOffer | null | undefined): Offer | null =>
  o && o.percent > 0 && o.left > 0 ? { pct: o.percent, end: clock() + o.left, scope: o.scope ?? null, unit: unitOf(o), url: o.videos_url } : null;
/** The discount while it lasts (null: none, or its time ran out). */
export const getOffer = (): Offer | null => (offer && offer.end > clock() ? { ...offer } : null);
/** Seconds to `end`, a moment of this page's clock. */
export const couponLeft = (end: number): number => Math.max(0, Math.ceil(end - clock()));
/** Seconds the discount has left (0: none). */
export const offerLeft = (o: Offer): number => Math.max(0, Math.ceil(o.end - clock()));
/** The demo's own copy of the server's rule (services/game_discount.py `best`): the bigger discount, of equal ones the one
 * that ends first. */
const better = (a: Offer | null, b: Offer): Offer => (!a || b.pct > a.pct || (b.pct === a.pct && b.end < a.end) ? b : a);

// ---- demo world (old game's demo values) ----
/** the demo's discount: ?disc=25 (any percent), ?disct=5 seconds left (else 23:59:41); without ?disc none, as a player
 * has none until it is won (owner 2026-12-18: «скидка должна появляться только тогда, когда она реально выпала»); a
 * discount won on the demo's wheel lasts DEMO_HOURS */
const DEMO_OFFER = { pct: 0, left: 86381 };
/** the demo's price of a video in stars (the server's default `video_price_stars`) */
const DEMO_VIDEO_STARS = 80;
const DEMO_HOURS = 24;
function demoOffer(): Offer | null {
  const pct = Number(dev("disc") ?? DEMO_OFFER.pct);
  return pct > 0 ? { pct, end: clock() + Number(dev("disct") ?? DEMO_OFFER.left), scope: "video", unit: DEMO_VIDEO_STARS } : null;
}
const DEMO_PACKS = [{ count: 1, cents: 50, stars: 25 }, { count: 5, cents: 250, stars: 125 }, { count: 10, cents: 500, stars: 250 }];
function demoSectors(): Sector[] {
  const set: Parameters<typeof prizeOf>[0][] = [
    { videos: 1 }, { tries: 3 }, { discount: 20 }, {}, { videos: 5 }, { tries: 1 }, { discount: 50 }, { videos: 10 },
  ];
  const n = Math.max(4, Math.min(12, Number(dev("n")) || 8)), coupon = dev("coupon") !== null;
  const out: Sector[] = [];
  for (let i = 0; i < n; i++) {
    const p = set[i % set.length];
    out.push({ prize: { ...prizeOf({ ...p, coupon, rarity: p.discount ? (p.discount >= 50 ? 2 : 1) : p.tries ? (p.tries >= 3 ? 1 : 0) : 0 }), priceCents: (p.videos ?? 0) * 399 }, ids: [i + 1] });
  }
  return out;
}
// the demo's room: 100, 20, 5 and an empty one; `&room=100,500,…` puts other sectors there
const DEMO_ROOM = [100, 0, 5, 20];

/** The wheel of `s`: its game, tier and sectors. Throws ApiError "empty" when there is nothing to win now (the server
 * leaves out a tier with nothing drawable for this player, and the whole wheel when it is switched off). */
function wheelOf(s: ServerState): { gameId: number; tierId: number; sectors: Sector[] } {
  const g = s.games.find((x) => x.kind === "wheel");
  const tier = g?.tiers[0];
  if (!g || !tier) throw new ApiError("no wheel", "empty");
  const ss = [...tier.sectors].sort((a, b) => a.index - b.index);
  const out = ss.length >= 4 && ss.length <= 12
    ? ss.map((x) => ({ prize: prizeOf(x), ids: x.prize_ids, index: x.index }))
    : tier.prizes.map((x) => ({ prize: prizeOf(x), ids: [x.id] }));
  if (!out.length || out.length > 12) throw new ApiError("bad wheel", "empty");
  return { gameId: g.id, tierId: tier.id, sectors: out };
}
/** What the wheel on the screen shows, sector by sector: a change means the wheel was edited since it was built. */
const lookOf = (ss: Sector[]): string => ss.map((x) => `${x.prize.kind}:${x.prize.n}`).join("|");
let wheelLook = "";
let wheelStale = false;
/** The server's wheel is no longer the one on the screen (the owner edited it): the page starts over when idle. */
export const wheelChanged = (): boolean => wheelStale;

/** the demo player's numbers, as the address asks for them */
function demoNumbers(): void {
  // &play= and &out= the two accounts; &bal= alone is all `play`
  const play = Number(dev("play") ?? dev("bal") ?? 15), out = Number(dev("out") ?? 0);
  Object.assign(wallet, {
    tries: Number(dev("tr") ?? 2), stars: play + out, play, out, keys: Number(dev("keys") ?? 0), won: 340,
    free: dev("free") !== "0", price: 25,
  });
  // no free try (?free=0): the next one comes in ?freeIn seconds (3 h 12 min 45 s by default; ?freeIn=tomorrow: the server gave no time)
  freeEnd = dev("free") === "0" && dev("freeIn") !== "tomorrow" ? clock() + Number(dev("freeIn") ?? 11565) : null;
  offer = demoOffer();
  wd = demoWithdraw();
  gifts = demoGifts();
}

export async function load(): Promise<void> {
  if (DEMO) {
    sectors = demoSectors();
    roomSectors = (dev("room")?.split(",").map(Number) ?? DEMO_ROOM).map((s) => prizeOf({ stars: s }));
    demoNumbers();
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
  past.historyEmpty = !!hist && Array.isArray(hist.items) && hist.items.length === 0 && !hist.next;
  const w = wheelOf(s);
  gameId = w.gameId;
  tierId = w.tierId;
  sectors = w.sectors;
  wheelLook = lookOf(sectors);
  wheelStale = false;
  roomSectors = s.room.prizes.map((p) => prizeOf({ stars: p.stars }));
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
  if (pretend) return !!pretend.newcomer;
  if (DEMO) return demoAsNew && !past.played;
  return past.historyEmpty && !past.played && wallet.keys === 0 && wallet.won === 0;
}
/** The demo's winners feed: the same shape the server sends, so the ticker takes both the same way. */
const DEMO_FEED: ServerWin[] = [
  { who: "Д***", kind: "videos", n: 3 }, { who: "Л***", kind: "discount", n: 50 }, { who: "М***", kind: "videos", n: 2 }, { who: "А***", kind: "tries", n: 3 },
  { who: "", kind: "keys", n: 1 }, { who: "И***", kind: "videos", n: 10 }, { who: "О***", kind: "stars", n: 20 },
];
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
const prizeOfPlay = (res: Play): Prize =>
  prizeOf({ videos: res.videos, tries: res.won_tries, discount: res.discount, coupon: res.coupon, rarity: res.rarity, name: res.product_name, price_cents: res.price_cents, price_stars: res.price_stars });
const askLast = (): Promise<Play | null> => call<Play | null>("/api/plays/last").catch(() => null);
/** Asks the server whether the last play still waits for the deck's choice. Never throws. `asked`: the question
 * already on its way (load). */
export async function checkHeld(asked?: Promise<Play | null>): Promise<boolean> {
  // the practice keeps its own made-up deck and never opens a real one (its choice would not reach the server)
  if (practice) return !!held;
  if (DEMO) {
    // ?demo&held=N: a held deck of N videos (to try a reload in the middle of the deck without the server)
    const n = Number(dev("held") ?? 0);
    held = n > 0 && localStorage.getItem("lbDemoHeldDone") !== "1" ? demoHeld(n) : null;
    // ?demo&trio=1: the three chests of a won video wait (they open at the start, as after a reload)
    if (!held && demoTrio()) held = { ...demoHeld(1), cards: [], chests: DEMO_CHESTS };
    return !!held;
  }
  const p = await (asked ?? askLast());
  if (practice) return !!held; // switched on meanwhile
  if (p) past.played = true;
  unseenStreak(p);
  held = p?.held && (p.cards?.length || p.chests) ? p : null;
  // the deck of a play whose answer was lost opens from here: its request is over (sent again after the deck is decided,
  // it would bring the finished play back as a new one)
  if (held) for (const key of pending.keys()) if (key.startsWith("/api/play:")) pending.delete(key);
  return !!held;
}
function demoHeld(n: number): Play {
  const cards = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: t("deck.video", { n: i + 1 }) }));
  return { play_id: 1, prize_id: 0, order_id: null, videos: n, won_tries: 0, discount: 0, sector: null, stars_balance: wallet.stars, held: true, cards } as unknown as Play;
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
  lastPlay = p;
  return { play: p, prize: prizeOfPlay(p) };
}

// ---- «👑 Режим владельца» (owner 2026-12-18): the owner spins the real wheels on the page alone, as the demo does ----
// No play, spin, chest, deck, purchase, gift or withdrawal reaches the server while it is on, so nothing is spent, given or counted; the server is only
// asked for real blurred pieces, the chests' price and the shop's video price (webapp/admin_practice.py, an admin's endpoint). The owner picks the
// sector a wheel stops on (a tap on it; another tap: chance again). Only the owner may switch it on; the numbers the page
// shows meanwhile are its own, and the server's come back when it is switched off.
const PRACTICE_KEY = "lbPractice";
let practice = false;
/** what the practice asks the server for: real blurred pieces, the chests' price, the shop's price of one video in stars */
type PracticeInfo = { peeks: string[]; chest_price: number; video_stars: number };
let practiceInfo: PracticeInfo = { peeks: [], chest_price: 0, video_stars: 0 };
/** the price of a video on the page alone: the shop's own in the practice */
const videoStars = (): number => (practice && practiceInfo.video_stars) || DEMO_VIDEO_STARS;
const picks = { wheel: null as number | null, room: null as number | null };
const practiceSubs = new Set<(on: boolean) => void>();
/** The owner's practice is on. */
export const inPractice = (): boolean => practice;
/** The practice of the owner himself, whose spins cost nothing; a made-up player (below) pays with his made-up numbers. */
export const spinsForNothing = (): boolean => practice && !pretend;
export const onPractice = (f: (on: boolean) => void): (() => void) => (practiceSubs.add(f), () => practiceSubs.delete(f));
/** The keys a chip or the door shows: in practice the room needs none («∞»). */
export const keysShown = (n: number): number => (spinsForNothing() ? Infinity : n);
/** The sector the owner picked on a wheel (null: chance). */
export const pickOf = (w: "wheel" | "room"): number | null => (practice ? picks[w] : null);
/** A tap on sector `i`: it is picked; a tap on the picked one gives it back to chance. */
export function pickSector(w: "wheel" | "room", i: number): number | null {
  picks[w] = picks[w] === i ? null : i;
  return picks[w];
}
async function practiceLoad(): Promise<void> {
  if (DEMO) {
    practiceInfo = { ...practiceInfo, video_stars: DEMO_VIDEO_STARS };
    return;
  }
  const got = await call<Partial<PracticeInfo>>("/api/admin/practice").catch(() => null);
  if (got) practiceInfo = { peeks: got.peeks ?? [], chest_price: got.chest_price ?? 0, video_stars: got.video_stars ?? 0 };
}
/** Switches the practice; only for the owner. Off: the server's numbers are read again and a made-up deck is dropped. */
export async function setPractice(on: boolean): Promise<void> {
  if (on && !(await isOwner())) return;
  // an answer to his real game still on its way belongs to his own numbers
  if (on) await writesDone();
  practice = on;
  muteEvents(on);
  picks.wheel = picks.room = null;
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
    lastPlay = null;
    ownNumbers();
    keepNewbie(false);
    await refresh().catch(() => undefined);
  }
  practiceSubs.forEach((f) => f(on));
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
  practice = owner && stored;
  muteEvents(practice);
  if (!practice) return;
  if (newbie) wear(NEWCOMER);
  void practiceLoad();
}

// ---- a made-up player: what the owner's list of screens (screens/editor/screens.ts) puts in place of his own numbers ----
// Only in the practice, so nothing of it reaches the server; the server's numbers wait and come back with `ownNumbers`.
/** What is not named is a player's zero. `left`: days to the end of the withdrawal's window; a gift not named is being saved for. */
export interface Pretend {
  tries?: number; free?: boolean; play?: number; out?: number; keys?: number;
  /** the percent of the player's discount */
  offer?: number;
  withdraw?: { state: WithdrawState; left?: number; needDeposit?: boolean; wagerLeft?: number };
  gifts?: GiftState;
  /** nobody has seen him yet: the lessons open, the room is not found, the history is empty */
  newcomer?: boolean;
}
const NEWBIE_KEY = "lbNewbie";
/** a newcomer has the day's free try and nothing else */
const NEWCOMER: Pretend = { tries: 1, free: true, newcomer: true };
const PRETEND_FREE_IN = 11565, PRETEND_SPENT = 0.4;
let newbie = false;
let pretend: Pretend | null = null;
/** A made-up player is on the screen. */
export const pretending = (): boolean => !!pretend;
/** … and he is a newcomer. */
export const asNewcomer = (): boolean => !!pretend?.newcomer;
/** The switch «Всегда как новичок». */
export const alwaysNewcomer = (): boolean => newbie;
function wear(p: Pretend): void {
  pretend = p;
  const play = p.play ?? 0, out = p.out ?? 0, w = p.withdraw;
  Object.assign(wallet, { tries: p.tries ?? 0, free: !!p.free, play, out, stars: play + out, keys: p.keys ?? 0, won: out });
  hidden.tries = hidden.stars = hidden.keys = 0;
  streak = streakOffer = held = lastPlay = null;
  freeEnd = p.free ? null : clock() + PRETEND_FREE_IN;
  offer = p.offer ? { pct: p.offer, end: clock() + DEMO_HOURS * 3600, scope: "video", unit: videoStars() } : null;
  wd = { ...wd, state: w?.state ?? "none", end: clock() + (w?.left ?? 0) * DAY, ask: false, needDeposit: !!w?.needDeposit, wagerLeft: w?.wagerLeft ?? 0 };
  const st = p.gifts ?? "save", own = gifts.items;
  // the owner's own goals; a gift he has not set up is shown only when its state is asked for
  const items = (["super", "full"] as const).flatMap((kind): ServerGift[] => {
    const g = own.find((x) => x.kind === kind) ?? (p.gifts ? { kind, goal: DEMO_GIFTS[kind], count: kind === "super" ? DEMO_GIFTS.count : 0, state: st, url: null } : null);
    return g ? [{ ...g, state: st, url: null }] : [];
  });
  const goals = items.map((g) => g.goal);
  gifts = { spent: !items.length || p.newcomer ? 0 : st === "save" ? Math.floor(Math.min(...goals) * PRETEND_SPENT) : Math.max(...goals), items };
}
/** the owner's own numbers again, as the server said them last */
function ownNumbers(): void {
  pretend = null;
  if (DEMO) demoNumbers();
  else if (state) fromState(state, state.games.find((x) => x.kind === "wheel")?.free_available ?? false);
}
/** Puts a made-up player on the screen (null: the owner himself, or the newcomer while his switch is on); the practice goes on by itself. */
export async function setPretend(p: Pretend | null): Promise<void> {
  if (!practice) await setPractice(true);
  if (!practice) return;
  // from the server's numbers, not from the player before
  ownNumbers();
  picks.wheel = picks.room = null;
  const who = p ?? (newbie ? NEWCOMER : null);
  if (who) wear(who);
  else void refresh().then(emit, () => undefined);
  practiceSubs.forEach((f) => f(true));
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
function practiceShuffle(): void {
  const p = [...practiceInfo.peeks];
  for (let i = p.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  practiceInfo = { ...practiceInfo, peeks: p };
}
/** The practice's pieces for `n` videos, in turn ("" when there are none). */
const practicePeeks = (n: number): string[] => Array.from({ length: n }, (_, i) => practiceInfo.peeks[i % Math.max(1, practiceInfo.peeks.length)] ?? "");
/** The made-up cards of a practice deck of `n` videos, with real pieces; null outside the practice. */
export function practiceCards(n: number): { id: number; name: string; peek: string | null }[] | null {
  if (!practice) return null;
  const urls = practicePeeks(n);
  return Array.from({ length: n }, (_, i) => ({ id: i + 1, name: t("deck.video", { n: i + 1 }), peek: urls[i] || null }));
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

/** When the wheel's next free try comes, on this page's clock (null: it is here, or the server did not say). */
let freeEnd: number | null = null;
/** Seconds until the next free try of the wheel (null: unknown, or the try is here). */
export const freeLeft = (): number | null => (freeEnd === null ? null : Math.max(0, Math.ceil(freeEnd - clock())));

function fromState(s: ServerState, free: boolean): void {
  offer = offerOf(s.offer);
  if (s.withdraw) wd = wdOf(s.withdraw);
  gifts = s.gifts ?? NO_GIFTS;
  const resets = s.games.find((x) => x.kind === "wheel")?.free_resets_in;
  freeEnd = !free && resets && resets > 0 ? clock() + resets : null;
  wallet.free = !!free;
  wallet.tries = s.tries.balance - hidden.tries + (wallet.free ? 1 : 0);
  accountsOf(s);
  wallet.keys = (s.keys ?? 0) - hidden.keys;
  wallet.won = s.won_total ?? 0;
  wallet.price = s.tries.price_stars ?? s.spin_price ?? 25;
  emit();
}

export async function refresh(): Promise<void> {
  if (DEMO) return emit();
  const mine = ++reads, before = writes;
  const s = await call<ServerState>("/api/state");
  // an answer older than what the page already knows never comes back over it: a later read is on its way (it will
  // tell), or an action's answer wrote the numbers since this was asked (the state is read once more)
  if (mine !== reads) return;
  if (before !== writes) return refresh();
  state = s;
  if (practice && s.admin !== true) {
    practice = false;
    pretend = null;
    muteEvents(false);
  }
  // a made-up player keeps his numbers: the server's wait in `state`
  if (!pretend) fromState(s, s.games.find((x) => x.kind === "wheel")?.free_available ?? false);
  remember(s.admin === true);
  // the wheel itself, while no spin is asked: an edited (or emptied) wheel is noted; the idle home starts the page over
  if (!asking) {
    try {
      if (lookOf(wheelOf(s).sectors) !== wheelLook) wheelStale = true;
      // the room's wheel too: its prizes are drawn once, at the start
      if (s.room.prizes.map((p) => p.stars).join("|") !== roomSectors.map((p) => p.n).join("|")) wheelStale = true;
    } catch {
      wheelStale = true;
    }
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
/** payments begun on this page whose end it has not seen (screens/sheets/flows.ts) */
let payments = 0;
/** A payment begins; the call it returns is its end. */
export function payBegun(): () => void {
  let on = true;
  payments++;
  return () => {
    if (on) payments--;
    on = false;
  };
}
/** Only this page knows of it: a paid request without its answer (the next tap sends the same one, a new page would pay again), a
 *  payment on its way, a gift not shown yet. */
export const unsettled = (): boolean => asking || pending.size > 0 || payments > 0 || watching !== null || streak !== null;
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
  if (DEMO || Date.now() - lastWake < 3000 || asking || busy()) return false;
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

let asking = false;
/** A paid request whose answer never came, or came as a server failure (5xx: the play may be written all the same):
 * the next tap sends it again as it was (same request_id, so the server answers a repeat with what it already decided),
 * until an answer or a refusal ends it. */
const pending = new Map<string, Record<string, unknown>>();
async function paid<T>(path: string, fresh: () => Record<string, unknown>, key = path): Promise<T> {
  const body = pending.get(key) ?? fresh();
  pending.set(key, body);
  try {
    const res = await once<T>(path, body);
    pending.delete(key);
    return res;
  } catch (e) {
    if (!isUndecided(e)) pending.delete(key);
    throw e;
  }
}
/** The server's numbers were written by an action's answer: a read of the state asked before it is older (refresh). */
let writes = 0;
let reads = 0;
/** The stored choices of a deck go; a storage that refuses must not break the answer being handled. */
function dropDeck(playId: number): void {
  try {
    localStorage.removeItem(deckKey(playId));
  } catch {
    /* storage off */
  }
}

/** A play of the demo or of a made-up player: its price is taken here, on the page. */
function payHere(mode: ReturnType<typeof nextSpin>): void {
  if (mode === "none") throw new ApiError("no tries", "no_tries", 400);
  if (mode === "try") {
    wallet.tries -= 1;
    wallet.free = false;
  } else {
    spend(wallet.price);
    countSpent(wallet.price);
  }
  emit();
}

/** One play of a game: a try or stars are spent, the server decides. Every game goes through here, so the wallet, the last
 *  play and a lost answer are kept in one place. The demo answers `play: null` (the game's own demo decides then). Throws
 *  ApiError no_tries/no_stars. */
export async function askPlay(game: number, tier: number): Promise<{ play: Play | null; prize: Prize | null; paid: boolean }> {
  if (asking) throw new ApiError("busy", "busy");
  asking = true;
  past.played = true;
  try {
    const mode = nextSpin();
    if (practice) {
      if (pretend) payHere(mode);
      lastPlay = null;
      // every practice play shows other pieces: the ones at hand shuffled now, a new random set asked for the next plays
      // (owner 2026-12-19: the chests showed the same three pieces every time until the page was reloaded)
      practiceShuffle();
      void practiceLoad();
      return { play: null, prize: null, paid: !!pretend && mode === "stars" };
    }
    if (DEMO) {
      payHere(mode);
      lastPlay = null;
      return { play: null, prize: null, paid: mode === "stars" };
    }
    const res = await paid<Play>("/api/play", () => ({ game_id: game, tier_id: tier, request_id: requestId(), deck: true, ...(mode === "stars" ? { pay: "stars", price: wallet.price } : {}) }), `/api/play:${game}`);
    writes++;
    lastPlay = res;
    keepStreak(res, game === gameId);
    if (res.free) wallet.free = false;
    // the try is spent now; won tries arrive with the win window (applyWin)
    wallet.tries = res.tries - res.won_tries - hidden.tries + (wallet.free ? 1 : 0);
    setTotal(res.stars_balance, "out");
    if (res.keys !== undefined) wallet.keys = res.keys - hidden.keys;
    // a bought try counts too, by what its pack cost: only the server knows
    if (res.gifts_spent !== undefined) countSpent(res.gifts_spent - gifts.spent);
    emit();
    return { play: res, prize: prizeOfPlay(res), paid: mode === "stars" };
  } finally {
    asking = false;
  }
}

/** Asks for a spin. Resolves with the decided sector BEFORE any animation. Throws ApiError no_tries/no_stars. */
export async function spin(): Promise<SpinResult> {
  const { play: res, prize, paid } = await askPlay(gameId, tierId);
  if (!res || !prize) {
    const forced = pickOf("wheel") ?? (dev("to") !== null ? Number(dev("to")) : null);
    const index = forced !== null ? Math.max(0, Math.min(sectors.length - 1, forced)) : Math.floor(Math.random() * sectors.length);
    return { index, prize: sectors[index].prize, play: null, paid, wallet: { ...wallet } };
  }
  let index = sectors.findIndex((s, i) => (res.sector == null ? s.ids.includes(res.prize_id) : (s.index ?? i) === res.sector));
  if (index < 0) index = res.params?.segment ?? 0;
  // the server's sector of a wheel edited since this one was built: the wheel lands on a sector that shows the prize
  // won (the win window always shows the play's own prize), and the edited wheel is read for the next start
  if (!sectors[index] || !samePrize(sectors[index].prize, prize)) {
    const same = sectors.findIndex((s) => samePrize(s.prize, prize));
    if (same >= 0) index = same;
    index = Math.max(0, Math.min(sectors.length - 1, index));
    wheelStale = true;
  }
  return { index, prize, play: res, paid, wallet: { ...wallet } };
}

/** The win window opens: numbers the win adds become visible (before the window reads them), the server learns the
 * prize was shown. */
export function applyWin(r: SpinResult): void {
  if (spinsForNothing() && !r.play) return; // the practice gives nothing: the win window shows the prize, the numbers stay
  if (r.play) wallet.tries = r.play.tries - hidden.tries + (wallet.free ? 1 : 0);
  else if (r.prize.kind === "ticket") wallet.tries += r.prize.n;
  // a play that won a discount says which one the player has now (it may be a bigger one he had before)
  if (r.play?.offer) offer = offerOf(r.play.offer);
  else if (!r.play && r.prize.kind === "discount" && r.prize.coupon) offer = better(getOffer(), { pct: r.prize.n, end: clock() + DEMO_HOURS * 3600, scope: "video", unit: videoStars() });
  emit();
  if (r.play && !r.play.held) call("/api/play/shown", { order_id: r.play.order_id, play_id: r.play.play_id }).catch(() => undefined);
}

export async function roomSpin(): Promise<{ index: number; prize: Prize; res: RoomSpin | null }> {
  if (spinsForNothing()) {
    // the balance stays the real one: the practice gives nothing
    const index = pickOf("room") ?? Math.floor(Math.random() * roomSectors.length);
    return { index, prize: roomSectors[index], res: null };
  }
  if (wallet.keys <= 0) throw new ApiError("no keys", "no_keys", 400);
  if (DEMO || practice) {
    const index = pickOf("room") ?? (dev("to") !== null ? Number(dev("to")) : Math.floor(Math.random() * roomSectors.length));
    wallet.keys -= 1;
    gain(roomSectors[index].n, "out");
    emit();
    return { index, prize: roomSectors[index], res: null };
  }
  const res = await paid<RoomSpin>("/api/room/spin", () => ({ request_id: requestId() }));
  writes++;
  wallet.keys = res.keys - hidden.keys;
  setTotal(res.stars_balance, "out");
  emit();
  // the prize is the server's amount, never the sector's of a wheel drawn before the owner edited the room: the wheel
  // lands on a sector that shows it, and the edited room is read for the next start
  const at = landOn(roomSectors.map((p) => p.n), res.index, res.stars);
  if (at !== res.index) wheelStale = true;
  if (at >= 0) return { index: at, prize: roomSectors[at], res };
  return { index: Math.max(0, Math.min(roomSectors.length - 1, res.index)), prize: prizeOf({ stars: res.stars }), res };
}

// Each card's choice is stored on the device the moment it is made (the server takes the whole deck at once, at the
// end), so a reload in the middle of a deck brings the decided cards back to their piles.
type DeckChoice = "s" | "g";
const deckKey = (playId: number) => `lbDeck:${playId}`;
/** The choices already made in the deck of this play: card id -> sold ("s") or kept ("g"). */
export function deckChoices(playId: number | undefined): Map<number, DeckChoice> {
  if (playId === undefined) return new Map();
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(deckKey(playId)) ?? "{}") as Record<string, DeckChoice>).map(([k, v]) => [Number(k), v]));
  } catch {
    return new Map();
  }
}
export function saveDeckChoice(playId: number | undefined, cardId: number, kind: DeckChoice): void {
  if (playId === undefined) return;
  const m = Object.fromEntries(deckChoices(playId));
  m[cardId] = kind;
  try {
    localStorage.setItem(deckKey(playId), JSON.stringify(m));
  } catch {
    /* private mode: the deck just starts over after a reload */
  }
}

// ---- the newbie's three chests (server: services/games/chests.py) ----
const DEMO_CHESTS: Chests = { count: 3, price: 120, left: 900 };
const demoTrio = (): boolean => dev("trio") !== null && sessionStorage.getItem("lbDemoTrioDone") !== "1";
/** The chests of this play (a win of one video, every time: owner 2026-12-17), or null: the cards as usual. */
export function chestsOf(play: Play | null, prize: Prize): Chests | null {
  if (practice) return prize.kind === "video" && prize.n === 1 ? { count: 3, price: practiceInfo.chest_price || DEMO_CHESTS.price, left: DEMO_CHESTS.left, peeks: practicePeeks(3) } : null;
  // demo: `&cards=N` asks for a deck of N cards instead
  if (DEMO) return prize.kind === "video" && prize.n === 1 && dev("cards") === null ? DEMO_CHESTS : null;
  return play?.chests ?? null;
}

/** What the choice costs or brings, counted on the page (the demo, a made-up player). */
function chestsHere(action: string, price: number): void {
  if (action === "all" || action === "rest") {
    if (wallet.stars < price) throw new ApiError(t("trio.needStars", { n: price - wallet.stars }), "no_stars", 400);
    spend(price);
  }
  if (action === "sell") wallet.keys += 1;
  emit();
}

/** The newbie's choice of the chests; after «one», «rest» (buy the two others) or «skip». Throws ApiError no_stars when
 * «all» or «rest» costs more than the balance (the page offers
 * a top-up and asks again); a repeat is answered with the choice already made, so the answer may differ from the ask. */
export async function chooseChests(action: "one" | "all" | "sell" | "rest" | "skip", chest: number | null): Promise<ChestAnswer> {
  if (practice) {
    if (pretend) chestsHere(action, practiceInfo.chest_price || DEMO_CHESTS.price);
    // the owner himself pays nothing: «all» and «rest» open as if the stars were there; the two others wait when there are pieces
    const rest = action === "rest" ? "taken" : action === "skip" ? "gone" : action === "one" && practiceInfo.peeks.length ? "held" : null;
    return { outcome: action === "rest" || action === "skip" ? "one" : action, chest, keys: wallet.keys, stars_balance: wallet.stars, rest };
  }
  if (DEMO || !lastPlay) {
    chestsHere(action, DEMO_CHESTS.price);
    sessionStorage.setItem("lbDemoTrioDone", "1");
    // the demo keeps the two others for «ЗАБРАТЬ ВСЕ» when it shows the preview (`&peek`)
    const rest = action === "rest" ? "taken" : action === "skip" ? "gone" : action === "one" && DEMO && dev("peek") !== null ? "held" : null;
    const outcome = action === "rest" || action === "skip" ? "one" : action;
    return { outcome, chest, keys: wallet.keys, stars_balance: wallet.stars, rest };
  }
  const r = await once<ChestAnswer>("/api/play/chest", { play_id: lastPlay.play_id, action, chest });
  writes++;
  wallet.keys = r.keys - hidden.keys;
  setTotal(r.stars_balance, "out");
  // the scenario's offer comes with the choice: the lobby's badge is there on the way back
  if (r.offer) offer = offerOf(r.offer);
  emit();
  return { ...r, keys: wallet.keys, stars_balance: wallet.stars };
}

// ---- the chests of a «Скидка» sector (server: services/games/sale.py) ----
/** the server's price after the discount (services/payables.py `take_off`) */
const takeOff = (price: number, pct: number): number => price - Math.floor((price * pct) / 100);
/** the made-up sale of the demo and the practice: nothing reaches the server */
let fakeSale: Sale | null = null;
/** The chests of this play's discount, or null: a coupon, or a sale already over. */
export function saleOf(play: Play | null, prize: Prize): Sale | null {
  if (prize.kind !== "discount" || prize.coupon) return null;
  if (practice || DEMO || !play) {
    const price = videoStars(), taken = prize.had ?? [];
    fakeSale = { percent: prize.n, price, unit: takeOff(price, prize.n), state: taken.length ? "rest" : "held", chest: null, bought: taken.length, taken, count: 3, peeks: practice ? practicePeeks(3) : [] };
    return fakeSale;
  }
  fakeSale = null;
  return play.sale && play.sale.state !== "done" ? play.sale : null;
}

/** The player's choice of the sale's chests: «one» buys `chest`, «all» the three, «rest» the other two after «one», «skip»
 * gives them up (the page closes them). Throws ApiError no_stars when it costs more than the balance (the page offers a
 * top-up and asks again); a repeat is answered with the state as it is. The practice pays nothing. */
export async function chooseSale(action: SaleAction, chest: number | null): Promise<Sale> {
  if (fakeSale || !lastPlay) return fakeChoice(action, chest);
  const r = await once<Sale>("/api/play/sale", { play_id: lastPlay.play_id, action, chest });
  writes++;
  if (r.stars_balance !== undefined) setTotal(r.stars_balance, "out");
  emit();
  return r;
}
/** the server's rule (services/games/sale.py) for the demo and the practice: any chest still offered, in any order */
function fakeChoice(action: SaleAction, chest: number | null): Sale {
  const s = fakeSale ?? { percent: 0, price: 0, unit: 0, state: "done", chest: null, bought: 0 };
  const count = s.count ?? 3, taken = s.taken ?? [], open = s.state !== "done";
  const left = Array.from({ length: count }, (_, i) => i).filter((i) => !taken.includes(i));
  const one = action === "one" && open && chest !== null && left.includes(chest);
  const bought = one ? [chest] : (action === "all" && s.state === "held") || (action === "rest" && s.state === "rest") ? left : [];
  const n = bought.length;
  if (n && !spinsForNothing()) {
    if (wallet.stars < s.unit * n) throw new ApiError(t("trio.needStars", { n: s.unit * n - wallet.stars }), "no_stars", 400);
    spend(s.unit * n);
  }
  const now = [...taken, ...bought].sort((a, b) => a - b);
  const state = action === "skip" || now.length === count ? "done" : n ? "rest" : s.state;
  const next: Sale = { ...s, bought: s.bought + n, taken: now, chest: one ? chest : s.chest, state, stars_balance: wallet.stars };
  fakeSale = next.state === "done" ? null : next;
  emit();
  return next;
}

/** Deck decision: sold cards give keys. */
export async function choose(sell: number[]): Promise<number> {
  if (practice) {
    lastPlay = null;
    if (pretend) wallet.keys += sell.length;
    emit();
    return wallet.keys;
  }
  if (DEMO && lastPlay) {
    dropDeck(lastPlay.play_id);
    try {
      localStorage.setItem("lbDemoHeldDone", "1");
    } catch {
      /* storage off */
    }
  }
  if (DEMO || !lastPlay) {
    wallet.keys += sell.length;
    emit();
    return wallet.keys;
  }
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
  writes++;
  dropDeck(playId);
  wallet.keys = r.keys - hidden.keys;
  emit();
  return wallet.keys;
}

// demo: ?fail=<text> makes purchases refuse with that text, as the server would (to see the refusal in the sheets)
const demoRefuse = () => {
  const f = dev("fail");
  if (f !== null) throw new ApiError(f || "refused", "refused", 400);
};

export async function buyTries(count: number, method: string): Promise<{ url?: string }> {
  if (DEMO || practice) {
    demoRefuse();
    wallet.tries += count;
    emit();
    return {};
  }
  return call<{ url: string }>("/api/tries/buy", { count, method });
}
export async function topup(stars: number, method: string): Promise<{ url?: string }> {
  if (DEMO || practice) {
    demoRefuse();
    gain(stars, "play");
    emit();
    return {};
  }
  return call<{ url: string }>("/api/wallet/topup", { stars, method });
}

// ---- the gifts for the stars spent (server: /api/state `gifts`, /api/gift) ----
const NO_GIFTS: ServerGifts = { spent: 0, items: [] };
let gifts: ServerGifts = NO_GIFTS;
/** a paid play moves the counter at once */
function countSpent(n: number): void {
  const spent = gifts.spent + n;
  gifts = { spent, items: gifts.items.map((g) => (g.state === "save" && spent >= g.goal ? { ...g, state: "ready" } : g)) };
}
/** The demo's gifts: &gift=<stars spent>, &gifttaken=super,full, &gifthide=super,full (not set up by the owner),
 *  &gifterr=1 (the hand-out is refused), &giftslow=1 (its answer comes late) */
const DEMO_GIFTS = { super: 1000, full: 3000, count: 50, url: "https://example.com/", slow: 2500 };
function demoGifts(): ServerGifts {
  const spent = Number(dev("gift") ?? 0), has = (key: string, k: GiftKind): boolean => (dev(key) ?? "").split(",").includes(k);
  const items = (["super", "full"] as const).filter((k) => !has("gifthide", k)).map((kind): ServerGift => {
    const goal = DEMO_GIFTS[kind], taken = has("gifttaken", kind);
    return { kind, goal, count: kind === "super" ? DEMO_GIFTS.count : 0, state: taken ? "taken" : spent >= goal ? "ready" : "save", url: taken && kind === "full" ? DEMO_GIFTS.url : null };
  });
  return { spent, items };
}
export const giftsSpent = (): number => gifts.spent;
/** The gift as it is now; null: the owner has not set it up (its card is not shown). */
export const giftOf = (kind: GiftKind): ServerGift | null => gifts.items.find((g) => g.kind === kind) ?? null;
/** Takes the gift: the videos go to the chat, the archive's link comes back. The server gives it once, a repeat answers the
 *  same. Throws ApiError with the server's words. */
export async function takeGift(kind: GiftKind): Promise<ServerGift> {
  if (DEMO || practice) {
    if (DEMO && dev("giftslow") === "1") await new Promise((r) => setTimeout(r, DEMO_GIFTS.slow));
    if (DEMO && dev("gifterr") === "1") throw new ApiError(t("net.error"), "net");
    gifts = { ...gifts, items: gifts.items.map((g) => (g.kind === kind ? { ...g, state: "taken", url: DEMO && kind === "full" ? DEMO_GIFTS.url : null } : g)) };
  } else {
    const r = await paid<{ gifts: ServerGifts }>("/api/gift", () => ({ kind }), `/api/gift:${kind}`);
    writes++;
    gifts = r.gifts;
  }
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
const wdOf = (w: ServerWithdraw): Withdraw => ({ state: w.state, end: clock() + Math.max(0, w.left), days: w.days, min: w.min, ask: !!w.ask, needDeposit: !!w.need_deposit, wagerLeft: Math.max(0, w.wager_left ?? 0) });
/** the demo's window: &wd=none|run|ready, &wdleft=<days left>, &wdask=1 (the last day's window on the home) */
const DEMO_WD = { days: 21, min: 500, left: 14 };
function demoWithdraw(): Withdraw {
  const st = dev("wd");
  const state: WithdrawState = st === "run" || st === "ready" ? st : "none";
  const left = state === "run" ? Number(dev("wdleft") ?? DEMO_WD.left) * DAY : 0;
  return { state, end: clock() + left, days: DEMO_WD.days, min: DEMO_WD.min, ask: state === "ready" && dev("wdask") === "1", needDeposit: dev("wddep") === "1", wagerLeft: Math.max(0, Number(dev("wdwag") ?? 0)) };
}
/** The window now: «run» whose time is over reads as «ready» until the server says it. */
export function getWithdraw(): Withdraw & { left: number } {
  const left = Math.max(0, Math.ceil(wd.end - clock()));
  return { ...wd, state: wd.state === "run" && left === 0 ? "ready" : wd.state, left };
}
/** The demo's moves of this page (a withdrawal), newest first: the history shows them over its own rows. */
const demoMoves: HistoryItem[] = [];
/** Takes the whole balance out. Throws ApiError not_ready / below_min (the server's words). A second tap while the first
 *  is on its way waits for the same answer: one request_id, the server answers a repeat with what it already did. */
export async function withdraw(): Promise<number> {
  if (DEMO || practice) {
    const w = getWithdraw();
    demoRefuse();
    if (w.state !== "ready") throw new ApiError(t("wd.notReady"), "not_ready", 400);
    if (wallet.out < w.min) throw new ApiError(t("wd.short", { n: w.min - wallet.out }), "below_min", 400);
    const n = wallet.out;
    wallet.out = 0;
    wallet.stars = wallet.play;
    wd = { ...wd, state: "none", ask: false };
    if (DEMO) demoMoves.unshift({ id: `wd${demoMoves.length}`, kind: "withdraw", amount: -n, at: new Date().toISOString() });
    emit();
    return n;
  }
  const r = await paid<{ amount: number; stars_balance: number; withdraw: ServerWithdraw }>("/api/withdraw", () => ({ request_id: requestId() }));
  writes++;
  // only `out` is taken out
  wallet.out = Math.max(0, r.stars_balance - wallet.play);
  wallet.stars = wallet.play + wallet.out;
  wd = wdOf(r.withdraw);
  emit();
  return r.amount;
}
/** The room was opened: the server starts a window when the player has a key and none runs. True only at that moment
 *  (the room shows «ОКНО ОТКРЫТО» once a window). Never throws. Demo: &wdnew=1, once a page. */
let demoOpened = false;
export async function enterRoom(): Promise<boolean> {
  if (spinsForNothing() || telegramOnly()) return false; // never start a withdrawal window in practice or site preview
  if (pretend) {
    // the server's rule for the made-up player: a key and no window yet
    if (wd.state !== "none" || wallet.keys <= 0) return false;
    wd = { ...wd, state: "run", end: clock() + wd.days * DAY, ask: false };
    emit();
    return true;
  }
  if (DEMO) {
    if (dev("wdnew") !== "1" || demoOpened || wd.state !== "none" || wallet.keys <= 0) return false;
    demoOpened = true;
    wd = { ...wd, state: "run", end: clock() + wd.days * DAY, ask: false };
    emit();
    return true;
  }
  const r = await call<{ withdraw: ServerWithdraw; opened_now: boolean }>("/api/room/enter", {}).catch(() => null);
  if (!r) return false;
  wd = wdOf(r.withdraw);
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
  wd = { ...wd, ask: false };
  if (!DEMO && !practice && !telegramOnly()) call("/api/withdraw/seen", {}).catch(() => undefined);
}

const AGO: [string, number, number][] = [["chests", -120, 30], ["topup", 100, 40], ["won_tries", 3, 94], ["spin", -25, 95], ["win", 60, 96], ["won_video", 2, 380], ["won_key", 1, 385], ["spin", -25, 400], ["won_discount", 20, 1290], ["spin", -25, 1300], ["topup", 250, 2900], ["win", 30, 4300], ["spin", -25, 8700]];
let shot: Promise<ImageBitmap | null> | null = null;
/** A picture in the photo's place for the demo's checks (`&photo=1`): two colours and a disc. */
async function demoPhoto(): Promise<ImageBitmap | null> {
  if (dev("photo") === null) return null;
  const c = new OffscreenCanvas(DEMO_PHOTO, DEMO_PHOTO), g = c.getContext("2d")!;
  g.fillStyle = "teal";
  g.fillRect(0, 0, DEMO_PHOTO, DEMO_PHOTO);
  g.fillStyle = "gold";
  g.beginPath();
  g.arc(DEMO_PHOTO / 2, DEMO_PHOTO / 2, DEMO_PHOTO / 4, 0, Math.PI * 2);
  g.fill();
  return createImageBitmap(c);
}
const DEMO_PHOTO = 160;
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
  if (DEMO) {
    if (dev("empty") !== null) return { items: [], next: null };
    const now = Date.now();
    return { items: [...demoMoves, ...AGO.map(([kind, amount, m], i) => ({ id: i + 1, kind, amount, at: new Date(now - m * 60_000).toISOString() }))], next: null };
  }
  const q = before !== undefined && before !== "" ? `?before=${encodeURIComponent(String(before))}` : "";
  return call<{ items: HistoryItem[]; next: string | number | null }>(`/api/wallet/history${q}`).catch(() => ({ items: [], next: null }));
}
