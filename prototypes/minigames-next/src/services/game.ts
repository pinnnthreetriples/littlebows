// The game's data: wheel sectors, wallet, keys, and the actions that change them. Every result comes from the
// server (or the demo) FIRST and is stored; the screens only show what is already decided.
import { prizeOf, type Prize } from "../design/catalog";
import { ApiError, call, DEMO, dev, once, requestId, type HistoryItem, type Play, type RoomSpin, type ServerState } from "./api";
import { t } from "./i18n";

export interface Sector { prize: Prize; ids: number[]; index?: number }
export interface Wallet { tries: number; stars: number; keys: number; won: number; free: boolean; price: number }
export interface SpinResult { index: number; prize: Prize; play: Play | null; paid: boolean; wallet: Wallet }
type Listener = (w: Wallet) => void;

let state: ServerState | null = null;
let lastWake = 0;
let sectors: Sector[] = [];
let roomSectors: Prize[] = [];
let gameId = 1;
let tierId = 1;
const wallet: Wallet = { tries: 0, stars: 0, keys: 0, won: 0, free: false, price: 25 };
const listeners = new Set<Listener>();
let lastPlay: Play | null = null;

const emit = () => listeners.forEach((f) => f({ ...wallet }));
export const onWallet = (f: Listener): (() => void) => (listeners.add(f), () => listeners.delete(f));
export const getWallet = (): Wallet => ({ ...wallet });
export const getSectors = (): Sector[] => sectors;
export const getRoom = (): Prize[] => roomSectors;
export const last = (): Play | null => lastPlay;
export const packs = () => state?.tries.packs ?? DEMO_PACKS;
export const topupPacks = () => state?.topup.packs.slice(0, 6) ?? [50, 100, 250, 500];
export const methods = () => state?.tries.methods ?? ["stars"];

// ---- demo world (old game's demo values) ----
const DEMO_PACKS = [{ count: 1, cents: 50, stars: 25 }, { count: 5, cents: 250, stars: 125 }, { count: 10, cents: 500, stars: 250 }];
function demoSectors(): Sector[] {
  const set: Parameters<typeof prizeOf>[0][] = [
    { videos: 1 }, { tries: 3 }, { discount: 20 }, {}, { videos: 5 }, { tries: 1 }, { discount: 50 }, { videos: 10 },
  ];
  const n = Math.max(4, Math.min(12, Number(dev("n")) || 8));
  const out: Sector[] = [];
  for (let i = 0; i < n; i++) {
    const p = set[i % set.length];
    out.push({ prize: { ...prizeOf({ ...p, rarity: p.discount ? (p.discount >= 50 ? 2 : 1) : p.tries ? (p.tries >= 3 ? 1 : 0) : 0 }), priceCents: (p.videos ?? 0) * 399 }, ids: [i + 1] });
  }
  return out;
}
// the room the test stand serves (old room on the stand: 100, 20, 5 and an empty one)
const DEMO_ROOM = [100, 0, 5, 20];

export async function load(): Promise<void> {
  if (DEMO) {
    sectors = demoSectors();
    roomSectors = DEMO_ROOM.map((s) => prizeOf({ stars: s }));
    Object.assign(wallet, {
      tries: Number(dev("tr") ?? 2), stars: Number(dev("bal") ?? 15), keys: Number(dev("keys") ?? 0), won: 340,
      free: dev("free") !== "0", price: 25,
    });
    emit();
    await checkHeld();
    return;
  }
  state = await call<ServerState>("/api/state");
  const g = state.games.find((x) => x.kind === "wheel");
  const tier = g?.tiers[0];
  if (!g || !tier) throw new ApiError("no wheel", "notice");
  gameId = g.id;
  tierId = tier.id;
  const ss = [...tier.sectors].sort((a, b) => a.index - b.index);
  sectors = ss.length >= 4 && ss.length <= 12
    ? ss.map((s) => ({ prize: prizeOf(s), ids: s.prize_ids, index: s.index }))
    : tier.prizes.map((p) => ({ prize: prizeOf(p), ids: [p.id] }));
  if (!sectors.length || sectors.length > 12) throw new ApiError("bad wheel", "notice");
  roomSectors = state.room.prizes.map((p) => prizeOf({ stars: p.stars }));
  fromState(state, g.free_available);
  lastWake = Date.now();
  await checkHeld();
}

