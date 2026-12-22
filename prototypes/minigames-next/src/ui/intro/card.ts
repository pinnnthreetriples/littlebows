// The hint card of a tutorial step: the gold-framed panel with the words (some in gold), a lamp button under them (none when the
// step's own action is a tap on the lit object) and a tail pointing at the lit window. It sits in the free room beside the
// window (below it, above it, or at its side) and shrinks to fit when the room is small, never under the card's own minimum
// scale (so its letters stay readable). With no room at all it stands over the screen's dimmed part or the lit window's edge,
// never over the boxes it is told to keep clear (`over`).
import { Container, Graphics } from "pixi.js";
import { introLook } from "../../design/parts/intro";
import { palette } from "../../design/tokens";
import { panel, type Frame } from "../pixi/frames";
import { around, type Spot } from "./lit";
import { LampButton } from "../pixi/lampButton";
import { Words } from "./words";

const C = introLook.card;

const overlap = (a: Rect, b: Rect): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

type Side = "below" | "above" | "right" | "left";
type Rect = { x: number; y: number; w: number; h: number };

export class Card extends Container {
  /** everything of the card (the entrance moves this, while the card itself is placed and scaled) */
  readonly body = new Container({ label: "introCardBody" });
  private words: Words;
  private button: LampButton | null;
  private frame: Frame | null = null;
  private tail = new Graphics();
  private cw = 0;
  /** the card is laid out with its tight paddings (a short window) */
  private tight = false;
  private laid = false;
  /** the card's natural height at its width */
  private ch = 0;

  /** the window's box the card was last placed by */
  private at = { x: NaN, y: NaN, w: NaN, h: NaN };

  /** Whether the window has really moved since the card was placed: its object's own sway does not count, or the card
   *  would jump after it. Remembers the new box when it has. */
  moved(b: Rect): boolean {
    const a = this.at, H = C.hold;
    if (Math.abs(b.x - a.x) <= H && Math.abs(b.y - a.y) <= H && Math.abs(b.x + b.w - a.x - a.w) <= H && Math.abs(b.y + b.h - a.y - a.h) <= H) return false;
    a.x = b.x;
    a.y = b.y;
    a.w = b.w;
    a.h = b.h;
    return true;
  }
  /** the screen's size changed: the next frame places the card anew */
  loose(): void {
    this.at.x = NaN;
  }

  /** `slim`: the small panel at the side of the lit object (it has no button) */
  constructor(text: string, button?: string, onTap?: () => void, private slim = false) {
    super({ label: "introCard" });
    this.words = new Words(text);
    this.button = button ? new LampButton(button, C.button.w, { onTap }) : null;
    this.body.addChild(this.words, ...(this.button ? [this.button] : []), this.tail);
    this.addChild(this.body);
  }

  /** the words and the button laid out for a card `w` wide */
  private build(w: number): void {
    if (w === this.cw && this.tight === this.laid) return;
    this.cw = w;
    this.laid = this.tight;
    if (this.slim) return this.buildSlim(w);
    const P = this.tight ? C.tight : C;
    const text = this.words.layout(w - P.padX * 2);
    const b = this.button;
    this.ch = P.padTop + text.h + (b ? P.gap + b.h : 0) + (b ? P.padBottom : P.padTop);
    this.frame?.destroy({ children: true });
    this.frame = panel(w, this.ch, C.border);
    this.body.addChildAt(this.frame, 0);
    this.words.position.set(w / 2, P.padTop);
    b?.position.set(w / 2, P.padTop + text.h + P.gap + b.h / 2);
  }

  /** the slim panel, no wider than its words */
  private buildSlim(w: number): void {
    const S = C.slim, text = this.words.layout(w - S.padX * 2);
    this.cw = Math.ceil(text.w) + S.padX * 2;
    this.ch = Math.ceil(text.h) + S.padY * 2;
    this.frame?.destroy({ children: true });
    this.frame = panel(this.cw, this.ch, S.border);
    this.body.addChildAt(this.frame, 0);
    this.words.position.set(this.cw / 2, S.padY);
  }

