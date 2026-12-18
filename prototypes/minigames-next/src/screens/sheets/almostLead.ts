// The top of the «не хватает звёзд» sheet (screens/sheets/almost.ts), two layouts to choose from (`?almostLay=1|2` in the demo):
//   1: the one main line, the caption «Бесплатная попытка через» and under it the timer in its own capsule, all in the middle;
//   2: two chips side by side (what the player has, what a try costs), the timer as a capsule across the sheet (its caption left, the clock right).
// The timer is live: the clock follows `freeLeft()` every frame (it changes its picture once a second).
import { Container } from "pixi.js";
import { sheetsLook } from "../../design/parts/sheets";
import { freeLeft } from "../../services/game";
import { num, time as hms } from "../../services/i18n";
import { DigitClock } from "../../ui/pixi/clock";
import { capsule } from "../../ui/pixi/frames";
import { label } from "../../ui/pixi/kit";
import { Price, StarLine } from "../../ui/pixi/starLine";
import { Stopwatch } from "../../ui/pixi/stopwatch";
import type { Sheet } from "./base";
import { tk } from "./flows";
import { note } from "./parts";

const K = sheetsLook, A = K.almost, Z = A.lay, C = K.offer.cap, W = C.watch, B = K.layout.border;

/** what the lead needs to know: the stars in the wallet, what the cheapest offer costs, how far the player is from it */
export interface Standing { have: number; cheapest: number; short: boolean; near: boolean }

/** the main line: how much is needed and how much there is */
export const lineOf = (p: Standing): string =>
  !p.short ? tk("almost.lineEnough", { have: num(p.have) }) : p.near ? tk("almost.lineNear", { have: num(p.have), need: num(p.cheapest) }) : tk("almost.line", { need: num(p.cheapest), have: num(p.have) });

/** the clock of the free try: the digits stand in cells, a second changes a digit and moves nothing */
function clockOf(): { clock: DigitClock; tick: () => void } {
  const clock = new DigitClock("num");
  const tick = (): void => {
    const left = freeLeft();
    if (left !== null) clock.text = hms(left);
  };
  tick();
  return { clock, tick };
}

/** Lays the lead out from `y`; the lines that rise in are added to `rows`, what moves to `ticks`. Returns where the next line starts. */
export function lead(s: Sheet, p: Standing, lay: number, y: number, rows: Container[], ticks: ((t: number) => void)[]): number {
  const cw = s.inner, mid = s.bw / 2;
  if (lay === 2) {
    // two chips: the number in gold under its caption
    const C2 = Z.chip, w = (cw - C2.gap) / 2;
    [[tk("almost.chipHave"), p.have], [tk("almost.chipNeed"), p.cheapest]].forEach(([cap, v], i) => {
      const chip = new Container({ label: "chip" }), l = label(String(cap), "cap", { align: "center" }), price = new Price(num(Number(v)));
      l.position.set(w / 2, C2.capY);
      price.position.set(w / 2, C2.priceY);
      chip.addChild(capsule(w, C2.h), l, price);
      chip.position.set(B + i * (w + C2.gap), y);
      s.content.addChild(chip);
      rows.push(chip);
    });
    y += C2.h + s.gap;
  } else {
    const main = new StarLine(lineOf(p), "row", { align: 0.5 });
    if (main.textWidth > cw) main.scale.set(cw / main.textWidth);
    main.position.set(mid, y + A.have.h / 2);
    s.content.addChild(main);
    rows.push(main);
    y += A.have.h + s.gap;
  }
  // far from enough: when the free try comes (its time when the server said it)
  if (p.near || !p.short) return y;
  const left = freeLeft();
  if (left === null) {
    const free = note(tk("almost.freeTomorrow"), cw);
    free.position.set(mid, y + free.height / 2);
    s.content.addChild(free);
    rows.push(free);
    return y + free.height + s.gap;
  }
  const { clock, tick } = clockOf(), watch = new Stopwatch(W), box = new Container({ label: "timer" });
  ticks.push((t) => {
    tick();
    watch.tick(t);
  });
  if (lay === 2) {
    // across the sheet: the watch and its caption on the left, the clock on the right
    box.addChild(capsule(cw, C.h));
    watch.position.set(C.h / 2, C.h / 2);
    const cap = label(tk("almost.freeShort"), "cap");
    cap.position.set(C.h / 2 + W.size / 2 + C.gap, C.h / 2);
    clock.position.set(cw - C.h / 2 - C.time.minW / 2 + Z.row.clockIn, C.h / 2);
    box.addChild(watch, cap, clock);
    box.position.set(B, y);
    y += C.h + s.gap;
  } else {
    // in the middle: the caption, and the capsule with the watch and the clock under it
    const cap = label(tk("almost.freeIn"), "cap", { align: "center" });
    cap.position.set(mid, y + Z.caption.h / 2);
    s.content.addChild(cap);
    rows.push(cap);
    y += Z.caption.h + Z.caption.gap;
    const content = W.size + C.gap + C.time.minW, capW = content + C.h - C.pad * 2, x0 = (capW - content) / 2;
    box.addChild(capsule(capW, C.h));
    watch.position.set(x0 + W.size / 2, C.h / 2);
    clock.position.set(x0 + W.size + C.gap + C.time.minW / 2, C.h / 2);
    box.addChild(watch, clock);
    box.position.set(mid - capW / 2, y);
    y += C.h + s.gap;
  }
  s.content.addChild(box);
  rows.push(box);
  return y;
}
