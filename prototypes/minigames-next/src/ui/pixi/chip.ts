// A wallet chip: the gold capsule with an icon and a number that grows with the number (999 999 stars fit, owner
// 2026-12-14), up to its widest; past that the number gets smaller. Used by the home's top bar, the game's wallet and
// the secret room's. A row of chips keeps its right end where it is (they sit in the top right corner).
import { Container } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { capsule, type Frame } from "./frames";
import { Sticker } from "./sticker";

const C = uiLook.chip;

/** `numL`: where the number's place starts (after the icon); `trail`: room kept at the right end for a button there;
 *  `minW`: the chip's width for a short number (its design width); `role`: its number, `num` on the home's tall chips, `numS`
 *  on the low ones */
export interface ChipOpts { h: number; minW: number; numL: number; trail?: number; role: "num" | "numS" }

export class ValueChip extends Container {
  readonly cap: Frame;
  readonly num: Sticker;
  /** the chip's width now */
  w: number;
  /** called when the width changes (the row places its chips again) */
  onResize: (() => void) | null = null;
  constructor(private o: ChipOpts) {
    super({ label: "chip" });
    this.w = o.minW;
    this.cap = capsule(o.minW, o.h);
    this.num = new Sticker({ text: "0", role: o.role });
    this.num.y = o.h / 2;
    this.addChild(this.cap, this.num);
    this.fit();
  }
  get text(): string {
    return this.num.text;
  }
  set text(v: string) {
    if (v === this.num.text) return;
    this.num.text = v;
    this.fit();
  }
  /** the right end's room for a button (its left edge from the chip's right end) */
  get trailX(): number {
    return this.w - (this.o.trail ?? 0);
  }
  private fit(): void {
    const o = this.o, trail = o.trail ?? 0;
    // the number's own width: measured unsqueezed (a fit from before would hide how much room it wants)
    this.num.setFit(C.maxW);
    const want = o.numL + this.num.textWidth + C.padR + trail;
    const w = Math.max(o.minW, Math.min(C.maxW, Math.ceil(want)));
    this.num.setFit(w - o.numL - C.padR - trail);
    this.num.x = o.numL + (w - o.numL - C.padR - trail) / 2;
    if (w === this.w && this.cap.width) return;
    this.w = w;
    this.cap.resize(w, o.h);
    this.onResize?.();
  }
}

/** Places chips (and gaps between them) so the last one ends at `right`: they grow to the left. */
export function rowRight(chips: { w: number; x: number }[], gap: number, right: number): void {
  let x = right;
  for (let i = chips.length - 1; i >= 0; i--) {
    x -= chips[i].w;
    chips[i].x = x;
    x -= gap;
  }
}
