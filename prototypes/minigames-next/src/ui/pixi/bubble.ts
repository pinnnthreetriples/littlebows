// The hint bubble (the deck's «ПРОДАЙ ВИДЕО — ПОЛУЧИШЬ КЛЮЧ»): the gold-framed violet capsule, an icon on the left, two
// lines (what to do in gold, then what it gives), a gold tail under it pointing at what it speaks of. As wide as its text.
// Origin: the middle of its top edge.
import { Container, Graphics, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { palette } from "../../design/tokens";
import { uiLook } from "../../design/parts/ui";
import { capsule, type Frame } from "./frames";
import { pic } from "./kit";
import { Sticker } from "./sticker";

const B = uiLook.bubble;

/** the tail under a capsule `h` tall, pointing `aim` from its middle (kept `T.margin` inside the capsule `w` wide) */
function drawTail(g: Graphics, w: number, h: number, aim: number): void {
  const T = B.tail, ax = Math.max(-w / 2 + T.margin, Math.min(w / 2 - T.margin, aim));
  g.clear().moveTo(ax - T.w / 2, h - T.up).lineTo(ax + T.w / 2, h - T.up).lineTo(ax, h + T.h).closePath().fill({ color: palette[T.color] });
}

/** The light variant of the bubble: one short line of gold words in the same capsule with the same tail, no icon and no second
 *  line (the chests' «Один сундук — бесплатно»). As wide as its words. Origin: the middle of its top edge. */
export class Tip extends Container {
  private cap: Frame | null = null;
  private tail = new Graphics();
  private line: Sticker;
  /** `maxW`: the widest the capsule may be (a narrow window: its words shrink) */
  constructor(text: string, maxW: number = B.maxW, private aim = 0) {
    super({ label: "tip" });
    this.line = new Sticker({ text, role: "head", fit: maxW - 2 * B.tip.padX });
    this.set(text);
  }
  set(text: string): void {
    this.line.text = text;
    const w = this.line.textWidth + 2 * B.tip.padX;
    this.cap?.destroy({ children: true });
    this.cap = capsule(w, B.tip.h);
    this.cap.position.set(-w / 2, 0);
    this.line.position.set(0, B.tip.h / 2);
    drawTail(this.tail, w, B.tip.h, this.aim);
    this.removeChildren();
    this.addChild(this.cap, this.tail, this.line);
  }
}

export class Bubble extends Container {
  private cap: Frame | null = null;
  private tail = new Graphics();
  private icon: Sprite | null = null;
  private l1: Sticker;
  private l2: Sticker;
  /** where the tail points, from the bubble's middle (CSS px) */
  constructor(icon: ArtName, line1: string, line2: string, private aim = 0) {
    super({ label: "bubble" });
    const fit = B.maxW - B.padL - B.icon - B.gap - B.padR;
    this.l1 = new Sticker({ text: line1, role: "head", fit, anchor: 0 });
    this.l2 = new Sticker({ text: line2, role: "text", fit, anchor: 0 });
    this.set(icon, line1, line2);
  }

  /** new words (and icon): the bubble takes the new width, the tail keeps pointing at the same place */
  set(icon: ArtName, line1: string, line2: string): void {
    this.l1.text = line1;
    this.l2.text = line2;
    this.icon?.destroy();
    this.icon = pic(icon, B.icon);
    this.cap?.destroy({ children: true });
    const tw = Math.max(this.l1.textWidth, this.l2.textWidth), w = B.padL + B.icon + B.gap + tw + B.padR, x0 = -w / 2;
    this.cap = capsule(w, B.h);
    this.cap.position.set(x0, 0);
    this.icon.position.set(x0 + B.padL + B.icon / 2, B.h / 2);
    const tx = x0 + B.padL + B.icon + B.gap;
    this.l1.position.set(tx, B.h / 2 + B.l1.y);
    this.l2.position.set(tx, B.h / 2 + B.l2.y);
    drawTail(this.tail, w, B.h, this.aim);
    this.removeChildren();
    this.addChild(this.cap, this.tail, this.icon, this.l1, this.l2);
  }
}
