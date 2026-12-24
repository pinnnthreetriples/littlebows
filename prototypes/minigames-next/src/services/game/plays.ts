// The player's plays as the page knows them: the one being asked now, the last one with the choices made in its deck, whether there ever
// was one.
import { prizeOf, type Prize } from "../../design/catalog";
import type { Play } from "../api";
import type { Wallet } from "./wallet";

export interface SpinResult { index: number; prize: Prize; play: Play | null; paid: boolean; wallet: Wallet }

/** a play is asked and not answered yet */
let asking = false;
export const isAsking = (): boolean => asking;
export const setAsking = (on: boolean): void => void (asking = on);

let lastPlay: Play | null = null;
export const last = (): Play | null => lastPlay;
export const setLast = (p: Play | null): void => void (lastPlay = p);
/** What the client can tell of a player's past: the wallet history came back empty, a play was ever seen (the last one, a
 * spin of this session). The server has no «plays so far» number: a player with none of these has surely not spun. */
const past = { historyEmpty: false, played: false };
const seen: Readonly<typeof past> = past;
export { seen as past };
export const setPast = (p: Partial<typeof past>): void => void Object.assign(past, p);
/** A play of «Сапёр» is known by what its hats show, the game closed meanwhile or not. */
export const ofSapper = (p: Play): boolean => !!p.params?.reveal;
export const prizeOfPlay = (res: Play): Prize =>
  prizeOf({ videos: res.videos, tries: res.won_tries, discount: res.discount, coupon: res.coupon, rarity: res.rarity, name: res.product_name, price_cents: res.price_cents, price_stars: res.price_stars });

// Each card's choice is stored on the device the moment it is made (the server takes the whole deck at once, at the
// end), so a reload in the middle of a deck brings the decided cards back to their piles.
type DeckChoice = "s" | "g";
const deckKey = (playId: number) => `lbDeck:${playId}`;
/** The stored choices of a deck go; a storage that refuses must not break the answer being handled. */
export function dropDeck(playId: number): void {
  try {
    localStorage.removeItem(deckKey(playId));
  } catch {
    /* storage off */
  }
}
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
