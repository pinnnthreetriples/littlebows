// The last step of a purchase from the player's account, over the pay window (payChoice.ts): what he buys, how many of his stars it takes and
// how many stay, one button. Stars of Telegram ask once more in Telegram's own window; these go with the tap, and they could be taken out,
// so a tap by chance must not spend them. The button takes no tap in the first moment: the second one of a double tap on the row under it.
import { Container } from "pixi.js";
import { layout } from "../../core/viewport";
import { sheetsLook } from "../../design/parts/sheets";
import { withdrawLook } from "../../design/parts/withdraw";
import { num } from "../../services/i18n";
import { plate } from "../../ui/pixi/frames";
import type { Live } from "../../ui/pixi/glint";
import { label } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { Price, StarLine } from "../../ui/pixi/starLine";
import type { Sheet } from "./base";
import { tk } from "./flows";
import { note } from "./parts";

const K = sheetsLook, U = K.paySure, B = K.layout.border;
/** What the player's account is asked for the thing: its price there, and the stars he has. */
export interface Own { price: number; have: number }
/** What is bought: how many tries, their picture inside `w` × `h`; `off`: a discount of his is left out of the account's price. */
export interface Thing { count: number; art: (w: number, h: number) => Live; off: boolean }

export interface SurePage { node: Container; h: number; tick: (t: number) => void; /** the stars on the account are others now */ have: (n: number) => void }

/** The two sums on a plate as the terms of the withdrawal have: the words on the reading side, the stars at the other. */
function sums(w: number, own: Own): { node: Container; h: number; left: StarLine } {
  const L = U.line, h = 2 * (L.h + L.padY), node = new Container({ label: "sums" }), rtl = layout().rtl;
  node.addChild(plate(w, h, withdrawLook.sheet.terms.plate));
  const line = (i: number, word: string, n: number): StarLine => {
    const y = L.padY + L.h * (i + 0.5), a = label(word, "row", { align: rtl ? "right" : "left" }), v = new StarLine(starsOf(n), "name", { align: rtl ? 0 : 1 });
    a.scale.set(Math.min(1, (w - 2 * L.pad - L.gap - v.textWidth) / a.width)); // a long word on a narrow phone
    a.position.set(rtl ? w - L.pad : L.pad, y);
    v.position.set(rtl ? L.pad : w - L.pad, y);
    node.addChild(a, v);
    return v;
  };
  line(0, tk("pay.take"), own.price);
  return { node, h, left: line(1, tk("pay.left"), own.have - own.price) };
}
const starsOf = (n: number): string => `${num(n)} ★`;

/** The page's lines for the sheet `s`. On a low screen the picture goes, then the button is a lower one, then the count stands beside the sums. */
export function surePage(s: Sheet, it: Thing, own: Own, buy: () => void): SurePage {
  const cw = s.inner, cx = s.bw / 2, node = new Container({ label: "paySure" }), since = performance.now();
  const nt = it.off ? note(tk("pay.noCode"), cw) : null;
  const button = (h?: number): LampButton => new LampButton(tk("pay.buy"), s.ctaW(U.cta.w), { h, onTap: () => performance.now() - since > U.lock * 1000 && buy() });
  let art: Live | null = it.art(U.art.w, U.art.h), b = button(), table = sums(cw, own), beside = false;
  const tall = (): number => B + K.payChoice.top + (art ? U.art.h + U.art.gap : 0) + (beside ? 0 : U.count.h + U.count.gap) + table.h + (nt ? U.note.gap + nt.height : 0) + U.cta.top + b.h + U.cta.bottom + B;
  if (tall() > s.maxH) {
    art.destroy({ children: true });
    art = null;
  }
  if (tall() > s.maxH) {
    b.destroy({ children: true });
    b = button(withdrawLook.sheet.fold.btnH);
  }
  if (tall() > s.maxH) {
    beside = true;
    table.node.destroy({ children: true });
    table = sums(cw * U.beside, own);
  }
  let y = B + K.payChoice.top;
  if (art) {
    art.position.set(cx, y + U.art.h / 2);
    node.addChild(art);
    y += U.art.h + U.art.gap;
  }
  const count = new Price(num(it.count), "big", { tries: true });
  if (beside) {
    const rtl = layout().rtl, off = (cw * U.beside) / 2;
    count.position.set(rtl ? cx + off : cx - off, y + table.h / 2);
    table.node.position.set(rtl ? B : B + cw * (1 - U.beside), y);
  } else {
    count.position.set(cx, y + U.count.h / 2);
    y += U.count.h + U.count.gap;
    table.node.position.set(B, y);
  }
  y += table.h;
  node.addChild(count, table.node);
  if (nt) {
    nt.position.set(cx, y + U.note.gap + nt.height / 2);
    node.addChild(nt);
  }
  const h = tall();
  b.position.set(cx, h - B - U.cta.bottom - b.h / 2);
  node.addChild(b);
  return {
    node, h,
    tick: (t) => {
      art?.tick(t);
      b.update(t);
    },
    have: (n) => void (table.left.text = starsOf(n - own.price)),
  };
}
