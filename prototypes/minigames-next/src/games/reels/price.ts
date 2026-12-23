// A price in stars on the discount's stage: the full one is cut through with a blow and falls aside, small, and the new one is struck in beside
// it in a flash of gold, three times as big, in the same painted figures as «−25 %»; it beats now and then. Nothing is drawn for a price: the
// digits are ready pictures.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { ease } from "../../design/tokens";
import { bell } from "../../fx/curves";
import type { Acts } from "./acts";
import { Digits, long } from "./digits";
import { part, spr } from "./parts";

const P = reelsLook.sale.price, Q = prizeLook.price, G = Q.glow, TEN = 10, MOST = Q.digits.most;
const BIG = { x: Q.nowK, y: Q.nowK };

export class Sum extends Container {
  private readonly digits: Digits;
  private readonly star: Sprite = spr("rl_star", 0, 0, P.star);
  wide = 0;
  constructor(most = 4) {
    super();
    this.digits = new Digits("rl_dw", most);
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

/** a price in painted digits, its star beside it */
class Gold extends Container {
  private readonly digits: Sprite[] = Array.from({ length: MOST }, () => this.addChild(spr("rl_tag_d0")));
  readonly star = this.addChild(spr("rl_star", 0, 0, Q.digits.star));
  wide = 0;
  set(v: number): void {
    const F = Q.digits, n = long(v), star = this.star.width, all = n * F.step + F.gap + star;
    for (let i = 0, x = v; i < MOST; i++, x = Math.floor(x / TEN)) {
      const s = this.digits[i];
      s.visible = i < n;
      s.texture = part(`rl_tag_d${x % TEN}` as ArtName);
      s.x = -all / 2 + (n - i - 0.5) * F.step;
    }
    this.star.x = (all - star) / 2;
    this.wide = all;
    this.bare = n * F.step;
  }
  /** the digits alone, without the star */
  bare = 0;
  dye(tint: number): void {
    for (const s of this.children) s.tint = tint;
  }
}

export class Price extends Container {
  private readonly old = new Gold();
  private readonly now = new Gold();
  private readonly cut = spr("rl_cut");
  /** the gold behind the new one: how bright it is, 1 as it is struck */
  private readonly glow = spr("rl_glow");
  private t = 0;
  constructor() {
    super({ label: "price" });
    this.cut.anchor.set(0, 0.5);
    this.cut.rotation = P.turn;
    this.glow.scale.set(G.k, G.ky);
    this.old.dye(Q.dull);
    this.old.addChild(this.cut);
    this.addChild(this.glow, this.old, this.now);
  }
  /** both prices side by side */
  get wide(): number {
    return this.old.bare * Q.keepK + Q.keepGap + this.now.wide * Q.nowK;
  }
  /** the full price stands, not struck out yet */
  set(full: number, now: number): void {
    this.old.set(full);
    this.now.set(now);
    this.old.star.alpha = 1;
    this.cut.x = -this.old.wide / 2 - (this.old.bare * (Q.cutK - 1)) / 2;
    this.cut.height = Q.cutW;
    this.cut.width = 0;
    this.now.x = this.glow.alpha = this.old.rotation = 0;
    this.old.position.set(0);
    this.old.scale.set(Q.oldK);
    this.old.alpha = 1;
    this.now.visible = false;
    this.t = 0;
  }
  /** The full price is cut through and falls aside, small; the new one is struck in beside it. `blow`: 0 as it is cut, 1 as the new one strikes, with its place. */
  strike(tl: gsap.core.Timeline, at: number, blow: (n: 0 | 1, x: number) => void): void {
    const all = this.wide, { old, now, cut, glow } = this, x = (all - now.wide * Q.nowK) / 2, slam = at + Q.nowAt + Q.slamS;
    tl.to(cut, { width: old.bare * Q.cutK, duration: Q.cutS, ease: ease.linear }, at)
      .add(() => blow(0, 0), at + Q.cutS / 2)
      .fromTo(old, { rotation: -Q.jolt }, { rotation: 0, duration: Q.joltS, ease: ease.spring, immediateRender: false }, at + Q.cutS)
      // its star goes out: the one beside the new price is enough
      .to(old.star, { alpha: 0, duration: P.nowS / 2 }, at + Q.asideAt)
      .to(old, { x: (old.wide * Q.keepK - all) / 2, y: Q.keepY, duration: P.nowS, ease: ease.pop }, at + Q.asideAt)
      .to(old.scale, { x: Q.keepK, y: Q.keepK, duration: P.nowS, ease: ease.pop }, at + Q.asideAt)
      .add(() => {
        now.x = glow.x = 0;
        now.visible = true;
        this.t = 0;
      }, at + Q.nowAt)
      // it comes down great, before the window, stands so for a moment and goes into its place
      .fromTo(now, { alpha: 0 }, { alpha: 1, duration: Q.slamS / 2, immediateRender: false }, at + Q.nowAt)
      .fromTo(now.scale, { x: Q.from, y: Q.from }, { x: Q.great, y: Q.great, duration: Q.slamS, ease: ease.in, immediateRender: false }, at + Q.nowAt)
      // while it is great nothing stands under it
      .to(old, { alpha: 0, duration: Q.slamS / 2 }, slam - Q.slamS / 2)
      .to(old, { alpha: P.keepA, duration: Q.nowS / 2 }, slam + Q.greatS + Q.nowS / 2)
      .add(() => blow(1, 0), slam)
      .fromTo(now.scale, { x: Q.great * Q.wide, y: Q.great * Q.flat }, { x: Q.great, y: Q.great, duration: Q.greatS, ease: ease.spring, immediateRender: false }, slam)
      .to([now, glow], { x, duration: Q.nowS, ease: ease.inOut }, slam + Q.greatS)
      .to(now.scale, { ...BIG, duration: Q.nowS, ease: ease.pop }, slam + Q.greatS)
      .fromTo(glow, { alpha: G.a }, { alpha: G.a / 3, duration: Q.greatS + Q.nowS, immediateRender: false }, slam)
      .fromTo(glow.scale, { x: G.k * Q.great, y: G.ky * Q.great }, { x: G.k, y: G.ky, duration: Q.greatS + Q.nowS, ease: ease.in, immediateRender: false }, slam);
  }
  /** the new price beats now and then */
  step(dt: number): void {
    if (!this.now.visible) return;
    this.t += dt;
    const u = (this.t % Q.pulse.every) / Q.pulse.s;
    if (this.t > Q.pulse.first && u < 1.5) this.now.scale.set(Q.nowK * (1 + Q.pulse.k * bell(u))); // not-look: past the end, so that it comes to rest
  }
  /** the discount is gone: the full price is back */
  back(acts: Acts): void {
    this.now.visible = false;
    this.glow.alpha = 0;
    this.old.x = this.old.y = this.cut.width = 0;
    this.old.scale.x = Q.oldK;
    this.old.star.alpha = 1;
    this.old.alpha = 1;
    acts.fromTo(this.old.scale, { y: 0 }, { y: Q.oldK, duration: P.strikeS, ease: ease.popStrong });
  }
}
