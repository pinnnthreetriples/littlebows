// A price in stars on the discount's stage: the full one is cut through with a blow and falls aside, small, and the new one is struck in beside
// it in a flash of gold, three times as big, in the same painted figures as «−25 %»; it beats now and then. Nothing is drawn for a price: the
// digits are ready pictures.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { ease } from "../../design/tokens";
import { bell } from "../../fx/curves";
import { ATLAS_RES } from "../../ui/pixi/atlas";
import { smooth } from "../../ui/pixi/smooth";
import type { Acts } from "./acts";
import { long } from "./digits";
import { middle, part, spr } from "./parts";

const P = reelsLook.sale.price, Q = prizeLook.price, G = Q.glow, TEN = 10, MOST = Q.digits.most, WIDE = reelsLook.digit.wide;
const BIG = { x: Q.nowK, y: Q.nowK };

const stars = new Map<number, Texture>();
/** The star for a place where it stands no bigger than `px` of the screen: from its big picture at once its edge is all steps. As sharp on a weak phone. */
export function star(px: number, x: number, k: number): Sprite {
  let t = stars.get(px);
  if (!t) {
    const [w, h] = reelsLook.size.rl_star!, fine = (px * 2) / ATLAS_RES, p = smooth("rl_star", fine, fine); // not-look: two dots of the picture a px at every level
    stars.set(px, (t = new Texture({ source: p.source, frame: p.frame, orig: new Rectangle(0, 0, w, h) })));
  }
  return middle(t, x, 0, k);
}

/** a price in painted digits, its star beside it */
class Gold extends Container {
  private readonly digits: Sprite[] = Array.from({ length: MOST }, () => this.addChild(spr("rl_tag_d0")));
  readonly star = this.addChild(star(Q.digits.starPx, 0, Q.digits.star));
  wide = 0;
  set(v: number): void {
    const F = Q.digits, n = long(v), star = this.star.width;
    let bare = -F.between;
    for (let i = 0, x = v; i < n; i++, x = Math.floor(x / TEN)) bare += WIDE[x % TEN] + F.between;
    const all = bare + F.gap + star;
    // from the last digit to the first, each as wide as it is drawn
    for (let i = 0, x = v, right = bare - all / 2; i < MOST; i++, x = Math.floor(x / TEN)) {
      const s = this.digits[i], d = x % TEN;
      s.visible = i < n;
      s.texture = part(`rl_tag_d${d}` as ArtName);
      s.x = right - WIDE[d] / 2;
      right -= WIDE[d] + F.between;
    }
    this.star.x = (all - star) / 2;
    this.wide = all;
    this.bare = bare;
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
  /** where the new price's middle stands */
  get middle(): number {
    return this.now.x;
  }
  /** how far to each side of it it reaches now */
  get reach(): number {
    return (this.now.bare * this.now.scale.x * this.scale.x) / 2;
  }
  /** Other chests are taken: both prices stand in their places at once, the new one with a small leap. What it costs is read all the time. */
  renew(tl: gsap.core.Timeline): void {
    const all = this.wide, { old, now, cut, glow } = this, S = Q.short;
    old.star.alpha = 0;
    cut.width = old.bare * Q.cutK;
    old.position.set((old.wide * Q.keepK - all) / 2, Q.keepY);
    old.scale.set(Q.keepK);
    old.alpha = P.keepA;
    now.x = glow.x = (all - now.wide * Q.nowK) / 2;
    now.alpha = 1;
    now.visible = true;
    glow.scale.set(G.k, G.ky);
    glow.alpha = G.a / 3; // not-look: as `strike` leaves it
    tl.fromTo(now.scale, { x: Q.nowK * S.k, y: Q.nowK * S.k }, { ...BIG, duration: S.s, ease: ease.out });
  }
  /** The full price is cut through and falls aside, small; the new one is struck in beside it. `blow`: 0 as it is cut, 1 as the new one strikes, with its place. */
  strike(tl: gsap.core.Timeline, at: number, blow: (n: 0 | 1, x: number) => void): void {
    const all = this.wide, { old, now, cut, glow } = this, x = (all - now.wide * Q.nowK) / 2, slam = at + Q.nowAt + Q.slamS, great = Math.min(Q.great, Q.room / now.wide / this.scale.x);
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
      .fromTo(now.scale, { x: Q.from, y: Q.from }, { x: great, y: great, duration: Q.slamS, ease: ease.in, immediateRender: false }, at + Q.nowAt)
      // while it is great nothing stands under it
      .to(old, { alpha: 0, duration: Q.clearS }, slam - Q.slamS - Q.clearS)
      .to(old, { alpha: P.keepA, duration: Q.nowS / 2 }, slam + Q.greatS + Q.nowS / 2)
      .add(() => blow(1, 0), slam)
      .fromTo(now.scale, { x: great * Q.wide, y: great * Q.flat }, { x: great, y: great, duration: Q.greatS, ease: ease.spring, immediateRender: false }, slam)
      .to([now, glow], { x, duration: Q.nowS, ease: ease.inOut }, slam + Q.greatS)
      .to(now.scale, { ...BIG, duration: Q.nowS, ease: ease.pop }, slam + Q.greatS)
      .fromTo(glow, { alpha: G.a }, { alpha: G.a / 3, duration: Q.greatS + Q.nowS, immediateRender: false }, slam)
      .fromTo(glow.scale, { x: G.k * great, y: G.ky * great }, { x: G.k, y: G.ky, duration: Q.greatS + Q.nowS, ease: ease.in, immediateRender: false }, slam);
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
