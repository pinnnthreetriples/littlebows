// The hint card of a tutorial step: the gold-framed panel with the words (some in gold), a lamp button under them and a tail
// pointing at the lit window. It sits in the free room beside the window (below it, above it, or at its side) and shrinks to
// fit when the room is small, never under the card's own minimum scale (so its letters stay readable).
import { Container, Graphics } from "pixi.js";
import { introLook } from "../../design/parts/intro";
import { palette } from "../../design/tokens";
import { panel, type Frame } from "../pixi/frames";
import { LampButton } from "../pixi/lampButton";
import { Words } from "./words";

const C = introLook.card;

type Side = "below" | "above" | "right" | "left";
type Rect = { x: number; y: number; w: number; h: number };

export class Card extends Container {
  /** everything of the card (the entrance moves this, while the card itself is placed and scaled) */
  readonly body = new Container({ label: "introCardBody" });
  private words: Words;
  private button: LampButton;
  private frame: Frame | null = null;
  private tail = new Graphics();
  private cw = 0;
  /** the card is laid out with its tight paddings (a short window) */
  private tight = false;
  private laid = false;
  /** the card's natural height at its width */
  private ch = 0;

  constructor(text: string, button: string, onTap: () => void) {
    super({ label: "introCard" });
    this.words = new Words(text);
    this.button = new LampButton(button, C.button.w, { onTap });
    this.body.addChild(this.words, this.button, this.tail);
    this.addChild(this.body);
  }

  /** the words and the button laid out for a card `w` wide */
  private build(w: number): void {
    if (w === this.cw && this.tight === this.laid) return;
    this.cw = w;
    this.laid = this.tight;
    const P = this.tight ? C.tight : C;
    const text = this.words.layout(w - P.padX * 2);
    this.ch = P.padTop + text.h + P.gap + this.button.h + P.padBottom;
    this.frame?.destroy({ children: true });
    this.frame = panel(w, this.ch, C.border);
    this.body.addChildAt(this.frame, 0);
    this.words.position.set(w / 2, P.padTop);
    this.button.position.set(w / 2, P.padTop + text.h + P.gap + this.button.h / 2);
  }

  /** the panel's box on the screen (without the tail, which points into the window on purpose) */
  panelBox(): Rect | null {
    const b = this.frame?.getBounds();
    return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
  }

  /** Puts the card beside `spot` on a `W` × `H` screen between `top` and `bottom`, with `m` of margin at the sides. */
  place(spot: Rect, W: number, top: number, bottom: number, m: number): void {
    // a card shrunk under its size above or below the window grows as wide as the screen lets it, so its words take fewer lines
    let side: Side = "below", s = 1;
    for (const tight of [false, true]) {
      this.tight = tight;
      let fits = 0;
      for (let bw = Math.min(C.maxW, W - m * 2), pass = 0; pass < 2; pass++) {
        this.build(bw);
        const { cw, ch } = this;
        const room: Record<Side, number> = {
          below: (bottom - (spot.y + spot.h) - C.away) / ch,
          above: (spot.y - C.away - top) / ch,
          right: Math.min((W - m - (spot.x + spot.w) - C.away) / cw, (bottom - top) / ch),
          left: Math.min((spot.x - C.away - m) / cw, (bottom - top) / ch),
        };
        side = "below";
        for (const k of ["above", "right", "left"] as const) if (room[k] > room[side]) side = k;
        fits = room[side];
        s = Math.max(C.minScale, Math.min(1, room[side], (W - m * 2) / cw));
        if (s >= 1 || side === "left" || side === "right") break;
        bw = Math.max(bw, (W - m * 2) / s);
      }
      if (fits >= C.minScale) break;
    }
    const { cw, ch } = this;
    const w = cw * s, h = ch * s;
    const cx = spot.x + spot.w / 2, cy = spot.y + spot.h / 2;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));
    const x = side === "right" ? spot.x + spot.w + C.away : side === "left" ? spot.x - C.away - w : clamp(cx - w / 2, m, W - m - w);
    const y = side === "below" ? spot.y + spot.h + C.away : side === "above" ? spot.y - C.away - h : clamp(cy - h / 2, top, bottom - h);
    this.scale.set(s);
    this.position.set(Math.round(x), Math.round(y));
    this.drawTail(side, (cx - x) / s, (cy - y) / s);
  }

  /** the tail on the card's edge that faces the window, aimed at the window's middle (card px) */
  private drawTail(side: Side, ax: number, ay: number): void {
    const T = C.tail, { cw, ch } = this;
    const g = this.tail.clear();
    const px = Math.max(T.margin, Math.min(cw - T.margin, ax)), py = Math.max(T.margin, Math.min(ch - T.margin, ay));
    if (side === "below") g.moveTo(px - T.w / 2, T.up).lineTo(px + T.w / 2, T.up).lineTo(px, -T.h);
    else if (side === "above") g.moveTo(px - T.w / 2, ch - T.up).lineTo(px + T.w / 2, ch - T.up).lineTo(px, ch + T.h);
    else if (side === "right") g.moveTo(T.up, py - T.w / 2).lineTo(T.up, py + T.w / 2).lineTo(-T.h, py);
    else g.moveTo(cw - T.up, py - T.w / 2).lineTo(cw - T.up, py + T.w / 2).lineTo(cw + T.h, py);
    g.closePath().fill({ color: palette[T.color] });
  }

  update(t: number): void {
    this.button.update(t);
  }
}
