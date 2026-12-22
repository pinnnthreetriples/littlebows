// A chest of the discount's stage: a tap has it look out (the lid turns back on its hinges, a card with the video's blurred pieces comes
// up), a purchase turns its lock, opens it and the video flies up. The lid is two pictures of one thing: its front till it stands on edge,
// then its velvet lining. Its units are the pixels of the drawing (design/parts/reels.ts `sale.chest`).
import { Container, Rectangle, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import { lerp } from "../../fx/curves";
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
  private readonly lining: Sprite;
  private readonly film: Sprite;
  private readonly lock: Sprite;
  private readonly card = new Container();
  private readonly peek = new Peek(L.screenW, L.screenH);
  private turned = 0;
  open = false;
  looks = false;
  /** where it stands on the stage */
  home = { x: 0, y: 0, k: 1 };
  constructor(private readonly acts: Acts) {
    super({ label: "chest" });
    const foot = (s: Sprite, y: number): Sprite => {
      s.anchor.set(0.5, 1);
      s.y = y;
      return s;
    };
    const shade = spr("rl_shade", 0, C.chest.shade[2]);
    shade.scale.set(C.chest.shade[0], C.chest.shade[1]);
    this.lining = foot(spr("rl_sc_open"), P.lining);
    this.glow = spr("rl_glow", 0, P.glowY, P.glow);
    this.film = spr("ic_video", 0, K.filmFrom, P.filmK);
    this.lid = foot(spr("rl_sc_lid", 0, 0, P.lidK), P.lid);
    this.lock = spr("rl_sc_lock", 0, P.lock, P.lockK);
    this.card.addChild(this.peek, middle(cardTex()));
    this.addChild(shade, this.lining, this.glow, this.film, foot(spr("rl_sc_box"), 0), this.lid, this.lock, this.card);
    const [x, y, w, h] = C.chest.hit;
    this.hitArea = new Rectangle(x, y, w, h);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.shut();
  }
  /** how far the lid is turned back: 0 shut, 1 open */
  get lift(): number {
    return this.turned;
  }
  set lift(v: number) {
    this.turned = v;
    const a = v * P.swing, front = Math.cos(a), inside = -front;
    this.lid.visible = front > 0;
    this.lining.visible = !this.lid.visible;
    this.lid.scale.y = P.lidK * Math.max(P.edge, front);
    this.lid.y = lerp(P.lid, P.lining, Math.sin(Math.min(a, Math.PI / 2)));
    this.lining.scale.y = Math.max(P.edge, inside / -Math.cos(P.swing));
  }
  shut(): void {
    this.open = this.looks = false;
    this.lift = 0;
    this.lock.rotation = this.glow.alpha = 0;
    this.lock.scale.set(P.lockK);
    this.film.visible = this.card.visible = false;
    this.peek.stop();
  }
  look(on: boolean): void {
    if (this.open || on === this.looks) return;
    this.looks = on;
    const A = this.acts, k = L.k;
    A.to(this, { lift: on ? 1 : 0, duration: L.s, ease: on ? ease.pop : ease.in, overwrite: "auto" });
    A.to(this.glow, { alpha: on ? L.glow : 0, duration: L.s, overwrite: "auto" });
    if (on) {
      this.peek.play();
      this.card.visible = true;
      A.fromTo(this.card.scale, { x: 0, y: 0 }, { x: k, y: k, duration: L.inS, delay: L.lag, ease: ease.pop, overwrite: true });
      A.fromTo(this.card, { y: L.from, alpha: 0 }, { y: L.y, alpha: 1, duration: L.inS, delay: L.lag, ease: ease.pop, overwrite: true });
    } else
      A.to(this.card, { y: L.from, alpha: 0, duration: L.outS, ease: ease.in, overwrite: true, onComplete: () => {
        this.card.visible = false;
        this.peek.stop();
      } });
  }
  /** bought: the lock turns, it opens and the video flies up, `wait` s from now */
  take(wait: number): void {
    const was = this.looks, at = was ? 0 : K.lockS;
    if (was) {
      this.looks = false;
      this.acts.to(this.card, { y: L.from, alpha: 0, duration: L.outS, ease: ease.in, overwrite: true, onComplete: () => (this.card.visible = false) });
    }
    this.open = true;
    const f = this.film, tl = this.acts.line({ delay: wait });
    f.y = K.filmFrom;
    f.scale.set(P.filmK * K.k0);
    tl.to(this.lock, { rotation: K.turn, duration: K.lockS, ease: ease.pop, overwrite: "auto" }, 0)
      .fromTo(this.lock.scale, { x: P.lockK * K.press, y: P.lockK * K.press }, { x: P.lockK, y: P.lockK, duration: K.lockS, ease: ease.popStrong }, 0)
      .to(this, { lift: 1, duration: K.s, ease: ease.pop, overwrite: "auto" }, at)
      .to(this.glow, { alpha: 1, duration: K.s / 2, overwrite: "auto" }, at)
      .add(() => (f.visible = true), at + K.lagS)
      .to(f, { y: K.film, duration: K.s, ease: ease.pop }, at + K.lagS)
      .to(f.scale, { x: P.filmK * K.k, y: P.filmK * K.k, duration: K.s, ease: ease.pop }, at + K.lagS)
      .to(f, { y: K.rest, duration: K.s, ease: ease.wave }, at + K.restAt)
      .to(this.glow, { alpha: K.glow, duration: K.s }, at + K.restAt);
  }
  step(dt: number): void {
    if (this.card.visible) this.peek.step(dt);
  }
}
