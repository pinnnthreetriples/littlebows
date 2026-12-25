// A countdown «01:23:45» whose characters stand in cells of fixed widths: a second ticking over changes a cell's picture, never
// a width or a position, so the clock neither breathes nor shifts. The display face has no tabular figures (its «1» is half
// as wide as its «0»), so one cell is the mean width of the digits that are wide («1» sits in the middle of it with a little
// air, the wide ones touch by their outlines) and a colon has a narrow cell of its own (its width and the outline's): no gaps «0 1:23:13».
import { Container } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { typeSet, type TextRole } from "../../design/type-set";
import { measure, Sticker } from "./sticker";

/** everything a cell ever shows */
const CELLS = "0123456789:";
/** the digits that set the width of a cell: every one but the narrow «1» */
const WIDE = [..."023456789"];

/** The widths of a digit's cell and a colon's cell for a clock set in a role (at its size or at `size`). */
export function clockCells(role: TextRole, size: number = typeSet[role].size): { digit: number; colon: number } {
  const D = uiLook.sticker.dressed;
  const sw = Math.max(D.minSw, size * D.sw);
  return { digit: WIDE.reduce((a, d) => a + measure(d, role, size), 0) / WIDE.length, colon: measure(":", role, size) + sw };
}

export class DigitClock extends Container {
  private cells: Sticker[] = [];
  private value = "";
  private size: number;
  private widths: { digit: number; colon: number };
  constructor(private role: TextRole, fit = Infinity) {
    super({ label: "clock" });
    this.size = typeSet[role].size;
    this.widths = clockCells(role, this.size);
    // too wide for its plate: smaller by the common rule (sticker.ts), all the cells together
    while (this.size > uiLook.sticker.minSize && this.span > fit) this.widths = clockCells(role, (this.size -= 0.5));
  }
  /** the width of the cells in all (a colon's cell is narrower than a digit's) */
  get span(): number {
    return [...(this.value || "00:00:00")].reduce((w, ch) => w + (ch === ":" ? this.widths.colon : this.widths.digit), 0);
  }
  set text(v: string) {
    if (v === this.value) return;
    const was = [...this.value], now = [...v];
    this.value = v;
    while (this.cells.length < now.length) {
      const c = new Sticker({ text: now[this.cells.length], role: this.role });
      c.shrinkTo(this.size);
      this.cells.push(c);
      this.addChild(c);
    }
    while (this.cells.length > now.length) this.cells.pop()!.destroy({ children: true });
    let x = -this.span / 2;
    now.forEach((ch, i) => {
      const w = ch === ":" ? this.widths.colon : this.widths.digit;
      if (ch !== was[i]) this.cells[i].text = ch;
      this.cells[i].position.set(x + w / 2, ch === ":" ? -this.size * uiLook.sticker.glyph.colonLift : 0);
      x += w;
    });
  }
  get text(): string {
    return this.value;
  }
  /** Every picture its cells ever show, a step each: drawn into the shared pictures' page now, a cell then only swaps to it. Without
   *  this each digit was drawn in the second it first showed, and the whole 1024 px page went to the graphics card again (measured
   *  2026-12-21: one to three pages, 1–3 MP, in the frames a window with a clock opened, then one more for every new digit). */
  warmSteps(): (() => void)[] {
    return [...CELLS].map((ch) => () => {
      const c = new Sticker({ text: ch, role: this.role });
      c.shrinkTo(this.size);
      c.destroy({ children: true });
    });
  }
}
