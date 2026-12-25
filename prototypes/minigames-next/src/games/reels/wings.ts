// Beside the pillars of a screen wider than the theatre hangs the same cloth as over its arch (sky.ts), lower and larger, from the screen's top down until it sinks into the page's dark.
// It hides whatever goes on behind it: the light of the reels, the clockwork and the great wins end at the pillars. Placed once a layout; on a phone it is not there.
import { Container, Rectangle, Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { fieldLook } from "../../design/parts/reelsField";
import { topLook as T, topSize } from "../../design/parts/reelsTop";
import { bake, down, middle, part, spr } from "./parts";

const W = reelsLook.stage.w, B = T.beside, HALF = topSize.rl_sky[0], TALL = topSize.rl_sky[1];
/** there are pillars at the theatre's sides on a screen so wide, units */
export const pillared = (wide: number): boolean => wide > W + fieldLook.posts.from;

/** the page's colour, clear at its upper end */
const hem = (): Sprite => {
  const s = middle(bake("rl:skyEdge", 4, T.edge, (c) => {
    c.fillStyle = down(c, 0, T.edge, T.edgeStops);
    c.fillRect(0, 0, 4, T.edge); // not-look: a strip to be stretched
  }, 1)); // not-look: units left off the picture's clear edge
  s.anchor.y = 1; // not-look: it ends where the painting does
  s.tint = reelsLook.stage.back;
  return s;
};
const plain = (): Sprite => {
  const s = new Sprite(Texture.WHITE);
  s.tint = reelsLook.stage.back;
  return s;
};

export class Wings extends Container {
  /** halves of the painting on the side `side`, so many between each and the theatre */
  private readonly cloths: { s: Sprite; side: number; n: number }[] = [];
  /** where it sinks into the dark, and the dark under it: the left one, the right one */
  private readonly hems = [hem(), hem()];
  private readonly floors = [plain(), plain()];
  /** the half next to the theatre without what would lie over the reels */
  private cut: Texture | null = null;
  constructor() {
    super({ label: "wings" });
    for (let n = B.pairs - 1; n >= 0; n--) for (const side of [-1, 1]) {
      const s = spr("rl_sky");
      s.anchor.set(1 - (n % 2), 0); // not-look: every other one is a mirror
      this.cloths.push({ s, side, n });
    }
    this.addChild(...this.floors, ...this.cloths.map((c) => c.s), ...this.hems);
    this.eventMode = "none";
    this.visible = false;
  }
  /** from the screen's `top` down to its `low` end; `wide`: its width */
  place(top: number, low: number, wide: number): void {
    if (!(this.visible = pillared(wide))) return;
    const foot = top + TALL * B.up, side = (wide - W) / 2 + T.spare, own = W / 2 / (HALF * B.k);
    this.cut?.destroy();
    const { source, frame: f } = part("rl_sky");
    this.cut = new Texture({ source, frame: new Rectangle(f.x, f.y, f.width * (1 - own), f.height), orig: new Rectangle(0, 0, HALF * (1 - own), TALL) });
    for (const { s, side: d, n } of this.cloths) {
      if (!n) s.texture = this.cut;
      s.position.set(W / 2 + d * (n ? n * (HALF * B.k - B.lap) - T.seam : W / 2), top);
      s.scale.set((n % 2 ? d : -d) * B.k, B.up); // not-look: every other one is a mirror
    }
    for (let i = 0; i < 2; i++) {
      const x = i ? W : -side;
      this.hems[i].anchor.x = 0;
      this.hems[i].position.set(x, foot);
      this.hems[i].setSize(side, B.hem);
      this.floors[i].position.set(x, top);
      this.floors[i].setSize(side, low - top);
    }
  }
  override destroy(): void {
    this.cut?.destroy();
    super.destroy({ children: true });
  }
}
