// How the player pays, one code for all that sell tries (the shop, «ПОЧТИ ХВАТАЕТ») and for the top-up. With one way to pay with money on,
// the tap goes straight to it; else the panel turns to a page «ОПЛАТА», a row for each way, in one order everywhere (owner 2026-12-26):
// «СО СЧЁТА» (the stars he has won or was given), «КРИПТО», «ЗВЁЗДАМИ». The account asks once more on a page of its own (paySure.ts); with too
// few stars its row is grey and says how many are missing. The pages stand over the same sheet: the cross, Telegram's Back go one page back,
// the chosen pack stays. While they are open they follow the wallet: a price, the stars or a way that changed is shown changed.
import gsap from "gsap";
import { Container } from "pixi.js";
import { drawAhead, type Step } from "../../core/ahead";
import { sfx } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { sheetsLook } from "../../design/parts/sheets";
import { ease, legible } from "../../design/tokens";
import type { ArtName } from "../../design/art";
import { DEMO } from "../../services/api";
import { accountPays, getWallet, methods, onWallet } from "../../services/game";
import { num, type Key } from "../../services/i18n";
import { Ribbon } from "../../ui/pixi/ribbon";
import { stopTree, type Sheet } from "./base";
import { tk } from "./flows";
import { payRow, type PayRow, type RowOpts } from "./parts";
import { surePage, type Own, type SurePage, type Thing } from "./paySure";

const K = sheetsLook, C = K.payChoice;
/** «wallet»: the stars of the player's account */
export type PayMethod = "wallet" | "cryptobot" | "stars";
/** the ways to pay with money that are on */
export interface Ways { stars: boolean; crypto: boolean }
/** What is asked for the thing: in Telegram's stars, and from the player's account (null: it does not pay here). */
export interface Ask extends Omit<Thing, "off"> { stars: number; own: Own | null }

export const waysOf = (): Ways => {
  const on = methods();
  return { stars: on.includes("stars"), crypto: on.includes("cryptobot") || DEMO };
};
/** What the account is asked for a pack that costs `price` there. */
export const ownFor = (price: number): Own | null => (accountPays() ? { price, have: getWallet().stars } : null);

/** the ways to pay for the thing now, in their order */
const waysFor = (w: Ways, a: Ask | null): PayMethod[] => [...(a?.own ? ["wallet" as const] : []), ...(w.crypto ? ["cryptobot" as const] : []), ...(w.stars ? ["stars" as const] : [])];

/** What a tap on the thing does: `run(method, price)` at once when only one way is on (Telegram's window names the price), else the pay
 *  window opens first, each way with what it takes. The stars of the account go with the tap itself, so they are always asked about there.
 *  `price`: the stars the player saw. A thing that costs nothing (a 100 % code) is taken at once. */
export function payTap(s: Sheet, ways: () => Ways, run: (method: PayMethod, price: number) => void, ask?: () => Ask): () => void {
  return () => {
    const w = ways(), a = ask?.() ?? null, on = waysFor(w, a);
    if (!on.length) return;
    if (a?.stars === 0 && (w.stars || w.crypto)) run(w.stars ? "stars" : "cryptobot", 0);
    else if (on.length > 1 || on[0] === "wallet") openChoice(s, () => ({ on: waysFor(ways(), ask?.() ?? null), ask: ask?.() ?? null }), run);
    else run(on[0], a?.stars ?? 0);
  };
}

const ROWS = { wallet: ["st_coin", "sheets.viaAccount"], stars: ["rb_star", "sheets.viaStars"], cryptobot: ["ic_crypto", "sheets.viaCrypto"] } as const satisfies Record<PayMethod, readonly [ArtName, Key]>;

/** The stars the row of a way says it takes; crypto names no sum: the prices of the game are in stars alone (docs/DESIGN-SYSTEM.md). */
const sumOf = (m: PayMethod, a: Ask | null): number | null => (m === "wallet" ? a?.own?.price : m === "stars" ? a?.stars : null) ?? null;
/** the stars the account is short of (0: it has enough) */
const missing = (own: Own | null | undefined): number => (own ? Math.max(0, own.price - own.have) : 0);

/** The rows of the ways `on`, all of one size, one under another on `page`; returns the panel's height. A screen too low for that has lower
 *  rows, and where these do not fit either (a phone on its side) the ways of money stand side by side under the account. */
