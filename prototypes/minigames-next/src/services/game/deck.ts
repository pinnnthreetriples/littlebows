// The deck of a won video: one left undecided waits here for the home, and the player's choice of its cards goes to the server.
import type { Prize } from "../../design/catalog";
import { call, DEMO, isUndecided, type DeckAnswer, type Play } from "../api";
import { demoDeck } from "./demo";
import { demoSell, practiceSell } from "./madeUp";
import { dropDeck, last, ofSapper, prizeOfPlay, setLast, setPast } from "./plays";
import { inPractice } from "./practice";
import { forget, playKey, wrote } from "./requests";
import { gameOf, refresh, serverState } from "./state";
import { unseenStreak } from "./streak";
import { forgetUnseen, leftUnseen, seenPlay, underWay } from "./unseen";
import { emit, hidden, setCounts, wallet } from "./wallet";

// ---- a deck left undecided (the app was closed or reloaded in the middle of it) ----
let held: Play | null = null;
export const dropHeld = (): void => void (held = null);
/** Chests of a «Скидка» left before they were on the screen: the last play may be another one by now, and theirs is not `held`
 *  to the server, so it is asked for by its id while it waits. */
const saleLeft = (p: Play): boolean => !openable(p) && !!p.sale && p.sale.state !== "done";
/** The last play, or the player's own play by its id. null: there is none; undefined: no answer. */
export const askLast = (playId?: number): Promise<Play | null | undefined> =>
  call<Play | null>(playId === undefined ? "/api/plays/last" : `/api/plays/last?play=${playId}`).catch(() => undefined);
const openable = (p: Play): boolean => !!(p.held && (p.cards?.length || p.chests));

// ---- outcomes owed: a play of a page that is gone, whose end the player has not seen ----
const owed: Play[] = [];
/** given to be shown on this page: one whose window could not come is not told again by itself (its stored mark stays) */
const taken = new Set<number>();
/** the one to show first: a win of «Сапёр», then any other; its bomb waits for him */
const rank = (p: Play): number => (!ofSapper(p) ? 1 : prizeOfPlay(p).kind === "empty" ? 2 : 0);
/** Is there still something to tell: videos sent to the chat, a sale over and the wheel's miss are not. */
function stillOwed(p: Play): boolean {
  const kind = prizeOfPlay(p).kind;
  if (kind === "video") return openable(p);
  if (kind === "discount" && !p.coupon) return !!p.sale && p.sale.state !== "done";
  return kind !== "empty" || ofSapper(p);
}
function owe(playId: number, p: Play | null): void {
  if (taken.has(playId) || !leftUnseen().includes(playId)) return; // told or seen meanwhile
  dropOwed(playId);
  if (p?.play_id !== playId || !stillOwed(p)) return forgetUnseen(playId);
  owed.push(p);
  owed.sort((a, b) => rank(a) - rank(b));
}
export const owedPlay = (): Play | null => owed[0] ?? null;
export const owedOfSapper = (): Play | null => owed.find(ofSapper) ?? null;
/** One play, or all of them, is owed no more. */
export function dropOwed(playId?: number): void {
  for (let i = owed.length - 1; i >= 0; i--) if (playId === undefined || owed[i].play_id === playId) owed.splice(i, 1);
}
/** The first owed outcome that is not of «Сапёр» (its own are shown in its scene). */
export const owedWheel = (): Play | null => owed.find((p) => !ofSapper(p)) ?? null;
/** That outcome, once: it becomes the last play. It stays stored until its window is up (play.ts `applyWin`). */
export function takeOwed(): { play: Play; prize: Prize } | null {
  const p = owedWheel();
  if (!p) return null;
  dropOwed(p.play_id);
  taken.add(p.play_id);
  setLast(p);
  return { play: p, prize: prizeOfPlay(p) };
}
/** Asks for the stored plays not answered yet, those of «Сапёр» first. Never throws. */
export const askOwed = (): Promise<[number, Play | null | undefined][]> =>
  Promise.all(leftUnseen(gameOf("mines")?.id).filter((id) => !taken.has(id) && !owed.some((p) => p.play_id === id)).map(async (id): Promise<[number, Play | null | undefined]> => [id, await askLast(id)]));

