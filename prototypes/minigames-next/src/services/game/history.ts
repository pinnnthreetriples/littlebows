// What the profile and the history ask the server for: the player's photo and the pages of his ledger.
import { call, DEMO, photo, type HistoryPage } from "../api";
import { demoHistory, demoPhoto } from "./demo";
import { asNewcomer } from "./practice";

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
 * won_discount). `next` is the server's cursor for the page after it, sent back as it came (an opaque string). Throws when it did not come. */
export async function history(before?: string): Promise<HistoryPage> {
  if (asNewcomer()) return { items: [], next: null };
  if (DEMO) return demoHistory();
  const q = before !== undefined && before !== "" ? `?before=${encodeURIComponent(String(before))}` : "";
  return call<HistoryPage>(`/api/wallet/history${q}`);
}
