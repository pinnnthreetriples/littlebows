// The hint bubble (the deck's «ПРОДАЙ ВИДЕО — ПОЛУЧИШЬ КЛЮЧ»): the gold-framed violet capsule, an icon on the left, two
// lines of sticker text (white, then gold), a gold tail under it pointing at what it speaks of. As wide as its text.
// Origin: the middle of its top edge.
import { Container, Graphics, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { palette } from "../../design/tokens";
import { uiLook } from "../../design/parts/ui";
import { capsule, type Frame } from "./frames";
import { pic } from "./kit";
import { Sticker } from "./sticker";

const B = uiLook.bubble;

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
    this.l1 = new Sticker({ text: line1, style: "btnViolet", tone: { size: B.l1.size, sw: B.l1.sw, depth: B.l1.depth, track: B.l1.track }, fit, letters: false, anchor: 0 });
    this.l2 = new Sticker({ text: line2, style: "gold", tone: { size: B.l2.size, sw: B.l2.sw, depth: B.l2.depth, track: B.l2.track }, fit, letters: false, anchor: 0 });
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
    const T = B.tail, ax = Math.max(x0 + T.margin, Math.min(-x0 - T.margin, this.aim));
    this.tail.clear().moveTo(ax - T.w / 2, B.h - T.up).lineTo(ax + T.w / 2, B.h - T.up).lineTo(ax, B.h + T.h).closePath().fill({ color: palette[T.color] });
    this.removeChildren();
    this.addChild(this.cap, this.tail, this.icon, this.l1, this.l2);
  }
}
