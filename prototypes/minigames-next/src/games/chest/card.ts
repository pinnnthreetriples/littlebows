// One video card of the deck (old .fcard): the drawn panel, a live clapper (the same rig as on the wheel), the video's
// name, a "sold" stamp, a tick for "kept", a flash and a glow. Built at its face size (270 × 282, old 92 × 96 × 2.935);
// the deck scales it (stack depth, piles, summary), so a card never has to be redrawn. The clapper claps every 6 s.
import { Container, Graphics, Sprite } from "pixi.js";
import { glow } from "../../fx/textures";
import { palette } from "../../design/tokens";
import { panel } from "../../ui/pixi/frames";
import { Painter } from "../../ui/pixi/painter";
import { pic, label, type Label } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { drawRig } from "../wheel/rigs";
import { tk } from "./common";

export const CARD_W = 270, CARD_H = 282;
export type CardState = "p" | "s" | "g";

export class VideoCard extends Container {
  state: CardState = "p";
  /** everything that looks like the card; its offset/rotation is the "breathing" and the drag, apart from the slot */
  readonly body = new Container({ label: "cardBody" });
  readonly stamp: Container;
  readonly tick: Sprite;
  readonly flash: Graphics;
  private halo: Sprite;
  private frame = panel(CARD_W, CARD_H, 29);
  private normal = new Container();
  private add = new Container();
  private paint = new Painter(this.normal, this.add);
  private title: Label;
  private phase = Math.random() * 6;
  private frozen = false;

  constructor(readonly id: number, readonly cardName: string) {
    super({ label: "videoCard" });
    this.halo = new Sprite(glow());
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.tint = palette.gold6;
    this.halo.width = CARD_W * 1.3;
    this.halo.height = CARD_H * 1.3;
    this.halo.alpha = 0.3;
    this.frame.position.set(-CARD_W / 2, -CARD_H / 2);
    this.title = label(cardName, "caption", "violet1", { align: "center", wrap: CARD_W - 64, shadow: "ink5" });
    this.title.y = CARD_H / 2 - 40;
    this.flash = new Graphics().roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 26).fill({ color: palette.gold1 });
    this.flash.blendMode = "add";
    this.flash.alpha = 0;
    this.tick = pic("ui_check", 84);
    this.tick.position.set(CARD_W / 2 - 6, -CARD_H / 2 + 4);
    this.tick.alpha = 0;
    // the "sold" stamp: a small violet plate with the word, tilted
    this.stamp = new Container({ label: "stamp" });
    const word = new Sticker({ text: tk("deck.sold"), style: "btnViolet", tone: { size: 26, sw: 4, depth: 3 }, letters: false });
    const pw = word.textWidth + 40, ph = 52;
    const plate = new Graphics()
      .roundRect(-pw / 2 - 6, -ph / 2 - 6, pw + 12, ph + 12, 17).stroke({ color: palette.orange8, width: 3, alpha: 0.7 })
      .roundRect(-pw / 2 - 3, -ph / 2 - 3, pw + 6, ph + 6, 14).stroke({ color: palette.gold6, width: 3 })
      .roundRect(-pw / 2, -ph / 2, pw, ph, 12).fill({ color: palette.violet16, alpha: 0.94 });
    this.stamp.addChild(plate, word);
    this.stamp.rotation = (-12 * Math.PI) / 180;
    this.stamp.y = 22;
    this.stamp.alpha = 0;
    this.body.addChild(this.halo, this.frame, this.normal, this.add, this.title, this.flash, this.stamp, this.tick);
    this.addChild(this.body);
    this.draw(0);
  }

  /** the stamp's tilt width etc. are fixed; the hit area is the face */
  get hit(): { x: number; y: number; w: number; h: number } {
    return { x: -CARD_W / 2, y: -CARD_H / 2, w: CARD_W, h: CARD_H };
  }

  /** sold cards go grey and quiet, kept cards glow green */
  setState(s: CardState): void {
    this.state = s;
    const sold = s === "s";
    this.halo.tint = s === "g" ? palette.green3 : palette.gold6;
    this.halo.alpha = sold ? 0 : s === "g" ? 0.45 : 0.3;
    this.frame.nine.tint = sold ? palette.violet4 : palette.white;
    this.normal.tint = sold ? palette.violet6 : palette.white;
    this.add.visible = !sold;
    this.title.alpha = sold ? 0.5 : 1;
    this.frozen = sold;
    if (sold) this.draw(this.lastT);
  }

  private lastT = 0;
  /** redraw the clapper at clock `t` (seconds); cards that are quiet (sold, deep in the stack) skip it */
  draw(t: number): void {
    this.lastT = t;
    const c = this.paint;
    c.begin();
    c.save();
    c.translate(0, -16 + 2.2 * Math.sin((t * 6.2832) / 3.2 + this.phase));
    c.scale(1.12);
    drawRig(c, "clapper", this.frozen ? 99 : (t + this.phase) % 6, this.frozen ? 0 : 1, t + this.phase);
    c.restore();
    c.end();
  }
}
