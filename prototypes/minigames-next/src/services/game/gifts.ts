// «СУПЕР-ПРИЗ» and «ПОЛНЫЙ ДОСТУП» are taken here; how far the player is to them is in numbers.ts.
import { DEMO, dev, type GiftKind, type ServerGift, type ServerGifts } from "../api";
import { giftHere, giftSlow } from "./madeUp";
import { setGifts, tookGift } from "./numbers";
import { inPractice } from "./practice";
import { paid, wrote } from "./requests";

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
