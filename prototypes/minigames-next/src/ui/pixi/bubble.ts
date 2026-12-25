// The tip: one calm line of ordinary letters in the gold-framed violet capsule (the chests' «Один сундук — бесплатно»).
// As wide as its words. Origin: the middle of its top edge.
import { Container } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { capsule, type Frame } from "./frames";
import { label, type Label } from "./kit";

const B = uiLook.bubble;

export class Tip extends Container {
  private cap: Frame | null = null;
  private line: Label;
  /** `maxW`: the widest the capsule may be (a narrow window: its words shrink) */
  constructor(text: string, maxW: number = B.maxW) {
    super({ label: "tip" });
    this.line = label(text, "text", { align: "center", fit: maxW - 2 * B.tip.padX });
    this.set(text);
  }
  set(text: string): void {
    this.line.text = text;
    const w = this.line.textWidth + 2 * B.tip.padX;
    this.cap?.destroy({ children: true });
    this.cap = capsule(w, B.tip.h);
    this.cap.position.set(-w / 2, 0);
    this.line.position.set(0, B.tip.h / 2 - this.line.drop);
    this.removeChildren();
    this.addChild(this.cap, this.line);
  }
}