// ---- a deck left undecided (the app was closed or reloaded in the middle of it) ----
let held: Play | null = null;
const prizeOfPlay = (res: Play): Prize =>
  prizeOf({ videos: res.videos, tries: res.won_tries, discount: res.discount, rarity: res.rarity, name: res.product_name, price_cents: res.price_cents });
/** Asks the server whether the last play still waits for the deck's choice. Never throws. */
export async function checkHeld(): Promise<boolean> {
  if (DEMO) {
    // ?demo&held=N: a held deck of N videos (to try a reload in the middle of the deck without the server)
    const n = Number(dev("held") ?? 0);
    held = n > 0 && localStorage.getItem("lbDemoHeldDone") !== "1" ? demoHeld(n) : null;
    return !!held;
  }
  const p = await call<Play | null>("/api/plays/last").catch(() => null);
  held = p?.held && p.cards?.length ? p : null;
  return !!held;
}
function demoHeld(n: number): Play {
  const cards = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: t("deck.video", { n: i + 1 }) }));
  return { play_id: 1, prize_id: 0, order_id: null, videos: n, won_tries: 0, discount: 0, sector: null, stars_balance: wallet.stars, held: true, cards } as unknown as Play;
}
/** The undecided deck, once: it becomes the last play (choose() answers for it). */
export function takeHeld(): { play: Play; prize: Prize } | null {
  const p = held;
  held = null;
  if (!p) return null;
  lastPlay = p;
  return { play: p, prize: prizeOfPlay(p) };
}

// ---- the owner sees the editor's gear (the room's admin route answers 200 only to him) ----
export async function isOwner(): Promise<boolean> {
  if (DEMO) return dev("owner") !== null;
  try {
    await call("/api/admin/room");
    localStorage.setItem("lbOwner", "1");
    return true;
  } catch {
    try {
      localStorage.setItem("lbOwner", "0");
    } catch {
      /* storage off */
    }
    return false;
  }
}
export const wasOwner = (): boolean => {
  try {
    return !DEMO && localStorage.getItem("lbOwner") === "1";
  } catch {
    return false;
  }
};

function fromState(s: ServerState, free: boolean): void {
  wallet.free = !!free;
  wallet.tries = s.tries.balance + (wallet.free ? 1 : 0);
  wallet.stars = s.stars ?? 0;
  wallet.keys = s.keys ?? 0;
  wallet.won = s.won_total ?? 0;
  wallet.price = s.tries.price_stars ?? s.spin_price ?? 25;
  emit();
}

export async function refresh(): Promise<void> {
  if (DEMO) return emit();
  const s = await call<ServerState>("/api/state");
  state = s;
  fromState(s, s.games.find((x) => x.kind === "wheel")?.free_available ?? false);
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
  if (wallet.tries > 0) return "try";
  if (wallet.stars >= wallet.price) return "stars";
  return "none";
}

let asking = false;
/** Asks for a spin. Resolves with the decided sector BEFORE any animation. Throws ApiError no_tries/no_stars. */
export async function spin(): Promise<SpinResult> {
  if (asking) throw new ApiError("busy", "busy");
  asking = true;
  try {
    const mode = nextSpin();
    if (DEMO) {
      if (mode === "none") throw new ApiError("no tries", "no_tries", 400);
      const forced = dev("to");
      const index = forced !== null ? Math.max(0, Math.min(sectors.length - 1, Number(forced))) : Math.floor(Math.random() * sectors.length);
      if (mode === "try") {
        wallet.tries -= 1;
        wallet.free = false;
      } else wallet.stars -= wallet.price;
      const prize = sectors[index].prize;
      lastPlay = null;
      emit();
      return { index, prize, play: null, paid: mode === "stars", wallet: { ...wallet } };
    }
    const body: Record<string, unknown> = { game_id: gameId, tier_id: tierId, request_id: requestId(), deck: true };
    if (mode === "stars") body.pay = "stars";
    const res = await once<Play>("/api/play", body);
    lastPlay = res;
    let index = sectors.findIndex((s, i) => (res.sector == null ? s.ids.includes(res.prize_id) : (s.index ?? i) === res.sector));
    if (index < 0) index = res.params?.segment ?? 0;
    if (res.free) wallet.free = false;
    // the try is spent now; won tries arrive with the landing (applyWin)
    wallet.tries = res.tries - res.won_tries + (wallet.free ? 1 : 0);
    wallet.stars = res.stars_balance;
    emit();
    const prize = prizeOfPlay(res);
    return { index, prize, play: res, paid: mode === "stars", wallet: { ...wallet } };
  } finally {
    asking = false;
  }
}

