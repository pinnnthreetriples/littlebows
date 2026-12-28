// ---- «👑 Режим владельца» (owner 2026-12-18): the owner spins the real wheels on the page alone, as the demo does ----
// No play, spin, chest, deck, purchase, gift or withdrawal reaches the server while it is on, so nothing is spent, given or counted; the server is only
// asked for real blurred pieces, the chests' price and the shop's video price (webapp/admin_practice.py, an admin's endpoint). The owner picks the
// sector a wheel stops on (a tap on it; another tap: chance again). Only the owner may switch it on; the numbers the page
// shows meanwhile are its own, and the server's come back when it is switched off.
// Here: whether it is on, what it shows, the made-up player on the screen. It is switched in practiceSwitch.ts, what its plays do is in madeUp.ts.
import { ApiError, call, DEMO, type GiftState, type WithdrawState } from "../api";
import { muteEvents } from "../events";
import { t } from "../i18n";
import { DEMO_VIDEO_STARS } from "./demo";

let practice = false;
export function switchPractice(on: boolean): void {
  if (!on && practice) {
    loading = null;
    retry = false;
    practiceInfo = { peeks: [], chest_price: 0, video_stars: 0 };
  }
  practice = on;
  muteEvents(on);
}
/** The server no longer calls the player the owner (state.ts `refresh`). */
export function practiceGone(): void {
  switchPractice(false);
  pretend = null;
}
/** what the practice asks the server for: real blurred pieces, the chests' price, the shop's price of one video in stars */
type PracticeInfo = { peeks: string[]; chest_price: number; video_stars: number };
let practiceInfo: PracticeInfo = { peeks: [], chest_price: 0, video_stars: 0 };
export const practiceNow = (): PracticeInfo => practiceInfo;
/** the price of a video on the page alone: the shop's own in the practice */
export const videoStars = (): number => (practice && practiceInfo.video_stars) || DEMO_VIDEO_STARS;
const picks = { wheel: null as number | null, room: null as number | null };
export const dropPicks = (): void => void (picks.wheel = picks.room = null);
const practiceSubs = new Set<(on: boolean) => void>();
export const tellPractice = (on: boolean): void => practiceSubs.forEach((f) => f(on));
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
let loading: Promise<void> | null = null;
let retry = false;
export function practiceLoad(): Promise<void> {
  if (DEMO) {
    practiceInfo = { ...practiceInfo, video_stars: DEMO_VIDEO_STARS };
    return Promise.resolve();
  }
  if (loading) return loading;
  const req = call<Partial<PracticeInfo>>("/api/admin/practice").then((got) => {
    if (loading !== req || !practice) return;
    retry = false;
    practiceInfo = { peeks: got.peeks ?? [], chest_price: got.chest_price ?? 0, video_stars: got.video_stars ?? 0 };
  }).catch((e: unknown) => {
    if (loading === req) retry = e instanceof ApiError && e.code === "network";
  }).finally(() => {
    if (loading === req) loading = null;
  });
  return (loading = req);
}
/** Retry a failed connection in the background. An empty list is a valid answer, even across openings. */
export async function practiceReady(): Promise<void> {
  if (loading) await loading;
  if (practice && retry) await practiceLoad();
}
export function practiceShuffle(): void {
  const p = [...practiceInfo.peeks];
  for (let i = p.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  practiceInfo = { ...practiceInfo, peeks: p };
}
/** The practice's pieces for `n` videos, in turn ("" when there are none). */
export const practicePeeks = (n: number): string[] => Array.from({ length: n }, (_, i) => practiceInfo.peeks[i % Math.max(1, practiceInfo.peeks.length)] ?? "");
/** The made-up cards of a practice deck of `n` videos, with real pieces; null outside the practice. */
export function practiceCards(n: number): { id: number; name: string; peek: string | null }[] | null {
  if (!practice) return null;
  const urls = practicePeeks(n);
  return Array.from({ length: n }, (_, i) => ({ id: i + 1, name: t("deck.video", { n: i + 1 }), peek: urls[i] || null }));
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
let pretend: Pretend | null = null;
export const setPlayer = (p: Pretend | null): void => void (pretend = p);
/** A made-up player is on the screen. */
export const pretending = (): boolean => !!pretend;
/** … and he is a newcomer. */
export const asNewcomer = (): boolean => !!pretend?.newcomer;
