// «НЕ УСПЕЛ!»: one painted plate that strikes whole and breaks between its letters as the smoke takes it: each piece is thrown its own way, turns and goes out.
// The pieces are parts of the same picture, made once; a frame only moves them.
import { Container, Rectangle, Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { outQuad } from "../../../fx/curves";
import { middle, part } from "../parts";

const L = videoLook.words.lost, BITS = L.bits;

export class Lost extends Container {
  /** the middle of each piece in the whole word */
  private readonly rest: number[] = [];
  constructor() {
    super({ label: "lost" });
    const { source, frame: f, orig: o } = part("rl_vw_3");
    let from = 0;
    for (const [to] of BITS) {
      const t = new Texture({ source, frame: new Rectangle(f.x + from * f.width, f.y, (to - from) * f.width, f.height), orig: new Rectangle(0, 0, (to - from) * o.width, o.height) });
      this.rest.push(((from + to) / 2 - 0.5) * o.width); // not-look: from the word's middle
      const s = middle(t, this.rest[this.rest.length - 1]);
      s.once("destroyed", () => t.destroy(false));
      this.addChild(s);
      from = to;
    }
  }
  /** `u`: how far they have flown apart, 0..1 */
  blow(u: number): void {
    const go = outQuad(u);
    for (let i = 0; i < BITS.length; i++) {
      const s = this.children[i], [, dx, dy, turn] = BITS[i];
      s.position.set(this.rest[i] + dx * go, dy * go + L.fall * u * u);
      s.rotation = turn * go;
    }
  }
}
