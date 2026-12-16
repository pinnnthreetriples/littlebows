// A countdown «01:23:45» whose characters stand in cells of fixed widths: a second ticking over changes a cell's picture, never
// a width or a position, so the clock neither breathes nor shifts. The display face has no tabular figures (its «1» is half
// as wide as its «0»), so one cell is the mean width of the digits that are wide («1» sits in the middle of it with a little
// air, the wide ones touch by their outlines) and a colon has a narrow cell of its own (its width and the outline's): no gaps «0 1:23:13».
import { Container } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { typeSet, type TextRole } from "../../design/type-set";
import { measure, Sticker } from "./sticker";

/** the digits that set the width of a cell: every one but the narrow «1» */
const WIDE = [..."023456789"];

/** The widths of a digit's cell and a colon's cell for a clock set in a role. */
export function clockCells(role: TextRole): { digit: number; colon: number } {
  return { digit: WIDE.reduce((a, d) => a + measure(d, role), 0) / WIDE.length, colon: measure(":", role) + typeSet[role].size * uiLook.sticker.dressed.sw };
}

export class DigitClock extends Container {
  private cells: Sticker[] = [];
  private value = "";
  private widths: { digit: number; colon: number };
  constructor(private role: TextRole) {
    super({ label: "clock" });
    this.widths = clockCells(role);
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
      this.cells.push(c);
      this.addChild(c);
    }
    while (this.cells.length > now.length) this.cells.pop()!.destroy({ children: true });
    let x = -this.span / 2;
    now.forEach((ch, i) => {
      const w = ch === ":" ? this.widths.colon : this.widths.digit;
      if (ch !== was[i]) this.cells[i].text = ch;
      this.cells[i].position.set(x + w / 2, 0);
      x += w;
    });
  }
  get text(): string {
    return this.value;
  }
}
