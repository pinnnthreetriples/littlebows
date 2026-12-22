// A chest of the discount's stage: a tap has it look out (the lid rises, a card with the video's blurred pieces comes up), a purchase
// opens it and the video flies up. All of it from the game's own chest in parts.
import { Container, Rectangle, type Sprite, type Texture } from "pixi.js";
import { ONE, reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import type { Acts } from "./acts";
import { Peek } from "./cuts";
import { bake, down, middle, rounded, spr } from "./parts";

const C = reelsLook.sale, P = C.parts, L = C.look, K = C.take;

/** the card's gold frame, its middle cut out */
const cardTex = (): Texture => bake("rl:peekFrame", L.w, L.h, (c) => {
  rounded(c, 0, 0, L.w, L.h, L.r, down(c, 0, L.h, reelsLook.film.frame.gold));
  c.globalCompositeOperation = "destination-out";
  rounded(c, (L.w - L.screenW) / 2, (L.h - L.screenH) / 2, L.screenW, L.screenH, L.hole, "black");
});
export const chestAhead = (): (() => void)[] => [() => void cardTex()];

export class Chest extends Container {
  private readonly glow: Sprite;
  private readonly lid: Sprite;
  private readonly crown: Sprite;
  private readonly box: Sprite;
  private behind = false;
  private readonly film: Sprite;
  private readonly lock = new Container();
  private readonly card = new Container();
  private readonly peek = new Peek(L.screenW, L.screenH);
  open = false;
  looks = false;
  /** where it stands on the stage */
  home = { x: 0, y: 0, k: 1 };
  constructor(private readonly acts: Acts) {
    super({ label: "chest" });
    this.glow = spr("rl_glow", 0, P.glowY, P.glow);
    const foot = (s: Sprite, y: number): Sprite => {
      s.anchor.set(0.5, 1);
      s.y = y;
      return s;
    };
    this.lid = foot(spr("ch_lid"), P.lid);
    this.crown = foot(spr("ch_crown"), P.crown);
    this.film = spr("ic_video", 0, P.film, P.filmK);
    for (const [s, y] of [[spr("lk_shackle"), P.shackle], [spr("lk_body"), P.body], [spr("lk_hole"), P.hole]] as const) {
      s.anchor.set(0.5, 0);
      s.y = y;
      this.lock.addChild(s);
    }
    this.card.addChild(this.peek, middle(cardTex()));
    this.box = foot(spr("ch_box"), 0);
    const [w0, h0, y0] = C.chest.shade, shade = spr("rl_shade", 0, y0);
    shade.scale.set(w0, h0);
    this.addChild(shade, this.glow, this.film, this.box, this.lid, this.crown, this.lock, this.card);
    const [x, y, w, h] = C.chest.hit;
    this.hitArea = new Rectangle(x, y, w, h);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.shut();
  }
  /** the lid lies on the box, or stands behind it: as high as it is */
  private seat(): void {
    const up = this.lid.y < P.behind + 1;
    if (up === this.behind) return;
    this.behind = up;
    this.setChildIndex(this.lid, this.getChildIndex(this.box) + (up ? 0 : 1) - (up && this.getChildIndex(this.lid) < this.getChildIndex(this.box) ? 1 : 0));
  }
  shut(): void {
    this.open = this.looks = false;
    this.lid.position.y = P.lid;
    this.lid.scale.y = ONE.y;
    this.lid.rotation = this.crown.rotation = this.lock.rotation = this.glow.alpha = 0;
    this.crown.y = P.crown;
    this.crown.alpha = this.lock.alpha = 1;
    this.lock.y = P.lock;
    this.film.visible = this.card.visible = false;
    this.peek.stop();
    this.seat();
  }
  look(on: boolean): void {
    if (this.open || on === this.looks) return;
    this.looks = on;
    const A = this.acts, o = "auto";
    A.to(this.lid, { y: on ? L.lid : P.lid, rotation: on ? L.lidTurn : 0, duration: L.s, ease: ease.popStrong, overwrite: o });
    A.to(this.crown, { alpha: on ? 0 : 1, duration: L.s, overwrite: o });
    A.to(this.glow, { alpha: on ? L.glow : 0, duration: L.s, overwrite: o });
    if (on) {
      this.peek.play();
      this.card.visible = true;
      A.fromTo(this.card.scale, { x: 0, y: 0 }, { ...ONE, duration: L.inS, ease: ease.pop, overwrite: true });
      A.fromTo(this.card, { y: L.from, alpha: 0 }, { y: L.y, alpha: 1, duration: L.inS, ease: ease.pop, overwrite: true });
    } else
      A.to(this.card, { y: L.from, alpha: 0, duration: L.outS, ease: ease.in, overwrite: true, onComplete: () => {
        this.card.visible = false;
        this.peek.stop();
      } });
  }
  /** bought: it opens and the video flies up, `wait` s from now */
  take(wait: number): void {
    this.look(false);
    this.open = true;
    const tl = this.acts.line({ delay: wait });
    this.film.y = K.filmFrom;
    this.film.scale.set(P.filmK * K.k0);
    this.film.visible = true;
    tl.to(this.lock, { y: P.lock / 2, alpha: 0, rotation: K.k0, duration: L.s, ease: ease.in, overwrite: "auto" }, 0)
      .to(this.lid, { y: K.lid, rotation: 0, duration: K.s, ease: ease.popStrong, overwrite: "auto" }, 0)
      .to(this.lid.scale, { y: K.lidY, duration: L.s }, 0)
      .to(this.crown, { y: K.crown, alpha: 0, rotation: 3, duration: K.s, overwrite: "auto" }, 0)
      .to(this.glow, { alpha: 1, duration: L.s, overwrite: "auto" }, 0)
      .to(this.film, { y: K.film, duration: K.s, ease: ease.pop }, K.lagS)
      .to(this.film.scale, { x: P.filmK * K.k, y: P.filmK * K.k, duration: K.s, ease: ease.pop }, K.lagS)
      .to(this.film, { y: K.rest, duration: K.s, ease: ease.wave }, K.wait)
      .to(this.glow, { alpha: K.glow, duration: K.s }, K.wait);
  }
  step(dt: number): void {
    this.seat();
    if (this.card.visible) this.peek.step(dt);
  }
}
