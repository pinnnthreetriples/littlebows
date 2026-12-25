// A rolling counter «+12,3481»: its whole part in one role, its fraction in a smaller one on the same baseline. Every
// character stands in a cell of a fixed width (a digit's cell is the mean of the wide digits, as the clock's), so a digit
// rolling over never moves the others; a changed digit rolls (the old one up and out, the new one in from below). Each
// cell keeps two stickers and swaps them; a digit's picture is drawn once into the shared atlas and then only reused,
// so the counter ticking every frame costs no drawing.
import gsap from "gsap";
import { Container } from "pixi.js";
import { stopTweens } from "../../core/tweens";
import { stakingLook } from "../../design/parts/staking";
import { uiLook } from "../../design/parts/ui";
import { ease } from "../../design/tokens";
import { typeSet, type TextRole } from "../../design/type-set";
import { clockCells } from "./clock";
import { measure, Sticker } from "./sticker";

const O = stakingLook.layout.odometer, R = stakingLook.motion.roll;
const DIGIT = /\d/;

interface Cell { a: Sticker; b: Sticker; ch: string; w: number; role: TextRole }

export class Odometer extends Container {
  private cells: Cell[] = [];
  private value = "";
  /** the width of all the cells */
  span = 0;
  constructor(private main: TextRole, private frac: TextRole) {
    super({ label: "odometer" });
  }
  private widthOf(ch: string, role: TextRole): number {
    if (DIGIT.test(ch)) return clockCells(role).digit;
    const D = uiLook.sticker.dressed;
    return measure(ch, role) + Math.max(D.minSw, typeSet[role].size * D.sw);
  }
  /** `whole` and `fraction` (with its separator, e.g. ",3481"); `roll`: changed digits roll over */
  show(whole: string, fraction: string, roll = true): void {
    const v = whole + "\u0000" + fraction;
    if (v === this.value) return;
    this.value = v;
    const chars = [...whole].map((ch) => [ch, this.main] as const).concat([...fraction].map((ch) => [ch, this.frac] as const));
    // a different shape (another number of characters, a digit for a sign): the cells are made again, without rolling
    const same = chars.length === this.cells.length && chars.every(([ch, r], i) => this.cells[i].role === r && DIGIT.test(ch) === DIGIT.test(this.cells[i].ch));
    if (!same) {
      for (const c of this.cells) {
        stopTweens(c.a, c.b);
        c.a.destroy();
        c.b.destroy();
      }
      this.removeChildren();
      this.cells = chars.map(([ch, role]) => {
        const a = new Sticker({ text: ch, role }), b = new Sticker({ text: ch, role });
        b.visible = false;
        this.addChild(a, b);
        return { a, b, ch, role, w: this.widthOf(ch, role) };
      });
      this.span = this.cells.reduce((s, c) => s + c.w, 0);
      let x = -this.span / 2;
      for (const c of this.cells) {
        const y = c.role === this.frac ? O.fracDy : 0;
        c.a.position.set(x + c.w / 2, y);
        c.b.position.set(x + c.w / 2, y);
        x += c.w;
      }
      return;
    }
    chars.forEach(([ch], i) => {
      const c = this.cells[i];
      if (ch === c.ch) return;
      c.ch = ch;
      if (!roll) {
        const fresh = new Sticker({ text: ch, role: c.role });
        fresh.position.copyFrom(c.a.position);
        this.addChildAt(fresh, this.getChildIndex(c.a));
        gsap.killTweensOf(c.a);
        c.a.destroy();
        c.a = fresh;
        return;
      }
      // the new digit comes in on a fresh sticker (a fresh one takes its picture from the shared atlas, drawn once per
      // digit; a sticker that changed its text twice would draw every new one on a canvas of its own); the old one
      // leaves and becomes the spare
      const out = c.a, y = c.role === this.frac ? O.fracDy : 0, dy = typeSet[c.role].size * O.roll;
      stopTweens(out, c.b);
      const inn = new Sticker({ text: ch, role: c.role });
      inn.position.set(out.x, y);
      this.addChildAt(inn, this.getChildIndex(c.b));
      c.b.destroy();
      inn.y = y + dy;
      inn.alpha = 0;
      out.y = y;
      out.alpha = 1;
      gsap.to(inn, { y, alpha: 1, duration: R.duration, ease: ease[R.ease] });
      gsap.to(out, { y: y - dy, alpha: 0, duration: R.duration, ease: ease[R.ease], onComplete: () => void (out.visible = false) });
      c.a = inn;
      c.b = out;
    });
  }
  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    for (const c of this.cells) stopTweens(c.a, c.b);
    super.destroy(options);
  }
}
