// A price in stars on the discount's stage: the full one is struck out, falls, and the new one jumps in its place. Its digits are the
// console's (one mesh each), so a price is known only when the discount is won and still nothing is drawn for it.
import { Container, type Sprite } from "pixi.js";
import { ONE, reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import type { Acts } from "./acts";
import { Digits, long } from "./digits";
import { bake, middle, rounded, spr } from "./parts";

const P = reelsLook.sale.price, TEN = 10;

class Sum extends Container {
  private readonly digits = new Digits("rl_dl", 4);
  private readonly star: Sprite = spr("rl_star", 0, 0, P.star);
  wide = 0;
  constructor() {
    super();
    this.addChild(this.digits, this.star);
  }
  set(v: number): void {
    const n = long(v), D = reelsLook.digit, star = this.star.width, all = n * P.step + P.gap + star;
    this.digits.begin();
    for (let i = 0, x = v; i < n; i++, x = Math.floor(x / TEN)) this.digits.put(x % TEN, -all / 2 + (n - i - 0.5) * P.step, 0, P.digit, P.digit, -D.h, D.h);
    this.digits.end();
    this.star.x = all / 2 - star / 2;
    this.wide = all;
  }
}

export class Price extends Container {
  private readonly old = new Sum();
  private readonly now = new Sum();
  private readonly bar: Sprite;
  /** `keeps`: the full price stays, small and struck out, beside the new one */
  constructor(private readonly keeps = false) {
    super({ label: "price" });
    const w = 3 * P.step + P.gap + this.old.width;
    this.bar = middle(bake("rl:strike", w, P.barH, (c) => rounded(c, 0, 0, w, P.barH, P.barH / 2, P.bar)));
    this.bar.anchor.x = 0;
    this.bar.rotation = P.turn;
    this.old.addChild(this.bar);
    this.addChild(this.old, this.now);
  }
  get wide(): number {
    return Math.max(this.old.wide, this.now.wide);
  }
  /** the full price stands, not struck out yet */
  set(full: number, now: number): void {
    this.old.set(full);
    this.now.set(now);
    this.bar.x = -this.old.wide / 2;
    this.bar.scale.x = 0;
    this.old.position.set(0);
    this.old.scale.set(ONE.x);
    this.old.alpha = 1;
    this.old.visible = true;
    this.now.x = 0;
    this.now.visible = false;
  }
  /** only the new one */
  settle(): void {
    this.old.visible = false;
    this.now.visible = true;
    this.now.scale.set(ONE.x);
  }
  strike(tl: gsap.core.Timeline, at: number): void {
    if (this.keeps) {
      const all = this.old.wide * P.keepK + P.keepGap + this.now.wide;
      tl.to(this.bar.scale, { x: this.old.wide / this.bar.texture.width, duration: P.strikeS, ease: ease.inOut }, at)
        .to(this.old, { x: (this.old.wide * P.keepK - all) / 2, alpha: P.keepA, duration: P.nowS, ease: ease.pop }, at + P.fallAt)
        .to(this.old.scale, { x: P.keepK, y: P.keepK, duration: P.nowS, ease: ease.pop }, at + P.fallAt)
        .add(() => {
          this.now.x = (all - this.now.wide) / 2;
          this.now.visible = true;
        }, at + P.nowAt)
        .fromTo(this.now.scale, { x: P.from, y: P.from }, { ...ONE, duration: P.nowS, ease: ease.popStrong, immediateRender: false }, at + P.nowAt);
      return;
    }
    tl.to(this.bar.scale, { x: this.old.wide / this.bar.texture.width, duration: P.strikeS, ease: ease.inOut }, at)
      .to(this.old, { alpha: P.old, duration: P.fadeS }, at + P.strikeS)
      .to(this.old, { y: P.fall, alpha: 0, duration: P.fadeS, ease: ease.in }, at + P.fallAt)
      .add(() => this.settle(), at + P.nowAt)
      .fromTo(this.now.scale, { x: P.from, y: P.from }, { ...ONE, duration: P.nowS, ease: ease.popStrong, immediateRender: false }, at + P.nowAt);
  }
  /** the discount has burnt: the full price is back */
  back(acts: Acts): void {
    this.now.visible = false;
    this.old.visible = true;
    this.old.x = this.old.y = this.bar.scale.x = 0;
    this.old.scale.x = ONE.x;
    this.old.alpha = 1;
    acts.fromTo(this.old.scale, { y: 0 }, { y: ONE.y, duration: P.strikeS, ease: ease.popStrong });
  }
}
