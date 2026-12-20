// The shop's price of one video, read out of the server's offer (no page, no network: a test reads it as it is).
import type { ServerOffer } from "./api";

/** The price of one video in stars, as the server states it: in the won offer's counts (`was` is "<stars>⭐" for `count`
 * videos), or in the newbie's pack — a player whose best discount is the newbie's gets that offer, also after winning a
 * smaller one on the wheel, and the discount window then had no prices (owner 2026-12-20); null when it says none
 * (dollars, no counts and no pack). */
export const unitOf = (o: ServerOffer): number | null => {
  for (const x of o.options ?? []) {
    const m = /^(\d+)\s*⭐/u.exec(x.was);
    if (m && x.count > 0 && Number(m[1]) > 0) return Number(m[1]) / x.count;
  }
  const p = o.pack;
  return p && p.count > 0 && p.stars > 0 ? p.stars / p.count : null;
};