function layRows(s: Sheet, page: Container, on: readonly PayMethod[], a: Ask | null, tap: (m: PayMethod, row: PayRow) => void): { rows: PayRow[]; h: number } {
  const w = s.inner, short = missing(a?.own), top = K.layout.border + C.top;
  const tall = (R: { h: number; gap: number }, lines: number): number => top + lines * (R.h + R.gap) - R.gap + C.bottom + K.layout.border;
  const low = tall(C.row, on.length) > s.maxH, beside = on.length > 2 && tall(C.low, on.length) > s.maxH, R = low && !beside ? C.low : C.row;
  const least = tall(R, beside ? 2 : on.length), air = Math.max(0, Math.min(C.air, s.maxH - least));
  const half = (w - R.gap) / 2, wide = (i: number): number => (beside && i > 0 ? half : w);
  let look: RowOpts = { low: low && !beside, under: beside };
  const make = (m: PayMethod, i: number, size?: number): PayRow => {
    const row: PayRow = payRow(ROWS[m][0], tk(ROWS[m][1]), wide(i), () => tap(m, row), { ...look, sum: sumOf(m, a), size, short: m === "wallet" && short ? tk("wd.short", { n: num(short) }) : undefined });
    return row;
  };
  let rows = on.map((m, i) => make(m, i));
  // a word that has no room beside its sum: narrower rows first, then the sums under the words
  for (const [next, least] of [[{ tight: true }, 1], [{ under: true }, legible.squeeze]] as const) {
    if (rows.every((r) => r.word.squeeze >= least)) break;
    for (const r of rows) r.destroy({ children: true });
    look = { ...look, ...next };
    rows = on.map((m, i) => make(m, i));
  }
  // a narrow window shrinks the longer word: the other one comes down to the same size, the rows stay equal
  const size = Math.min(...rows.map((r) => r.word.style.size));
  rows = rows.map((r, i) => {
    if (r.word.style.size <= size) return r;
    r.destroy({ children: true });
    return make(on[i], i, size);
  });
  rows.forEach((r, i) => {
    const line = beside ? Math.min(i, 1) : i, x = beside && i > 0 ? half / 2 + (i - 1) * (half + R.gap) : w / 2;
    r.position.set(K.layout.border + x, top + air + line * (R.h + R.gap) + R.h / 2);
    page.addChild(r);
  });
  return { rows, h: least + air };
}

interface Look { on: PayMethod[]; ask: Ask | null }
const says = ({ on, ask: a }: Look): string => `${on} ${a?.stars} ${a?.own?.price} ${a?.own?.have}`;

function openChoice(s: Sheet, look: () => Look, run: (method: PayMethod, price: number) => void): void {
  if (s.onPage || s.isClosed) return;
  const page = new Container({ label: "payChoice" });
  let now = look(), chosen = false, sure: SurePage | null = null;
  // a way is taken once: the pages are gone with the tap, a second tap finds nothing under it
  const take = (m: PayMethod): void => {
    if (chosen) return;
    chosen = true;
    const price = sumOf(m, now.ask) ?? now.ask?.stars ?? 0;
    s.leavePages();
    run(m, price);
  };
  /** the account: with enough stars it asks once more */
  const ask = (own: Own, a: Ask, row: PayRow): void => {
    if (missing(own)) return deny(row);
    const p = (sure = surePage(s, { ...a, off: a.stars < own.price }, own, () => take("wallet")));
    p.node.once("destroyed", () => (sure = null));
    s.page(p.node, p.h, tk("sheets.viaAccount"), { next: true, tick: p.tick });
  };
  const lay = (): { rows: PayRow[]; h: number } =>
    layRows(s, page, now.on, now.ask, (m, row) => (m === "wallet" ? now.ask?.own && ask(now.ask.own, now.ask, row) : take(m)));

  const first = lay();
  first.rows.forEach((r, i) => gsap.from(r, { y: r.y + C.in.rise, alpha: 0, duration: C.in.duration, delay: i * C.in.step, ease: ease.out }));
  page.once("destroyed", onWallet(() => {
    const then = look(), was = now;
    if (s.isClosed || says(then) === says(was)) return;
    now = then;
    if (!then.on.length) return s.leavePages();
    const own = then.ask?.own;
    // what the player was asked about is no longer so: back to the ways to pay, as they are now
    if (sure && own && own.price === was.ask?.own?.price && !missing(own)) sure.have(own.have);
    else if (sure) s.leavePage();
    for (const r of page.removeChildren()) {
      stopTree(r);
      r.destroy({ children: true });
    }
    s.refitPage(page, lay().h);
  }));
  s.page(page, first.h, tk("sheets.payWith"));
}

/** too few stars: nothing is bought, the row swells for a moment with what it says */
function deny(row: PayRow): void {
  haptic("error");
  sfx("deny");
  const D = C.short.deny;
  gsap.fromTo(row.scale, { x: D.pop, y: D.pop }, { ...K.rest, duration: D.duration, ease: ease.pop, overwrite: true });
}

const stand = new Container({ label: "payStand" });
/** Both pages for each of `asks` (a sheet's packs), drawn once unseen, a step each: they open with nothing left to make (core/ahead.ts). */
export function payAhead(s: Sheet, ways: () => Ways, asks: readonly Ask[]): Step[] {
  const once = (make: () => Container): Step => () => {
    const c = make();
    drawAhead(c, stand);
    c.destroy({ children: true, context: true });
  };
  const rows = (a: Ask, have: number): Step => once(() => {
    const page = new Container(), it = { ...a, own: a.own && { ...a.own, have } };
    layRows(s, page, waysFor(ways(), it), it, () => undefined);
    return page;
  });
  const titles = [tk("sheets.payWith"), tk("sheets.viaAccount")].map((title) => once(() => new Ribbon(title, s.tone)));
  return [...titles, ...asks.flatMap((a) => [rows(a, a.stars), rows(a, 0), ...(a.own ? [once(() => surePage(s, { ...a, off: true }, a.own!, () => undefined).node)] : [])])];
}
