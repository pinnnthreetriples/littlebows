// The price on the discount's stage, in attempts: the full one stands in the capsule (till.ts) with the app's ticket beside it; a blade flies through it and leaves
// it struck out, it falls aside, small; the new one is struck in beside it in a flash, great for a moment, and the ticket flips in after it. When other chests are
// taken it is counted anew with a snap. The figures are the counters' own, all ten are drawn ahead: nothing is drawn for a price.
import { Container, Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { ease } from "../../design/tokens";
import { bell } from "../../fx/curves";
import { measure, Sticker } from "../../ui/pixi/sticker";
import { strikeBar } from "../../ui/pixi/strike";
import type { Acts } from "../reels/acts";
import { long } from "../reels/digits";
import { spr } from "../reels/parts";
import { type Held, ticket } from "./till";

const Q = prizeLook.price, K = Q.ticket, B = Q.blade, PX = reelsLook.sale.px, TEN = 10, TURN = 2 * Math.PI;

/** a number in the counters' figures, its middle at 0; px of the main screen */
class Figures extends Container {
  private readonly digits: Sprite[] = Array.from({ length: Q.most }, () => this.addChild(new Sprite()));
  wide = 0;
  /** how many digits it has */
  n = 1;
  constructor(private readonly of: readonly Sticker[]) {
    super();
    for (const s of this.digits) s.anchor.set(0.5);
  }
  set(v: number): void {
    const n = (this.n = Math.min(Q.most, long(v)));
    this.wide = -Q.between;
    for (let i = 0, x = v; i < n; i++, x = Math.floor(x / TEN)) this.wide += this.of[x % TEN].textWidth + Q.between;
    // from the last digit to the first, each as wide as it is drawn
    for (let i = 0, x = v, right = this.wide / 2; i < Q.most; i++, x = Math.floor(x / TEN)) {
      const s = this.digits[i], from = this.of[x % TEN];
      s.visible = i < n;
      if (!s.visible) continue;
      s.texture = from.parts[0].texture;
      s.position.set(right - from.textWidth / 2, from.parts[0].y + Q.dy);
      right -= from.textWidth + Q.between;
    }
  }
  dye(tint: number): void {
    for (const s of this.digits) s.tint = tint;
  }
}

export class Price extends Container implements Held {
  /** all of it in px of the main screen */
  private readonly all = new Container();
  private readonly figures: Sticker[] = [];
  private readonly old = new Figures(this.figures);
  private readonly now = new Figures(this.figures);
  /** the line through the full price, for one digit, two… */
  private readonly lines: Sprite[] = [];
  /** the blade that strikes it out: it is gone at once */
  private readonly blade = spr("rl_cut");
  private readonly ticket = ticket(K.px, 0, K.k);
  /** the full one is struck out, the new one stands beside it */
  private both = false;
  private turned = 0;
  private t = 0;
  constructor() {
    super({ label: "price" });
    this.all.scale.set(PX);
    this.blade.rotation = B.turn;
    this.blade.tint = B.tint;
    this.old.dye(Q.dull);
    this.all.addChild(this.old, this.ticket, this.now, this.blade);
    this.addChild(this.all);
  }
  /** its figures and the lines that strike them out, a piece a step; `shown`: how big a px of the main screen is on the screen here */
  steps(shown: number): (() => void)[] {
    return [
      ...Array.from({ length: TEN }, (_, d) => () => void this.figures.push(new Sticker({ text: String(d), role: "num", zoom: Q.zoom, shown }))),
      ...Array.from({ length: Q.most }, (_, i) => () => {
        const bar = strikeBar((measure("0".repeat(i + 1), "num") * Q.zoom) / Q.line.k), all = new Container();
        all.scale.set(Q.line.k);
        all.addChild(bar);
        bar.y += Q.line.y;
        this.lines.push(bar);
        this.old.addChild(all);
      }),
    ];
  }
  /** units */
  get wide(): number {
    return (this.both ? this.old.wide * Q.keepK + Q.keepGap + this.now.wide : this.old.wide) * PX + (Q.gap + K.wide) * PX;
  }
  /** the ticket turns about its own middle: its back is darker */
  private get flip(): number {
    return this.turned;
  }
  private set flip(v: number) {
    const c = Math.cos(v);
    this.turned = v;
    this.ticket.scale.set(K.k * c, K.k);
    this.ticket.tint = c < 0 ? K.back : 0xffffff; // not-look: no tint
  }
  private line(share: number): void {
    this.lines.forEach((l, i) => {
      l.visible = share > 0 && i === this.old.n - 1;
      l.scale.x = share;
    });
  }
  /** where all stands: the full price alone, or both */
  private get at(): { old: number; now: number; ticket: number } {
    const w = this.wide / PX, left = -w / 2, end = w / 2 - K.wide / 2;
    return { old: left + (this.old.wide * (this.both ? Q.keepK : 1)) / 2, now: left + this.old.wide * Q.keepK + Q.keepGap + this.now.wide / 2, ticket: end };
  }
  /** the full price stands, not struck out yet */
  set(full: number, now: number): void {
    this.old.set(full);
    this.now.set(now);
    this.both = false;
    this.line(0);
    this.scale.set(1); // not-look: its own size
    this.old.position.set(this.at.old, 0);
    this.old.rotation = this.now.rotation = 0;
    this.old.scale.set(1); // not-look: its own size
    this.old.dye(0xffffff); // not-look: no tint
    this.old.alpha = this.ticket.alpha = 1;
    this.blade.alpha = 0;
    this.now.visible = false;
    this.ticket.position.set(this.at.ticket, K.y);
    this.flip = 0;
    this.t = 0;
  }
  /** both stand in their places, the old one struck out */
  private stand(): void {
    const { at, old, now } = this;
    this.line(1);
    old.dye(Q.dull);
    old.position.set(at.old, Q.keepY);
    old.scale.set(Q.keepK);
    now.position.set(at.now, 0);
    now.alpha = 1;
    now.visible = true;
    now.scale.set(1); // not-look: its own size
    this.ticket.position.set(at.ticket, K.y);
    this.t = 0;
  }
  /** Other chests are taken: both prices are counted anew at once, the figures snap in, the ticket turns once. What it costs is read all the time. */
  renew(tl: gsap.core.Timeline): void {
    const S = Q.short, k = Q.keepK;
    this.both = true;
    this.stand();
    tl.fromTo(this.now.scale, { x: S.wide, y: S.flat }, { x: 1, y: 1, duration: S.s, ease: ease.popStrong }, 0) // not-look: to its own size
      .fromTo(this.old.scale, { x: k * S.wide, y: k * S.flat }, { x: k, y: k, duration: S.s, ease: ease.popStrong }, S.lag)
      .fromTo(this, { flip: -TURN / 2 }, { flip: 0, duration: S.flipS, ease: ease.pop }, 0);
  }
  /** where the new price's middle stands, units */
  get middle(): number {
    return this.at.now * PX;
  }
  /** The full price is cut through and falls aside, small; the new one is struck in beside it, the ticket flips in. `blow`: 0 as it is cut, 1 as the new one strikes; its place, units. */
  strike(tl: gsap.core.Timeline, at: number, blow: (n: 0 | 1, x: number) => void): void {
    const { old, now, blade } = this, cut = at + B.s, aside = at + Q.asideAt, land = aside + Q.asideS, slam = at + Q.nowAt + Q.slamS, reach = this.old.wide * B.reach, x0 = old.x;
    this.both = true;
    const to = this.at;
    this.both = false;
    tl.set(blade, { alpha: 1 }, at)
      .fromTo(blade, { x: x0 - reach, y: reach * B.rise }, { x: x0 + reach, y: -reach * B.rise, duration: B.s, ease: ease.linear, immediateRender: false }, at)
      .fromTo(blade.scale, { x: 0, y: B.h }, { x: B.long, y: B.h, duration: B.s, ease: ease.out, immediateRender: false }, at)
      .add(() => {
        this.line(1);
        blow(0, x0 * PX);
      }, at + B.s / 2)
      .to(blade.scale, { y: 0, duration: B.goS, ease: ease.in }, cut)
      .set(blade, { alpha: 0 }, cut + B.goS)
      .fromTo(old, { rotation: -Q.jolt }, { rotation: 0, duration: Q.asideAt - B.s, ease: ease.spring, immediateRender: false }, cut)
      // the ticket turns away: it comes with the new one
      .to(this, { flip: TURN / 4, duration: K.outS, ease: ease.in }, aside - K.outS)
      .set(this.ticket, { alpha: 0 }, aside)
      .add(() => {
        this.both = true;
        old.dye(Q.dull);
      }, aside)
      // it hops up, falls to its side and bounces there
      .to(old, { x: to.old, duration: Q.asideS, ease: ease.out }, aside)
      .to(old, { y: -Q.hop, duration: Q.asideS / 3, ease: ease.out }, aside)
      .to(old, { y: Q.keepY, duration: (Q.asideS * 2) / 3, ease: ease.in }, aside + Q.asideS / 3)
      .to(old, { rotation: -Q.tilt, duration: Q.asideS / 2, ease: ease.out }, aside)
      .to(old, { rotation: 0, duration: Q.asideS / 2, ease: ease.in }, aside + Q.asideS / 2)
      .to(old.scale, { x: Q.keepK, y: Q.keepK, duration: Q.asideS, ease: ease.out }, aside)
      .fromTo(old.scale, { x: Q.keepK * Q.wide, y: Q.keepK * Q.flat }, { x: Q.keepK, y: Q.keepK, duration: Q.restS, ease: ease.spring, immediateRender: false }, land)
      // the new one comes down great, before the capsule, and settles in it
      .add(() => {
        now.position.set(to.now, 0);
        now.visible = true;
        this.t = 0;
      }, at + Q.nowAt)
      .fromTo(now, { alpha: 0 }, { alpha: 1, duration: Q.slamS / 3, immediateRender: false }, at + Q.nowAt)
      .fromTo(now, { rotation: Q.tilt }, { rotation: 0, duration: Q.slamS, ease: ease.in, immediateRender: false }, at + Q.nowAt)
      .fromTo(now.scale, { x: Q.from, y: Q.from }, { x: Q.great, y: Q.great, duration: Q.slamS, ease: ease.in, immediateRender: false }, at + Q.nowAt)
      .add(() => blow(1, to.now * PX), slam)
      .fromTo(now.scale, { x: Q.great * Q.wide, y: Q.great * Q.flat }, { x: Q.great, y: Q.great, duration: Q.greatS, ease: ease.popStrong, immediateRender: false }, slam)
      .to(now.scale, { x: 1, y: 1, duration: Q.nowS, ease: ease.pop }, slam + Q.greatS) // not-look: to its own size
      // the blow throws the ticket in: it turns over and over in the air and falls flat into its place
      .set(this.ticket, { alpha: 1, x: to.ticket }, slam)
      .fromTo(this, { flip: -TURN * K.turns }, { flip: 0, duration: K.inS, ease: ease.outStrong, immediateRender: false }, slam)
      .fromTo(this.ticket, { y: K.y - K.fly }, { y: K.y, duration: K.inS, ease: ease.bounce, immediateRender: false }, slam);
  }
  /** the new price beats now and then, its ticket rocks */
  step(dt: number): void {
    if (!this.visible || !this.now.visible) return;
    this.t += dt;
    const P = Q.pulse, u = (this.t % P.every) / P.s;
    if (this.t > P.first && u < 1.5) this.now.scale.set(1 + P.k * bell(u)); // not-look: past the end, so that it comes to rest
    this.ticket.rotation = K.rock * Math.sin(this.t * K.hz);
  }
  /** the discount is gone: the full price is back */
  back(acts: Acts): void {
    this.both = this.now.visible = false;
    this.line(0);
    this.blade.alpha = this.old.rotation = 0;
    this.old.dye(0xffffff); // not-look: no tint
    this.old.position.set(this.at.old, 0);
    this.ticket.position.set(this.at.ticket, K.y);
    this.ticket.alpha = 1;
    this.flip = 0;
    acts.fromTo(this.old.scale, { x: 1, y: 0 }, { x: 1, y: 1, duration: Q.backS, ease: ease.popStrong }); // not-look: up to its own size
  }
  override destroy(options?: Parameters<Container["destroy"]>[0]): void {
    for (const f of this.figures) f.destroy();
    super.destroy(options);
  }
}
