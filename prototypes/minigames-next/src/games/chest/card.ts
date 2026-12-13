// One video card of the deck (old .fcard): the drawn panel, a live clapper (the same rig as on the wheel), the video's
// name, a "sold" stamp, a tick for "kept", a flash and a glow. Built at its face size (see deckLook.card.size);
// the deck scales it (stack depth, piles, summary), so a card never has to be redrawn. The clapper claps on a slow loop.
import { Container, Graphics, Sprite } from "pixi.js";
import { glow } from "../../fx/textures";
import { palette } from "../../design/tokens";
import { deckLook } from "../../design/parts/deck";
import { panel } from "../../ui/pixi/frames";
import { Painter } from "../../ui/pixi/painter";
import { pic, label, type Label } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { drawRig } from "../wheel/rigs";
import { tk } from "./common";

const C = deckLook.card;

export const CARD_W: number = C.size.w, CARD_H: number = C.size.h;
export type CardState = "p" | "s" | "g";

export class VideoCard extends Container {
  state: CardState = "p";
  /** everything that looks like the card; its offset/rotation is the "breathing" and the drag, apart from the slot */
  readonly body = new Container({ label: "cardBody" });
  readonly stamp: Container;
  readonly tick: Sprite;
  readonly flash: Graphics;
  private halo: Sprite;
  private frame = panel(CARD_W, CARD_H, C.frameRadius);
  private normal = new Container();
  private add = new Container();
  private paint = new Painter(this.normal, this.add);
  private title: Label;
  private phase = Math.random() * C.phaseSpan;
  private frozen = false;

  constructor(readonly id: number, readonly cardName: string) {
    super({ label: "videoCard" });
    this.halo = new Sprite(glow());
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.tint = palette.gold6;
    this.halo.width = CARD_W * C.halo.k;
    this.halo.height = CARD_H * C.halo.k;
    this.halo.alpha = C.halo.alpha;
    this.frame.position.set(-CARD_W / 2, -CARD_H / 2);
    this.title = label(cardName, "caption", "violet1", { align: "center", wrap: CARD_W - C.titleWrap, shadow: "ink5" });
    this.title.y = CARD_H / 2 - C.titleY;
    this.flash = new Graphics().roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, C.flashRadius).fill({ color: palette.gold1 });
    this.flash.blendMode = "add";
    this.flash.alpha = 0;
    this.tick = pic("ui_check", C.tick.size);
    this.tick.position.set(CARD_W / 2 - C.tick.dx, -CARD_H / 2 + C.tick.dy);
    this.tick.alpha = 0;
    // the "sold" stamp: a small violet plate with the word, tilted
    this.stamp = new Container({ label: "stamp" });
    const ST = C.stamp;
    const word = new Sticker({ text: tk("deck.sold"), style: "btnViolet", tone: { size: ST.size, sw: ST.sw, depth: ST.depth }, letters: false });
    const pw = word.textWidth + ST.padX, ph = ST.h, o = ST.outer, m = ST.mid;
    const plate = new Graphics()
      .roundRect(-pw / 2 - o.pad, -ph / 2 - o.pad, pw + o.pad * 2, ph + o.pad * 2, o.r).stroke({ color: palette.orange8, width: o.width, alpha: o.alpha })
      .roundRect(-pw / 2 - m.pad, -ph / 2 - m.pad, pw + m.pad * 2, ph + m.pad * 2, m.r).stroke({ color: palette.gold6, width: m.width })
      .roundRect(-pw / 2, -ph / 2, pw, ph, ST.plate.r).fill({ color: palette.violet16, alpha: ST.plate.alpha });
    this.stamp.addChild(plate, word);
    this.stamp.rotation = (ST.rot * Math.PI) / 180;
    this.stamp.y = ST.y;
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
    this.halo.alpha = sold ? 0 : s === "g" ? C.halo.keptAlpha : C.halo.alpha;
    this.frame.nine.tint = sold ? palette.violet4 : palette.white;
    this.normal.tint = sold ? palette.violet6 : palette.white;
    this.add.visible = !sold;
    this.title.alpha = sold ? C.soldTitleAlpha : 1;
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
    const K = C.clapper;
    c.translate(0, K.y + K.bob * Math.sin((t * K.turn) / K.period + this.phase));
    c.scale(K.scale);
    drawRig(c, "clapper", this.frozen ? K.frozenAt : (t + this.phase) % K.loop, this.frozen ? 0 : 1, t + this.phase);
    c.restore();
    c.end();
  }
}
