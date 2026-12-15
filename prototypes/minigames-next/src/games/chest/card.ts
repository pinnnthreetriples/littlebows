// One video card of the deck (old .fcard): the drawn panel, a live clapper (the same rig as on the wheel; no caption,
// as old: the video's name is only the card's title for a screen reader), and what grows with the drag: a colour wash
// and a tag in the corner of that side («+1» with a key to sell, «В ЧАТ» with a video to keep). Built at its face size
// (see deckLook.card.size); the deck scales it, so a card never has to be redrawn. The clapper claps on a slow loop.
import { Container, Sprite } from "pixi.js";
import { glow } from "../../fx/textures";
import { palette } from "../../design/tokens";
import { deckLook } from "../../design/parts/deck";
import type { ArtName } from "../../design/art";
import { capsule, Frame, panel } from "../../ui/pixi/frames";
import { Painter } from "../../ui/pixi/painter";
import { legibleSize, pic } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { drawRig } from "../wheel/rigs";
import { D2R } from "../../fx/curves";
import { tk } from "./common";
import type { SwipeKind } from "./swipe";

const C = deckLook.card;

export const CARD_W: number = C.size.w, CARD_H: number = C.size.h;

/** a tag: the sell one on the violet capsule, the keep one on the blue pill; icon + word, tilted towards its corner */
function tag(kind: SwipeKind, icon: ArtName, text: string, face: number): Container {
  const T = C.tag, c = new Container({ label: "tag" + kind });
  // the card is drawn at `face`: on a short window the word grows back to legible.px
  const word = new Sticker({ text, style: "btnViolet", tone: { size: legibleSize(T.size, face), sw: T.sw, depth: T.depth }, fit: T.fit, letters: false, anchor: 0 });
  const w = T.padL + T.icon + T.gap + word.textWidth + T.padR, left = kind === "s";
  const bg = left ? capsule(w, T.h) : new Frame("bt_pill", w, T.h, T.h / 2);
  const ic = pic(icon, T.icon);
  ic.position.set(T.padL + T.icon / 2, T.h / 2);
  word.position.set(T.padL + T.icon + T.gap, T.h / 2);
  c.addChild(bg, ic, word);
  // each tag sits in the corner the card moves away from, so it never leaves the screen with the card
  c.pivot.set(left ? w : 0, 0);
  c.position.set(left ? CARD_W / 2 - T.inset : -CARD_W / 2 + T.inset, -CARD_H / 2 + T.y);
  c.rotation = (left ? T.rot : -T.rot) * D2R;
  c.alpha = 0;
  return c;
}

export class VideoCard extends Container {
  /** everything that looks like the card; its offset/rotation is the "breathing", apart from the slot and the drag */
  readonly body = new Container({ label: "cardBody" });
  readonly tags: Record<SwipeKind, Container>;
  private wash: Sprite;
  private halo: Sprite;
  private frame = panel(CARD_W, CARD_H, C.frameRadius);
  private normal = new Container();
  private add = new Container();
  private paint = new Painter(this.normal, this.add);
  private phase = Math.random() * C.phaseSpan;

  /** found: the room is known — the sell tag shows a key; before that a star (the key is a surprise); face: the scale the
   *  deck draws the card at */
  constructor(readonly id: number, readonly cardName: string, found = true, face = 1) {
    super({ label: "videoCard" });
    this.halo = new Sprite(glow());
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.tint = palette.gold6;
    this.halo.width = CARD_W * C.halo.k;
    this.halo.height = CARD_H * C.halo.k;
    this.halo.alpha = C.halo.alpha;
    this.frame.position.set(-CARD_W / 2, -CARD_H / 2);
    this.accessibleTitle = cardName;
    this.wash = new Sprite(glow());
    this.wash.anchor.set(0.5);
    this.wash.blendMode = "add";
    this.wash.width = CARD_W * C.tint.k;
    this.wash.height = CARD_H * C.tint.k;
    this.wash.alpha = 0;
    this.tags = { s: tag("s", found ? "nt_key" : "fx_star", "+1", face), g: tag("g", "ic_video", tk("deck.tagChat"), face) };
    this.body.addChild(this.halo, this.frame, this.normal, this.add, this.wash, this.tags.s, this.tags.g);
    this.addChild(this.body);
    this.draw(0);
  }

  /** the hit area is the face */
  get hit(): { x: number; y: number; w: number; h: number } {
    return { x: -CARD_W / 2, y: -CARD_H / 2, w: CARD_W, h: CARD_H };
  }

  /** the drag towards a side, k 0..1 (null: no side) */
  lean(kind: SwipeKind | null, k: number): void {
    this.tags.s.alpha = kind === "s" ? k : 0;
    this.tags.g.alpha = kind === "g" ? k : 0;
    this.wash.alpha = kind ? k * C.tint.alpha : 0;
    if (kind) this.wash.tint = palette[kind === "s" ? C.tint.sell : C.tint.keep];
  }

  /** redraw the clapper at clock `t` (seconds); cards deep in the stack skip it */
  draw(t: number): void {
    const c = this.paint;
    c.begin();
    c.save();
    const K = C.clapper;
    c.translate(0, K.y + K.bob * Math.sin((t * K.turn) / K.period + this.phase));
    c.scale(K.scale);
    drawRig(c, "clapper", (t + this.phase) % K.loop, 1, t + this.phase);
    c.restore();
    c.end();
  }
}