/** The win window is open: numbers the win adds become visible, the server learns the prize was shown. */
export function applyWin(r: SpinResult): void {
  if (r.play) wallet.tries = r.play.tries + (wallet.free ? 1 : 0);
  else if (r.prize.kind === "ticket") wallet.tries += r.prize.n;
  emit();
  if (r.play && !r.play.held) call("/api/play/shown", { order_id: r.play.order_id, play_id: r.play.play_id }).catch(() => undefined);
}

export async function roomSpin(): Promise<{ index: number; prize: Prize; res: RoomSpin | null }> {
  if (wallet.keys <= 0) throw new ApiError("no keys", "no_keys", 400);
  if (DEMO) {
    const index = dev("to") !== null ? Number(dev("to")) : Math.floor(Math.random() * roomSectors.length);
    wallet.keys -= 1;
    wallet.stars += roomSectors[index].n;
    emit();
    return { index, prize: roomSectors[index], res: null };
  }
  const res = await once<RoomSpin>("/api/room/spin", { request_id: requestId() });
  wallet.keys = res.keys;
  wallet.stars = res.stars_balance;
  emit();
  return { index: res.index, prize: roomSectors[res.index] ?? prizeOf({ stars: res.stars }), res };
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

/** Deck decision: sold cards give keys. */
export async function choose(sell: number[]): Promise<number> {
  if (DEMO && lastPlay) {
    localStorage.removeItem(deckKey(lastPlay.play_id));
    localStorage.setItem("lbDemoHeldDone", "1");
  }
  if (DEMO || !lastPlay) {
    wallet.keys += sell.length;
    emit();
    return wallet.keys;
  }
  const r = await call<{ keys: number }>("/api/play/choose", { play_id: lastPlay.play_id, sell });
  localStorage.removeItem(deckKey(lastPlay.play_id));
  wallet.keys = r.keys;
  emit();
  return r.keys;
}

// demo: ?fail=<text> makes purchases refuse with that text, as the server would (to see the refusal in the sheets)
const demoRefuse = () => {
  const f = dev("fail");
  if (f !== null) throw new ApiError(f || "refused", "refused", 400);
};

export async function buyTries(count: number, method: string): Promise<{ url?: string }> {
  if (DEMO) {
    demoRefuse();
    wallet.tries += count;
    emit();
    return {};
  }
  return call<{ url: string }>("/api/tries/buy", { count, method });
}
export async function topup(stars: number): Promise<{ url?: string }> {
  if (DEMO) {
    demoRefuse();
    wallet.stars += stars;
    emit();
    return {};
  }
  return call<{ url: string }>("/api/wallet/topup", { stars });
}

const AGO: [string, number, number][] = [["topup", 100, 40], ["spin", -25, 95], ["win", 60, 96], ["spin", -25, 400], ["spin", -25, 1300], ["topup", 250, 2900], ["win", 30, 4300], ["spin", -25, 8700]];
export async function history(before?: number): Promise<{ items: HistoryItem[]; next: number | null }> {
  if (DEMO) {
    if (dev("empty") !== null) return { items: [], next: null };
    const now = Date.now();
    return { items: AGO.map(([kind, amount, m], i) => ({ id: i + 1, kind, amount, at: new Date(now - m * 60_000).toISOString() })), next: null };
  }
  return call<{ items: HistoryItem[]; next: number | null }>(`/api/wallet/history${before ? `?before=${before}` : ""}`).catch(() => ({ items: [], next: null }));
}
