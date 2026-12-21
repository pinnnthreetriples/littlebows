// Where the deck was opened from: its way-out button names that game (owner 2026-12-21: «К КОЛЕСУ» after a deck won in
// «Сапёр» sent the player's eye to the wheel he was not on). games/chest/open.ts sets it for the deck's life.
import type { Key } from "../../services/i18n";

export type DeckFrom = "wheel" | "sapper";
let from: DeckFrom = "wheel";
export const setDeckFrom = (f: DeckFrom): void => void (from = f);
/** the way-out button's words and its short wording */
export const backWords = (): { full: Key; short: Key } =>
  from === "sapper" ? { full: "deck.toSapper", short: "deck.toSapper.short" } : { full: "deck.toWheel", short: "deck.toWheel.short" };
