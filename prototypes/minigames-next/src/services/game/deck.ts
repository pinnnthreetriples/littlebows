// The deck of a won video: one left undecided waits here for the home, and the player's choice of its cards goes to the server.
import type { Prize } from "../../design/catalog";
import { call, DEMO, isUndecided, type DeckAnswer, type Play } from "../api";
import { demoDeck, demoHeld } from "./demo";
import { demoSell, practiceSell } from "./madeUp";
import { dropDeck, last, prizeOfPlay, setLast, setPast, type SpinResult } from "./plays";
import { inPractice } from "./practice";
import { forget, playKey, wrote } from "./requests";
import { refresh } from "./state";
import { unseenStreak } from "./streak";
import { emit, hidden, setCounts, wallet } from "./wallet";

// ---- a deck left undecided (the app was closed or reloaded in the middle of it) ----
let held: Play | null = null;
export const dropHeld = (): void => void (held = null);
export const askLast = (): Promise<Play | null> => call<Play | null>("/api/plays/last").catch(() => null);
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
  const had = !!held;
  held = p?.held && (p.cards?.length || p.chests) ? p : null;
  // the deck of a play whose answer was lost opens from here: its request is over (sent again after the deck is decided,
  // it would bring the finished play back as a new one)
  if (held) forget(playKey(held.game_id));
  if (had !== !!held) emit(); // the home's button says what the next tap does
  return !!held;
}
/** A game left before its win window: the deck it won waits for the home, which opens it as after a reload. */
export function keepHeld(r: SpinResult): void {
  if (r.play ? r.play.held : r.prize.kind === "video") held = r.play ?? demoHeld(r.prize.n);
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