/** Asks the server whether the last play still waits for the deck's choice, and how the plays left unseen ended. Never throws.
 * `asked`, `askedOwed`: the questions already on their way (load). */
export async function checkHeld(asked?: ReturnType<typeof askLast>, askedOwed?: ReturnType<typeof askOwed>): Promise<boolean> {
  // the practice keeps its own made-up deck and never opens a real one (its choice would not reach the server)
  if (inPractice()) return !!held;
  if (DEMO) return !!(held = demoDeck());
  const sale = held && saleLeft(held) ? held : null;
  const [p, byId, saleNow] = await Promise.all([asked ?? askLast(), askedOwed ?? askOwed(), sale ? askLast(sale.play_id) : undefined]);
  if (inPractice()) return !!held; // switched on meanwhile
  for (const [id, play] of byId) if (play !== undefined) owe(id, play);
  if (sale && held === sale) {
    if (saleNow === undefined || (saleNow && stillOwed(saleNow))) {
      held = saleNow ?? sale;
      return true;
    }
    seenPlay(sale);
    held = null;
    emit();
  }
  // no answer changes nothing: chests forgotten over a blip would let the next tap pay for a new game
  if (p === undefined) return !!held;
  if (p) setPast({ played: true });
  unseenStreak(p);
  const had = !!held;
  // one given to be shown is not owed again: if its window never came, what it won waits as a deck left behind
  const unseen = !!p && leftUnseen().includes(p.play_id);
  const shown = unseen && taken.has(p!.play_id), left = unseen && !shown;
  if (p && left) owe(p.play_id, p);
  // a play still under way on this page is not a deck left behind
  held = p && !left && (openable(p) || (shown && saleLeft(p))) && !underWay(p.play_id) ? p : null;
  // the deck of a play whose answer was lost opens from here: its request is over (sent again after the deck is decided,
  // it would bring the finished play back as a new one)
  if (held) forget(playKey(held.game_id));
  if (had !== !!held) emit(); // the home's button says what the next tap does
  return !!held;
}
/** The choice of this play's deck or chests is answered: it waits no more. */
export function answered(playId: number): void {
  if (held?.play_id !== playId) return;
  held = null;
  emit();
}
/** The kind of game ("wheel", "mines"…) the waiting deck is of; null: none waits. */
export function heldGame(): string | null {
  const p = held;
  if (!p) return null;
  return ofSapper(p) ? "mines" : (serverState()?.games.find((g) => g.id === p.game_id)?.kind ?? "wheel");
}
/** The chests were left undecided (Back): they wait here, and the next tap on a game opens them, not a new play. */
export function leaveDeck(): void {
  held = last();
  emit();
}
/** A deck is known here to wait. */
export const deckLeft = (): boolean => !!held;
/** Does it still wait? The server says it: the time to choose may have run out. */
export const deckWaits = async (): Promise<boolean> => !!held && checkHeld();
/** The undecided deck, once: it becomes the last play (choose() answers for it). */
export function takeHeld(): { play: Play; prize: Prize } | null {
  const p = held;
  held = null;
  if (!p) return null;
  setLast(p);
  return { play: p, prize: prizeOfPlay(p) };
}

/** Deck decision: sold cards give keys. */
export async function choose(sell: number[]): Promise<number> {
  if (inPractice()) return practiceSell(sell.length);
  const lastPlay = last();
  if (DEMO || !lastPlay) return demoSell(sell.length);
  const playId = lastPlay.play_id;
  let r: DeckAnswer;
  try {
    r = await call<DeckAnswer>("/api/play/choose", { play_id: playId, sell });
  } catch (e) {
    // a refusal is final (the time to choose ran out, the deck went to the chat): the stored choices go, the numbers are
    // read again
    if (!isUndecided(e)) {
      dropDeck(playId);
      answered(playId);
      void refresh().catch(() => undefined);
    }
    throw e;
  }
  wrote();
  dropDeck(playId);
  answered(playId);
  setCounts({ keys: r.keys - hidden.keys });
  emit();
  return wallet.keys;
}
