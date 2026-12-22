// A chest of the discount's stage: a tap throws its lid back and the video's blurred pieces leap out in a gold frame and hover over it; it
// stays open. A purchase turns the lock, the video grows and shrinks into its sign. The lid is two pictures of one thing: its front till it
// stands on edge, then its velvet lining. Its units are the pixels of the drawing (design/parts/reels.ts `sale.chest`).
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
  private t = Math.random() * Math.PI * 2;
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
    this.film = spr("ic_video", 0, K.rest, P.filmK);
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
  /** `side`: -1 to 1, where the video leans as it leaps out */
  look(on: boolean, side = 0): void {
    if (this.open || on === this.looks) return;
    this.looks = on;
    const A = this.acts, { k } = this.home;
    if (on) {
      A.fromTo(this.scale, { x: k * L.wideK, y: k * L.flatK }, { x: k, y: k, duration: L.inS, ease: ease.spring, overwrite: true });
      this.leap(side, 0);
    } else {
      A.to(this, { lift: 0, duration: L.s, ease: ease.in, overwrite: "auto" });
      A.to(this.glow, { alpha: 0, duration: L.s, overwrite: true });
      this.sink(L.from);
    }
  }
  /** the lid flies back, the video leaps out */
  private leap(side: number, wait: number): void {
    const A = this.acts, c = this.card, at = wait + L.lag;
    this.peek.play();
    A.to(this, { lift: 1, duration: L.s, delay: wait, ease: ease.pop, overwrite: "auto" });
    A.to(this.glow, { alpha: L.glow, duration: L.s, delay: wait, overwrite: true });
    c.visible = true;
    c.alpha = 0;
    A.to(c, { alpha: 1, duration: L.outS, delay: at, overwrite: true });
    A.fromTo(c, { y: L.from, rotation: (side || 1) * L.spin }, { y: L.y, rotation: side * L.side, duration: L.inS, delay: at, ease: ease.pop });
    A.fromTo(c.scale, { x: 0, y: 0 }, { x: L.k, y: L.k, duration: L.inS, delay: at, ease: ease.pop, overwrite: true });
  }
  private sink(y: number, wait = 0): void {
    const c = this.card, k = L.k * K.k0;
    this.acts.to(c.scale, { x: k, y: k, duration: K.awayS, delay: wait, ease: ease.in, overwrite: !wait });
    this.acts.to(c, { y, alpha: 0, rotation: 0, duration: K.awayS, delay: wait, ease: ease.in, overwrite: !wait, onComplete: () => {
      c.visible = false;
      this.peek.stop();
    } });
  }
  /** bought, `wait` s from now */
  take(side: number, wait: number): void {
    const A = this.acts, f = this.film, big = L.k * K.grow, k = P.filmK * K.k, at = wait + K.lockS + K.showS;
    this.open = true;
    A.to(this.lock, { rotation: K.turn, duration: K.lockS, delay: wait, ease: ease.pop, overwrite: true });
    A.fromTo(this.lock.scale, { x: P.lockK * K.press, y: P.lockK * K.press }, { x: P.lockK, y: P.lockK, duration: K.lockS, delay: wait, ease: ease.popStrong, overwrite: true });
    if (!this.looks) this.leap(side, wait + K.lockS);
    else A.to(this.card.scale, { x: big, y: big, duration: K.growS, delay: wait + K.lockS, ease: ease.popStrong, overwrite: true });
    this.looks = false;
    this.sink(K.rest, at);
    A.call(at + K.awayS / 2, () => {
      f.visible = true;
      f.y = K.rest;
      A.fromTo(f.scale, { x: 0, y: 0 }, { x: k, y: k, duration: K.s, ease: ease.popStrong, overwrite: true });
      A.to(this.glow, { alpha: K.glow, duration: K.s, overwrite: true });
    });
  }
  step(dt: number): void {
    this.t += dt;
    if (!this.card.visible) return;
    this.peek.step(dt);
    this.card.pivot.y = L.bob * Math.sin(this.t * L.bobW);
  }
}
