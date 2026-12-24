// «ОПЛАТИТЬ» of the tries' shop and of the top-up (one code for both): with one way to pay on, the button goes straight
// to it; with two, the panel turns to a second page «ОПЛАТА» with equal rows, «ЗВЁЗДАМИ» and «КРИПТО», and over them «МОИ ЗВЁЗДЫ» when the
// player's own stars of the game cover what he buys (owner 2026-12-24: the days in a row give stars, tries are bought with them). The page
// keeps the sheet and its chosen pack (it is the same sheet): the cross, Telegram's Back bring the first page back as it was.
import gsap from "gsap";
import { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { ease } from "../../design/tokens";
import type { ArtName } from "../../design/art";
import type { Key } from "../../services/i18n";
import type { Sheet } from "./base";
import { tk } from "./flows";
import { payRow } from "./parts";

const K = sheetsLook, C = K.payChoice;
/** «wallet»: the stars of the game the player has to play with */
export type PayMethod = "stars" | "cryptobot" | "wallet";

/** What a tap on the sheet's «ОПЛАТИТЬ» does: `run(method)` at once when only one way is on, else the pay window opens first. `own`: the
 *  player's own stars cover it now. */
export function payTap(s: Sheet, ways: { stars: boolean; crypto: boolean }, run: (method: PayMethod) => void, own?: () => boolean): () => void {
  return () => {
    const on: PayMethod[] = [...(own?.() ? ["wallet" as const] : []), ...(ways.stars ? ["stars" as const] : []), ...(ways.crypto ? ["cryptobot" as const] : [])];
    if (on.length > 1) openChoice(s, on, run);
    else if (on.length) run(on[0]);
  };
}

const ROWS = { wallet: ["st_coin", "sheets.viaMine"], stars: ["rb_star", "sheets.viaStars"], cryptobot: ["ic_crypto", "sheets.viaCrypto"] } as const satisfies Record<PayMethod, readonly [ArtName, Key]>;

function openChoice(s: Sheet, on: readonly PayMethod[], run: (method: PayMethod) => void): void {
  if (s.onPage) return;
  const R = C.row, w = s.inner, page = new Container({ label: "payChoice" });
  let chosen = false;
  // a method is taken once: the window is gone with the tap, a second tap finds nothing under it
  const take = (m: PayMethod): void => {
    if (chosen) return;
    chosen = true;
    s.leavePage();
    run(m);
  };
  const ways = on.map((m): [ArtName, string, PayMethod] => [ROWS[m][0], tk(ROWS[m][1]), m]);
  let rows = ways.map(([art, word, m]) => payRow(art, word, w, () => take(m)));
  // a narrow window shrinks the longer word: the other one comes down to the same size, the rows stay equal
  const size = Math.min(...rows.map((r) => r.word.style.size));
  rows = rows.map((r, i) => {
    if (r.word.style.size <= size) return r;
    r.destroy({ children: true });
    return payRow(ways[i][0], ways[i][1], w, () => take(ways[i][2]), size);
  });
  // the window is short on any screen: the full room under the ribbon's stars, never the tight one of a low screen
  let y = K.layout.border + C.top;
  rows.forEach((r, i) => {
    r.position.set(K.layout.border + w / 2, y + R.h / 2);
    page.addChild(r);
    y += R.h + R.gap;
    gsap.from(r, { y: r.y + C.in.rise, alpha: 0, duration: C.in.duration, delay: i * C.in.step, ease: ease.out });
  });
  s.page(page, y - R.gap + C.bottom + K.layout.border, tk("sheets.payWith"));
}
