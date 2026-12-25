// The chain of the watch of «Тапай, заводи»: it hangs from behind the arch. As the mouth opens the watch is drawn over all the page, the arch too: till the arch is torn away the chain is seen only up to its edge.
import { Rectangle, Sprite, Texture } from "pixi.js";
import { watchLook } from "../../design/parts/reelsWatch";
import { part } from "./parts";

export class Chain extends Sprite {
  /** its frame in the sheet, whole: from where, how high; its height in units and the pivot in them */
  private readonly from: number;
  private readonly high: number;
  private readonly tall: number;
  private readonly pivotY: number;
  private seen = Infinity;
  constructor() {
    const t = part("rl_wa_chain"), { frame: f, orig: o } = t;
    // a frame of its own: the picture's is shared
    super(new Texture({ source: t.source, frame: f.clone(), orig: new Rectangle(0, 0, o.width, o.height), dynamic: true }));
    this.from = f.y;
    this.high = f.height;
    this.tall = o.height;
    this.pivotY = o.height * watchLook.parts.chain;
    this.anchor.set(0.5, watchLook.parts.chain);
    this.once("destroyed", () => this.texture.destroy(false));
  }
  /** only so much of it is seen over its lower end, units */
  show(units: number): void {
    const most = this.pivotY, seen = Math.max(1, Math.min(most, units)); // not-look: never an empty picture
    if (seen === this.seen) return;
    this.seen = seen;
    const { texture: t } = this, high = this.tall - most + seen;
    t.frame.height = (this.high * high) / this.tall;
    t.frame.y = this.from + this.high - t.frame.height;
    t.orig.height = high;
    this.anchor.y = seen / high;
    t.update();
  }
}
