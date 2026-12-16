// «ОПЛАТИТЬ» of the tries' shop and of the top-up (one code for both): with one way to pay on, the button goes straight
// to it; with two, the panel turns to a second page «ОПЛАТА» with two equal rows, «ЗВЁЗДАМИ» and «КРИПТОВАЛЮТОЙ». The page
// keeps the sheet and its chosen pack (it is the same sheet): «НАЗАД», the cross, Telegram's Back bring the first page back as it was.
import gsap from "gsap";
import { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { ease } from "../../design/tokens";
import type { ArtName } from "../../design/art";
import type { Sheet } from "./base";
import { tk } from "./flows";
import { payRow, smallButton } from "./parts";
import { pressable } from "../../ui/pixi/kit";

const K = sheetsLook, C = K.payChoice;
export type PayMethod = "stars" | "cryptobot";

/** What a tap on the sheet's «ОПЛАТИТЬ» does: `run(method)` at once when only one way is on, else the pay window opens first. */
export function payTap(s: Sheet, ways: { stars: boolean; crypto: boolean }, run: (method: PayMethod) => void): () => void {
  if (ways.stars && ways.crypto) return () => openChoice(s, run);
  return () => run(ways.crypto ? "cryptobot" : "stars");
}

function openChoice(s: Sheet, run: (method: PayMethod) => void): void {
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
  const ways: [ArtName, string, PayMethod][] = [["rb_star", tk("sheets.viaStars"), "stars"], ["ic_crypto", tk("sheets.viaCrypto"), "cryptobot"]];
  let rows = ways.map(([art, word, m]) => payRow(art, word, w, () => take(m)));
  // a narrow window shrinks the longer word: the other one comes down to the same size, the rows stay equal
  const size = Math.min(...rows.map((r) => r.word.style.size));
  rows = rows.map((r, i) => {
    if (r.word.style.size <= size) return r;
    r.destroy({ children: true });
    return payRow(ways[i][0], ways[i][1], w, () => take(ways[i][2]), size);
  });
  let y = s.top;
  rows.forEach((r, i) => {
    r.position.set(K.layout.border + w / 2, y + R.h / 2);
    page.addChild(r);
    y += R.h + R.gap;
    gsap.from(r, { y: r.y + C.in.rise, alpha: 0, duration: C.in.duration, delay: i * C.in.step, ease: ease.out });
  });
  const B = C.back, back = smallButton(tk("sheets.back"), { kind: "cap", role: "btnS", w: B.w, h: B.h, sheen: false });
  back.position.set(K.layout.border + (w - B.w) / 2, y - R.gap + B.gap);
  pressable(back, () => s.leavePage(), { hit: { x: 0, y: 0, w: B.w, h: B.h } });
  page.addChild(back);
  s.page(page, back.y + B.h + B.bottom + K.layout.border, tk("sheets.payWith"));
}