  /** the slim panel stands at the side of the window that has more room, its tail at the window's middle */
  private placeSlim(spot: Rect, W: number, top: number, bottom: number, m: number): void {
    const S = C.slim, left = spot.x - m, right = W - m - spot.x - spot.w, side: Side = left > right ? "left" : "right";
    this.build(Math.min(S.maxW, Math.max(left, right) - S.away));
    const x = side === "left" ? spot.x - S.away - this.cw : spot.x + spot.w + S.away, cy = spot.y + spot.h / 2;
    const y = Math.max(top, Math.min(bottom - this.ch, cy - this.ch / 2));
    this.scale.set(1); // not-look: its own size, never shrunk
    this.position.set(Math.round(x), Math.round(y));
    this.drawTail(side, 0, cy - y);
  }

  /** the panel's box on the screen (without the tail, which points into the window on purpose) */
  panelBox(): Rect | null {
    const b = this.frame?.getBounds();
    return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
  }

  /** Puts the card beside `spot` (the box around the lit `shapes`) on a screen `W` wide between `top` and `bottom`, with `m` of
   *  margin at the sides. With no room beside the spot it goes over the screen where it covers the lit shapes least, and not
   *  at all the boxes among them (the ticket, the night's peek). */
  place(spot: Rect, shapes: Spot, W: number, top: number, bottom: number, m: number): void {
    if (this.slim) return this.placeSlim(spot, W, top, bottom, m);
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
    const roomless = this.tight && s <= C.minScale && !this.fits(spot, W, top, bottom, m);
    if (roomless) return this.placeOver(spot, shapes, W, top, bottom, m);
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

  /** the card at its current layout and the smallest scale has a free side of the spot */
  private fits(spot: Rect, W: number, top: number, bottom: number, m: number): boolean {
    const { cw, ch } = this, w = cw * C.minScale, h = ch * C.minScale;
    return (
      bottom - (spot.y + spot.h) - C.away >= h || spot.y - C.away - top >= h ||
      (bottom - top >= h && (W - m - (spot.x + spot.w) - C.away >= w || spot.x - C.away - m >= w))
    );
  }

  /** no free side: the widest tight card over the screen, at the height where it covers the lit shapes least (top first) */
  private placeOver(spot: Rect, shapes: Spot, W: number, top: number, bottom: number, m: number): void {
    this.tight = true;
    this.build(Math.min(C.maxW, W - m * 2));
    const { cw, ch } = this;
    const s = Math.max(C.minScale, Math.min(1, (W - m * 2) / cw, (bottom - top) / ch));
    const w = cw * s, h = ch * s;
    const x = Math.max(m, Math.min(W - m - w, spot.x + spot.w / 2 - w / 2));
    const cover = (y: number): number => {
      const r = { x, y, w, h };
      let c = 0;
      for (const k of shapes) {
        const b = around([k]), a = overlap(r, b);
        c += k.kind === "box" ? a * C.over.keep : a;
      }
      return c;
    };
    let y = top, best = Infinity;
    for (let v = top; v <= Math.max(top, bottom - h); v += C.over.step) {
      const c = cover(v);
      if (c < best) (best = c), (y = v);
    }
    const cy = spot.y + spot.h / 2;
    this.scale.set(s);
    this.position.set(Math.round(x), Math.round(y));
    this.drawTail(y + h / 2 < cy ? "above" : "below", (spot.x + spot.w / 2 - x) / s, (cy - y) / s);
  }

  /** the tail on the card's edge that faces the window, aimed at the window's middle (card px) */
  private drawTail(side: Side, ax: number, ay: number): void {
    const T = this.slim ? C.slim.tail : C.tail, { cw, ch } = this;
    const g = this.tail.clear();
    const px = Math.max(T.margin, Math.min(cw - T.margin, ax)), py = Math.max(T.margin, Math.min(ch - T.margin, ay));
    if (side === "below") g.moveTo(px - T.w / 2, T.up).lineTo(px + T.w / 2, T.up).lineTo(px, -T.h);
    else if (side === "above") g.moveTo(px - T.w / 2, ch - T.up).lineTo(px + T.w / 2, ch - T.up).lineTo(px, ch + T.h);
    else if (side === "right") g.moveTo(T.up, py - T.w / 2).lineTo(T.up, py + T.w / 2).lineTo(-T.h, py);
    else g.moveTo(cw - T.up, py - T.w / 2).lineTo(cw - T.up, py + T.w / 2).lineTo(cw + T.h, py);
    g.closePath().fill({ color: palette[C.tail.color] });
  }

  update(t: number): void {
    this.button?.update(t);
  }
}
