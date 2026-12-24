// «ОПЛАТИТЬ» of the tries' shop and of the top-up (one code for both): with one way to pay on, the button goes straight
// to it; with two, the panel turns to a second page «ОПЛАТА» with equal rows, «ЗВЁЗДАМИ» and «КРИПТО», and over them «МОИ ЗВЁЗДЫ» when the
// player's own stars of the game cover what he buys (owner 2026-12-24: the days in a row give stars, tries are bought with them). The page
// keeps the sheet and its chosen pack (it is the same sheet): the cross, Telegram's Back bring the first page back as it was.
import gsap from "gsap";
import { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { ease } from "../../design/tokens";
import type { ArtName } from "../../design/art";
import { num, usd, type Key } from "../../services/i18n";
import type { Sheet } from "./base";
import { tk } from "./flows";
import { payRow, type PayRow, type RowSum } from "./parts";

const K = sheetsLook, C = K.payChoice;
/** «wallet»: the stars of the game the player has to play with */
export type PayMethod = "stars" | "cryptobot" | "wallet";
/** What is asked for the thing: in Telegram's stars, in cents, and in the player's own stars of the game (null: they do not cover it). */
export interface Ask { stars: number; cents: number; own: number | null }

/** What a tap on the sheet's «ОПЛАТИТЬ» does: `run(method, price)` at once when only one way is on (Telegram's window names the price),
 *  else the pay window opens first, each way with what it takes. The player's own stars go with the tap itself, so they are always asked
 *  about there. `price`: the stars the player saw. A thing that costs nothing (a 100 % code) is taken at once. */
export function payTap(s: Sheet, ways: { stars: boolean; crypto: boolean }, run: (method: PayMethod, price: number) => void, ask?: () => Ask): () => void {
  return () => {
    const a = ask?.() ?? null, on: PayMethod[] = [...(a && a.own !== null ? ["wallet" as const] : []), ...(ways.stars ? ["stars" as const] : []), ...(ways.crypto ? ["cryptobot" as const] : [])];
    const take = (m: PayMethod): void => run(m, (m === "wallet" ? a?.own : a?.stars) ?? 0);
    if (!on.length) return;
    if (a?.stars === 0) take(ways.stars ? "stars" : "cryptobot");
    else if (on.length > 1 || on[0] === "wallet") openChoice(s, on, take, a);
    else take(on[0]);
  };
}

const ROWS = { wallet: ["st_coin", "sheets.viaMine"], stars: ["rb_star", "sheets.viaStars"], cryptobot: ["ic_crypto", "sheets.viaCrypto"] } as const satisfies Record<PayMethod, readonly [ArtName, Key]>;

/** what the row of a way says it takes */
const sumOf = (m: PayMethod, a: Ask): RowSum => (m === "cryptobot" ? { text: usd(a.cents) } : { text: num((m === "wallet" ? a.own : a.stars) ?? 0), star: true });

function openChoice(s: Sheet, on: readonly PayMethod[], run: (method: PayMethod) => void, ask: Ask | null): void {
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
  const make = (m: PayMethod, tight: boolean, size?: number): PayRow =>
    payRow(ROWS[m][0], tk(ROWS[m][1]), w, () => take(m), { sum: ask ? sumOf(m, ask) : undefined, size, tight });
  let rows = on.map((m) => make(m, false));
  const tight = rows.some((r) => r.word.squeeze < 1);
  if (tight) {
    for (const r of rows) r.destroy({ children: true });
    rows = on.map((m) => make(m, true));
  }
  // a narrow window shrinks the longer word: the other one comes down to the same size, the rows stay equal
  const size = Math.min(...rows.map((r) => r.word.style.size));
  rows = rows.map((r, i) => {
    if (r.word.style.size <= size) return r;
    r.destroy({ children: true });
    return make(on[i], tight, size);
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
