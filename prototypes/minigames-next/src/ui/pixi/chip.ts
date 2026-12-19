// A wallet chip: the gold capsule with an icon and a number that grows with the number (999 999 stars fit, owner
// 2026-12-14), up to its widest; past that the number gets smaller. Used by the home's top bar, the game's wallet and
// the secret room's. A row of chips keeps its right end where it is (they sit in the top right corner).
import { Container } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { capsule, type Frame } from "./frames";
import { Sticker } from "./sticker";

const C = uiLook.chip;

/** One chip for every wallet: an icon at the left end (`lead`, `leadW` wide), the number, and maybe a button at the right
 *  end (`trail`, `trailW` wide). The chip places them itself, by one rule (owner 2026-12-18: «одинаковыми по правилам
 *  дизайн системы, по отступам»): the icons the chip's inset from its ends (inside the glass), the number `gap` from each
 *  icon, or `gap` from the inset at a bare right end. `minW`: the chip's width for a short number; `role`: its number,
 *  `num` on the home's tall chips, `numS` on the low ones; `maxW`: its widest (the common one unless given). */
export interface ChipOpts { h: number; minW: number; role: "num" | "numS"; lead: Container; leadW: number; trail?: Container; trailW?: number; maxW?: number }

export class ValueChip extends Container {
  readonly cap: Frame;
  readonly num: Sticker;
  /** the chip's width now */
  w: number;
  /** called when the width changes (the row places its chips again) */
  onResize: (() => void) | null = null;
  private inset: number;
  constructor(private o: ChipOpts) {
    super({ label: "chip" });
    this.w = o.minW;
    this.inset = chipInset(o.h);
    this.cap = capsule(o.minW, o.h);
    this.num = new Sticker({ text: "0", role: o.role });
    this.num.y = o.h / 2;
    o.lead.position.set(this.inset + o.leadW / 2, o.h / 2);
    this.addChild(this.cap, this.num, o.lead);
    if (o.trail) this.addChild(o.trail);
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
  private fit(): void {
    const o = this.o, tw = o.trail ? (o.trailW ?? 0) : 0;
    const numL = this.inset + o.leadW + C.gap, numR = this.inset + tw + C.gap;
    // the number's own width: measured unsqueezed (a fit from before would hide how much room it wants)
    const maxW = o.maxW ?? C.maxW;
    this.num.setFit(maxW);
    const w = Math.max(o.minW, Math.min(maxW, Math.ceil(numL + this.num.textWidth + numR)));
    this.num.setFit(w - numL - numR);
    this.num.x = numL + (w - numL - numR) / 2;
    o.trail?.position.set(w - this.inset - tw / 2, o.h / 2);
    if (w === this.w && this.cap.width) return;
    this.w = w;
    this.cap.resize(w, o.h);
    this.onResize?.();
  }
}

/** How far a chip's icons stand from its ends: past the gold rim, `iconPad` into the glass. */
const chipInset = (h: number): number => h * C.rim + C.iconPad;

/** A round icon's size that fits in the glass of a chip `h` high at its largest `grow` (a breathing icon): with the chip's
 *  inset its centre comes to h / 2 from the capsule's end. */
export const chipIcon = (h: number, grow = 1): number => (h - 2 * chipInset(h)) / grow;

/** Places chips (and gaps between them) so the last one ends at `right`: they grow to the left. */
export function rowRight(chips: { w: number; x: number }[], gap: number, right: number): void {
  let x = right;
  for (let i = chips.length - 1; i >= 0; i--) {
    x -= chips[i].w;
    chips[i].x = x;
    x -= gap;
  }
}
