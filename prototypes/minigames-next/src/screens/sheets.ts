// The game's bottom sheets, in Pixi (old shell/v3.html sheets, funnel/sheets.js, shell/profile.js): the tries shop, the
// stars top-up (closed: services/game/shop.ts `topupClosed`), «almost enough», «a key is needed» and the discount offer. Each opener returns a Promise that resolves when
// its sheet is closed. The base is sheets/base.ts; what each sheet draws is in its own file; what it does with the server
// (buy, invoice, top-up) is in sheets/flows.ts.
// Each sheet is a piece of its own, fetched the first time it opens, or ahead by `fetchSheets` (main.ts, once the home
// rests): the start does not download what no one has tapped yet.
import { aheadAtRest } from "../core/ahead";
import { shortOpened } from "../services/events";
import { getWallet, topupClosed, triesToPay, type StreakGift } from "../services/game";

export type { TgReason } from "./sheets/telegramOnly";

const almost = () => import("./sheets/almost");
const key = () => import("./sheets/key");
const offer = () => import("./sheets/offer");
const shop = () => import("./sheets/shop");
const topup = () => import("./sheets/topup");
const lure = () => import("./sheets/lure");
const freeVideo = () => import("./sheets/freeVideo");
const prize = () => import("./sheets/prize");
const streak = () => import("./sheets/streak");
const telegramOnly = () => import("./sheets/telegramOnly");
const withdraw = () => import("./sheets/withdraw");

type M<T extends () => Promise<unknown>> = Awaited<ReturnType<T>>;
// «не хватает» (the analytics' short_open): what is missing and how many of it
export const openAlmost = async (...a: Parameters<M<typeof almost>["openAlmost"]>) => {
  shortOpened("stars", Math.max(0, a[0] - getWallet().play));
  return (await almost()).openAlmost(...a);
};
export const openNoKey = async (...a: Parameters<M<typeof key>["openNoKey"]>) => {
  shortOpened("keys", 1);
  return (await key()).openNoKey(...a);
};
export const openOffer = async (...a: Parameters<M<typeof offer>["openOffer"]>) => (await offer()).openOffer(...a);
export const openShop = async (...a: Parameters<M<typeof shop>["openShop"]>) => {
  const need = a[0]?.need;
  if (need) shortOpened("tries", Math.max(1, need - triesToPay()));
  return (await shop()).openShop(...a);
};
export const openTopup = async (...a: Parameters<M<typeof topup>["openTopup"]>) => {
  if (a[0]) shortOpened("stars", Math.max(1, a[0] - getWallet().stars));
  return (await topup()).openTopup(...a);
};
export const openRoomLure = async (...a: Parameters<M<typeof lure>["openRoomLure"]>) => (await lure()).openRoomLure(...a);
export const openFreeVideo = async (...a: Parameters<M<typeof freeVideo>["openFreeVideo"]>) => (await freeVideo()).openFreeVideo(...a);
export const openPrize = async (...a: Parameters<M<typeof prize>["openPrize"]>) => (await prize()).openPrize(...a);
export const openStreak = async (ask: string, land: Parameters<M<typeof streak>["openStreak"]>[1]) => {
  const m = await streak();
  return m.openStreak(m.streakOf(ask), land);
};
/** the gift of the daily streak that came with a play: its window made ahead, then opened */
export const giftAhead = (g: StreakGift): Promise<void> => streak().then((m) => m.streakAhead(g)).catch(() => undefined);
export const giftAway = (): void => void streak().then((m) => m.streakAway(), () => undefined);
export const openGift = async (...a: Parameters<M<typeof streak>["openGift"]>) => (await streak()).openGift(...a);
/** Both windows of the home's saving cards are made while the home rests; asked again when a card is full. */
export const prizesAtRest = (): void => void prize().then((m) => aheadAtRest(m.prizesAhead), () => undefined);
export const openTelegramOnly = async (...a: Parameters<M<typeof telegramOnly>["openTelegramOnly"]>) =>
  (await telegramOnly()).openTelegramOnly(...a);

export const openWithdraw = async (...a: Parameters<M<typeof withdraw>["openWithdraw"]>) => (await withdraw()).openWithdraw(...a);
/** A tap on the stars: how far they are from being taken out and when the window opens (owner 2026-12-24); the top-up while it is open. */
export const openStars = (): Promise<unknown> => (topupClosed() ? openWithdraw() : openTopup());

/** Fetches every sheet's piece now (a failure waits for the tap that needs it). */
export function fetchSheets(): void {
  for (const f of [almost, key, offer, shop, topupClosed() ? withdraw : topup, lure, freeVideo, prize, streak, telegramOnly]) void f().catch(() => undefined);
}
