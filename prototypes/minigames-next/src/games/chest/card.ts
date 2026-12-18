// One video card of the deck (old .fcard): the drawn panel, a live clapper (the same rig as on the wheel; no caption,
// as old: the video's name is only the card's title for a screen reader), and what grows with the drag: a colour wash
// and a tag in the corner of that side («+1» with a key to sell, «В ЧАТ» with a video to keep). Built at its face size
// (see deckLook.card.size); the deck scales it, so a card never has to be redrawn. The clapper claps on a slow loop.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { glow } from "../../fx/textures";
import { ease, palette } from "../../design/tokens";
import { peekLook } from "../../design/parts/peek";
import { deckLook } from "../../design/parts/deck";
import type { ArtName } from "../../design/art";
import { capsule, Frame, panel } from "../../ui/pixi/frames";
import { Painter } from "../../ui/pixi/painter";
import { pic } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { drawRig } from "../wheel/rigs";
import { D2R } from "../../fx/curves";
import { tk } from "./common";
import type { SwipeKind } from "./swipe";
import { PeekFilm, type Piece } from "./peek";

const C = deckLook.card;

export const CARD_W: number = C.size.w, CARD_H: number = C.size.h;

/** a tag: the sell one on the violet capsule, the keep one on the blue pill; icon + word, tilted towards its corner */
function tag(kind: SwipeKind, icon: ArtName, text: string, face: number): Container {
  const T = C.tag, c = new Container({ label: "tag" + kind });
  // the card is drawn at `face`: on a short window the word grows back to legible.px
  const word = new Sticker({ text, role: "btn", shown: face, fit: T.fit, anchor: 0 });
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
  /** the clapper (it turns over to show the video's piece on its back) */
  private face = new Container({ label: "clapperFace" });
  /** the video's piece on the clapper's back, if the video has one */
  private film: PeekFilm | null = null;
  piece: Piece | null = null;
  private paint = new Painter(this.normal, this.add);
  private phase = Math.random() * C.phaseSpan;

  /** face: the scale the deck draws the card at */
  constructor(readonly id: number, readonly cardName: string, face = 1) {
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
    this.tags = { s: tag("s", "nt_key", "+1", face), g: tag("g", "ic_video", tk("deck.tagChat"), face) };
    this.face.addChild(this.normal, this.add);
    this.face.y = C.clapper.y;
    this.normal.y = this.add.y = -C.clapper.y;
    this.body.addChild(this.halo, this.frame, this.face, this.wash, this.tags.s, this.tags.g);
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

  /** the video's piece: the clapper's back (a video without one keeps the plain clapper) */
  setPiece(p: Piece | null): void {
    if (!p || this.film || this.destroyed) return;
    this.piece = p;
    const f = (this.film = new PeekFilm(CARD_W * peekLook.card.k, [p]));
    f.y = C.clapper.y;
    f.visible = false;
    f.scale.x = 0;
    this.body.addChildAt(f, this.body.getChildIndex(this.face) + 1);
  }
  get hasPiece(): boolean {
    return !!this.film;
  }

  /** the clapper turns over, its back plays the piece `show` s, then it turns back; null: no piece */
  turnOver(show: number = peekLook.card.show, delay = 0): gsap.core.Timeline | null {
    const f = this.film;
    if (!f) return null;
    const P = peekLook.card, T = P.turn;
    gsap.killTweensOf([this.face.scale, f.scale]);
    const tl = gsap.timeline({ delay });
    this.backOut(tl, 0);
    tl.to(f.scale, { x: 0, duration: T, ease: ease.in }, T + show);
    tl.add(() => void (f.visible = false), T * 2 + show);
    tl.to(this.face.scale, { x: peekLook.unit.x, duration: T * 2, ease: ease.pop }, T * 2 + show);
    tl.to(this.halo, { alpha: C.halo.alpha, duration: T * 2 }, T * 2 + show);
    return tl;
  }
  /** the first half of the turn: the clapper's edge, then its back with the piece playing from the start */
  backOut(tl: gsap.core.Timeline, at: number, T: number = peekLook.card.turn): void {
    const f = this.film;
    if (!f) return;
    tl.to(this.face.scale, { x: 0, duration: T, ease: ease.in }, at);
    tl.to(this.halo, { alpha: peekLook.card.flash, duration: T }, at);
    tl.add(() => {
      f.visible = true;
      f.start();
    }, at + T);
    tl.fromTo(f.scale, { x: 0 }, { x: peekLook.unit.x, duration: T, ease: ease.out, immediateRender: false }, at + T);
  }
  /** the back turns to the clapper again */
  backIn(tl: gsap.core.Timeline, at: number, T: number = peekLook.card.turn): void {
    const f = this.film;
    if (!f) return;
    tl.to(f.scale, { x: 0, duration: T, ease: ease.in }, at);
    tl.add(() => void (f.visible = false), at + T);
    tl.to(this.face.scale, { x: peekLook.unit.x, duration: T, ease: ease.out }, at + T);
    tl.to(this.halo, { alpha: C.halo.alpha, duration: T }, at + T);
  }

  /** redraw the clapper at clock `t` (seconds); cards deep in the stack skip it */
  draw(t: number): void {
    if (this.film?.visible) this.film.update(t);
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
