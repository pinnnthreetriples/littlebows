// Words with the star «★» among them, or a number with a star after it: the star is the drawn one everywhere, never the
// font's, and it stands at the same distance from the letters on every screen (design/parts/ui.ts starLine).
import { Container, type Sprite } from "pixi.js";
import type { PlainRole } from "../../design/type-set";
import { uiLook } from "../../design/parts/ui";
import { label, pic, sharpPic, type Label } from "./kit";
import { isRtlText, letterSize, Sticker } from "./sticker";

const L = uiLook.starLine;

/** A line of plain words; every «★» in it is the picture. Origin: its start (`align` 0), its middle (0.5) or its end (1). */
export class StarLine extends Container {
  private words: Label[] = [];
  private stars: Sprite[] = [];
  private v = "";
  textWidth = 0;
  constructor(text: string, private role: PlainRole, private o: { align?: number; shown?: number } = {}) {
    super({ label: "starLine" });
    this.text = text;
  }
  get text(): string {
    return this.v;
  }
  /** the line as it is drawn (capitals as drawn, a «★» where a star is) and its letters' size, for the checks (core/probe.ts) */
  get drawn(): string {
    return this.v.split("★").map((_, i) => (this.words[i].visible ? this.words[i].text : "")).join(" ★ ").trim();
  }
  get fontPx(): number {
    return this.words[0].fontPx;
  }
  set text(v: string) {
    this.v = v;
    const parts = v.split("★"), size = letterSize(this.role, this.o.shown) * L.star, gap = size * L.gap;
    while (this.words.length < parts.length) this.words.push(this.addChild(label("", this.role, { shown: this.o.shown })));
    while (this.stars.length < parts.length - 1) {
      const s = pic("fx_star", size);
      s.y = L.dy;
      this.stars.push(this.addChild(s));
    }
    /** each piece, its width and where its origin is in it */
    const row: [Container, number, number][] = [];
    this.words.forEach((w, i) => {
      w.text = parts[i]?.trim() ?? "";
      w.visible = !!w.text;
      if (w.text) row.push([w, w.textWidth, 0]);
      if (i >= this.stars.length) return;
      this.stars[i].visible = i < parts.length - 1;
      if (this.stars[i].visible) row.push([this.stars[i], size, 0.5]);
    });
    if (isRtlText(v)) row.reverse();
    this.textWidth = row.reduce((s, [, w]) => s + w, 0) + gap * Math.max(0, row.length - 1);
    let x = -this.textWidth * (this.o.align ?? 0);
    for (const [c, w, anchor] of row) {
      c.x = x + w * anchor;
      x += w + gap;
    }
  }
}

/** A price: the number in gold and the star after it. Origin: its middle. `live`: its letters move (stamped, shining). */
export class Price extends Container {
  readonly num: Sticker;
  readonly star: Sprite;
  private size: number;
  constructor(value: string, role: "big" | "num" | "numS" = "numS", o: { shown?: number; live?: boolean } = {}) {
    super({ label: "price" });
    this.num = new Sticker({ text: value, role, shown: o.shown, letters: o.live, hot: o.live });
    this.size = letterSize(role, o.shown) * L.star;
    // drawn once at its size (kit.ts sharpPic): the big picture shrunk by the GPU came out grainy (owner 2026-12-17)
    this.star = sharpPic("rb_star", this.size);
    this.addChild(this.num, this.star);
    this.text = value;
  }
  get textWidth(): number {
    return this.num.textWidth + this.size * (L.numGap + 1);
  }
  set text(v: string) {
    this.num.text = v;
    const w = this.textWidth;
    this.num.x = (this.num.textWidth - w) / 2;
    this.star.x = (w - this.size) / 2;
  }
}
