// A layer that is off the tree while it is hidden. Pixi walks all that is under a container that has moved, the hidden ones too: a field that shook took 650 hidden objects of the
// winners with it (25 Dec 2026). Pixi's own hidden container is as good for what stands on something that rests. What is put into it comes before it is first hidden.
import { Container } from "pixi.js";

const NONE: readonly Container[] = [];

export class Fold extends Container {
  /** what is in it, while it is hidden */
  private kept: readonly Container[] | null = null;
  /** its children, also while it is hidden: for who must know of all there is (`park`) */
  get all(): readonly Container[] {
    return this.kept ?? this.children;
  }
  override get visible(): boolean {
    return super.visible;
  }
  override set visible(on: boolean) {
    if (on === super.visible) return;
    super.visible = on;
    // (Pixi hands them over last first)
    if (!on) this.kept = this.children.length ? this.removeChildren().reverse() : NONE;
    else this.unfold();
  }
  private unfold(): void {
    const kids = this.kept!;
    this.kept = null;
    for (let i = 0; i < kids.length; i++) this.addChild(kids[i]);
  }
  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    if (this.kept) this.unfold();
    super.destroy(options);
  }
}
