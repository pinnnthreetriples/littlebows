// Words with the star «★» among them, or a number with a star after it: the star is the drawn one everywhere, never the
// font's, and it stands at the same distance from the letters on every screen (design/parts/ui.ts starLine).
import { Container, Rectangle, type Sprite } from "pixi.js";
import { lineOf, type PlainRole } from "../../design/type-set";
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
    /** a full stop (a comma) stands closer to the star than a word does */
    const near = (i: number): number => (/^[.,;:!?]/.test(parts[i + 1] ?? "") ? size * L.dot : gap);
    /** each piece, its width with the gap after it and where its origin is in it */
    const row: [Container, number, number, number][] = [];
    this.words.forEach((w, i) => {
      w.text = parts[i]?.trim() ?? "";
      w.visible = !!w.text;
      if (w.text) row.push([w, w.textWidth, 0, gap]);
      if (i >= this.stars.length) return;
      this.stars[i].visible = i < parts.length - 1;
      if (this.stars[i].visible) row.push([this.stars[i], size, 0.5, near(i)]);
    });
    /** the gap after each piece as they stand, none after the last */
    const gaps = row.slice(0, -1).map(([, , , g]) => g);
    if (isRtlText(v)) [row, gaps].forEach((a) => a.reverse());
    this.textWidth = [...row.map(([, w]) => w), ...gaps].reduce((s, w) => s + w, 0);
    let x = -this.textWidth * (this.o.align ?? 0);
    row.forEach(([c, w, anchor], i) => {
      c.x = x + w * anchor;
      x += w + (gaps[i] ?? 0);
    });
  }
}

/** Words with drawn stars on one line, or two of about one length when they are wider than `w`, or as many as they take; null: a word is
 *  wider than `w`. Origin: the top, at the lines' start (`align` 0), middle (0.5) or end (1). */
export function starLines(text: string, role: PlainRole, w: number, align = 0.5): Container | null {
  const probe = new StarLine(text, role), wide = (s: string): number => ((probe.text = s), probe.textWidth);
  let lines = [text];
  if (wide(text) > w) {
    const words = text.split(" "); // a no-break space keeps its words together
    let best = Infinity;
    for (let i = 1; i < words.length; i++) {
      const two = [words.slice(0, i).join(" "), words.slice(i).join(" ")], m = Math.max(...two.map(wide));
      if (m < best) [best, lines] = [m, two];
    }
    if (best > w) {
      lines = [words[0]];
      for (const word of words.slice(1)) {
        const longer = `${lines.at(-1)} ${word}`;
        if (wide(longer) <= w) lines[lines.length - 1] = longer;
        else lines.push(word);
      }
      if (lines.some((s) => wide(s) > w)) lines = [];
    }
  }
  probe.destroy({ children: true });
  if (!lines.length) return null;
  const box = new Container({ label: "starLines" }), h = lineOf(letterSize(role));
  lines.forEach((s, i) => {
    const line = box.addChild(new StarLine(s, role, { align }));
    line.y = h * (i + 0.5);
  });
  box.boundsArea = new Rectangle(-w * align, 0, w, h * lines.length);
  return box;
}

/** A price: the number in gold and after it the star, or the ticket of a price in tries (`tries`). Origin: its middle. `live`: its letters
 *  move (stamped, shining). */
export class Price extends Container {
  readonly num: Sticker;
  /** the star, or the ticket */
  readonly star: Sprite;
  private size: number;
  constructor(value: string, role: "big" | "num" | "numS" = "numS", o: { shown?: number; live?: boolean; tries?: boolean } = {}) {
    super({ label: "price" });
    this.num = new Sticker({ text: value, role, shown: o.shown, letters: o.live, hot: o.live });
    this.size = letterSize(role, o.shown) * (o.tries ? L.ticket : L.star);
    // drawn once at its size (kit.ts sharpPic): the big picture shrunk by the GPU came out grainy (owner 2026-12-17)
    this.star = sharpPic(o.tries ? "ic_ticket" : "rb_star", this.size);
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
