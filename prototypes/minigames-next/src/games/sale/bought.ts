// What the discount's stage turns into once videos are bought: they fly up out of their chests, meet over the podium and become one big
// clapper in a burst of light: its arm snaps, how many it stands for strikes on it, and while it is there it claps again and again; the capsule
// under the podium counts down the attempts that are left. Built ahead with the stage, its clock is one timeline.
import { Container, type Sprite } from "pixi.js";
import { accent, award } from "../../core/sound";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { winLook } from "../../design/parts/reelsWin";
import { ease } from "../../design/tokens";
import { bell, clamp01, lerp, outCubic } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import { t as tr } from "../../services/i18n";
import type { Acts } from "../reels/acts";
import type { Chest } from "./chest";
import { Tries } from "./line";
import { burst, part, spr } from "../reels/parts";

const B = reelsLook.sale.bought, Y = prizeLook.joy, J = prizeLook.colors, K = Y.clap;
/** s in which the videos rise and fall together; one alone is quicker */
const MANY = { up: B.up.s, merge: B.merge.s }, SINGLE = { up: B.one.up, merge: B.one.merge };
const pace = (n: number): { up: number; merge: number } => (n > 1 ? MANY : SINGLE);

export class Bought extends Container {
  /** behind the podium: the wheel of light */
  readonly rays = new Container({ label: "rays" });
  /** in the capsule: the attempts that are left */
  readonly purse: Tries;
  private readonly prize = new Container({ label: "prize" });
  private readonly count = new Container({ label: "count" });
  private readonly arm = spr("rl_sc_varm", K.x, K.y);
  private readonly figure = spr("rl_tag_d3");
  private readonly halo: Sprite;
  private readonly star = spr("rl_vd_burst");
  private readonly fan = spr("rl_bw_rays");
  /** they lie with the other lights: one draw call for all of them */
  readonly flash: Sprite;
  readonly hoop = spr("rl_bw_hoop");
  /** s since the last blow, how hard it was; s since the arm began to snap (below 0: until then), its first snap is still to come */
  private since = Infinity;
  private power = 1;
  private clap = 0;
  private fresh = true;
  /** s since the videos met */
  private stood = Infinity;
  /** all of the clapper: it gives under a blow */
  private readonly body = new Container();
  private readonly shade: Sprite;
  private k = 1;
  /** the middle of the row the videos stand in before they meet */
  private row = 0;
  private t = 0;
  constructor(private readonly h: { acts: Acts; sparks: Emitter; lamps: (k: number) => void }, private readonly press: (y: number) => void, private readonly wave: (k: number) => void, private readonly blast: () => void, onScreen: number) {
    super({ label: "bought" });
    this.purse = new Tries(tr("sale.left"), B.purse.k, B.purse.room, onScreen);
    this.eventMode = this.rays.eventMode = "none";
    this.halo = spr("rl_glow", 0, 0, B.halo.k);
    this.halo.tint = B.halo.tint;
    this.halo.alpha = B.halo.a;
    this.star.tint = Y.rays.tint;
    this.fan.tint = Y.rays.warm;
    this.rays.addChild(this.halo, this.fan, this.star);
    for (const s of this.rays.children) s.blendMode = "add";
    this.flash = spr("rl_glow");
    this.flash.tint = B.flash.tint;
    this.flash.blendMode = this.hoop.blendMode = "add";
    this.hoop.tint = J.gold;
    this.count.position.set(B.count.x, B.count.y);
    this.count.addChild(spr("rl_sl_x", -B.count.step / 2), this.figure);
    this.figure.x = B.count.step / 2;
    const shade = spr("rl_shade", B.count.x, B.count.y, B.count.shade);
    this.arm.anchor.set(K.ax, K.ay);
    this.body.addChild(this.arm, spr("rl_sc_vbody", 0, K.body), shade, this.count);
    this.prize.addChild(this.body);
    this.shade = shade;
    this.addChild(this.prize);
    this.hide();
  }
  /** where the videos meet, and how much smaller than laid out all of it is; `roof`: the sign's foot. On a short phone the row stands lower, or the sign would cover it */
  place(x: number, y: number, k: number, roof: number): void {
    const U = B.up;
    this.k = k;
    this.row = Math.max(y + U.dy * k, roof + (reelsLook.sale.look.film.size / 2) * U.k * k + U.air * k);
    y = Math.max(y, roof + (B.prize.top * B.prize.k + B.prize.air) * k);
    for (const c of [this.prize, this.rays, this.flash, this.hoop]) c.position.set(x, y);
    // what stands there already is as big as the stage is now
    if (!this.visible) return;
    for (const [c, size] of [[this.prize, B.prize.k * k], [this.rays, k]] as const) this.h.acts.to(c.scale, { x: size, y: size, duration: 0, overwrite: true });
  }
  /** `glow`: the light of the last blow may go out by itself */
  hide(glow = false): void {
    this.visible = this.rays.visible = this.purse.visible = false;
    if (!glow) this.flash.alpha = 0;
    this.hoop.visible = false;
    this.since = Infinity;
  }
  /** where the videos meet */
  get at(): { x: number; y: number } {
    return this.prize;
  }
  /** it bursts into light: the chests come back */
  away(): void {
    const { acts, sparks } = this.h, { x, y } = this.prize, F = B.flash;
    burst(sparks, x, y, B.bangs);
    fly(sparks, winLook.streak, x, y, Y.meet.streaks);
    this.hide(true);
    acts.fromTo(this.flash, { alpha: 1 }, { alpha: 0, duration: F.s, overwrite: true });
    acts.fromTo(this.flash.scale, { x: F.from, y: F.from }, { x: F.k, y: F.k, duration: F.s, ease: ease.out, overwrite: true });
  }

  /** The attempts are counted down from `had` by `price`, a step with each of the `tickets` that leap out: the first after `at` s, the next ones `every` s later. */
  pay(had: number, price: number, tickets: number, at: number, every: number): void {
    const { acts } = this.h, P = B.pay, { purse } = this;
    purse.visible = true;
    purse.set(had);
    acts.fromTo(purse, { alpha: 0 }, { alpha: 1, duration: P.inS / 2, delay: P.foldS, overwrite: true });
    acts.fromTo(purse.body.scale, { x: P.wide, y: 0 }, { ...ONE, duration: P.inS, delay: P.foldS, ease: ease.popStrong, overwrite: true });
    for (let i = 1; i <= tickets; i++) acts.call(at + (i - 1) * every, () => {
      const last = i === tickets, [k, mark] = last ? P.pop : P.tick, duration = last ? P.popS : P.tickS;
      accent(last ? "clasp" : "tally");
      haptic(last ? "land" : "tick");
      purse.set(had - Math.round((price * i) / tickets));
      acts.fromTo(purse.body.scale, { x: k, y: k }, { ...ONE, duration, ease: ease.popStrong, overwrite: true });
      purse.leap(acts, mark, duration);
    });
  }
  /** s from the first move of `n` videos to the blow */
  static meets(n: number): number {
    const { up, merge } = pace(n);
    return up + B.merge.at + merge + (n - 1) * B.up.lag;
  }
  /** The videos of these chests rise in a row, come together and are one; resolves when it stands. */
  async join(from: readonly Chest[]): Promise<void> {
    const { acts, sparks } = this.h, { x, y } = this.prize, U = B.up, M = B.merge, n = from.length, { up, merge } = pace(n);
    from.forEach((c, i) => c.fly({ x: x + (i - (n - 1) / 2) * U.dx * this.k, y: this.row }, { x, y }, this.k, i * U.lag, up, merge));
    // the light they fly into: it is there before the first comes, each that falls into it strikes sparks
    const C = Y.core, { flash } = this, last = merge + (n - 1) * U.lag, soon = n > 1 ? up : up * B.one.core;
    acts.fromTo(flash, { alpha: 0 }, { alpha: 1, duration: merge, delay: soon, ease: ease.out, overwrite: true });
    acts.fromTo(flash.scale, { x: C.from, y: C.from }, { x: C.k, y: C.k, duration: up - soon + M.at + last, delay: soon, ease: ease.in, overwrite: true });
    for (let i = 0; i < n - 1; i++) acts.call(up + M.at + merge + i * U.lag, () => {
      accent("sparkle");
      haptic("tick");
      fly(sparks, winLook.streak, x, y, C.streaks);
    });
    await acts.wait(Bought.meets(n));
    this.write(n);
    this.visible = this.rays.visible = true;
    award(0, 1);
    accent("light");
    haptic("big");
    burst(sparks, x, y, B.bangs);
    fly(sparks, winLook.streak, x, y, Y.meet.streaks);
    this.blow(1);
    this.blast();
    this.stood = 0;
    // its arm is up as it comes, and snaps
    this.clap = -K.first;
    this.fresh = true;
    const F = B.flash, P = B.prize, k = P.k * this.k, r = this.k;
    acts.fromTo(this.flash, { alpha: 1 }, { alpha: 0, duration: F.s, overwrite: true });
    acts.fromTo(this.flash.scale, { x: F.from, y: F.from }, { x: F.k, y: F.k, duration: F.s, ease: ease.out, overwrite: true });
    acts.fromTo(this.rays, { alpha: 0 }, { alpha: 1, duration: B.rays.inS, overwrite: true });
    acts.fromTo(this.rays.scale, { x: r * B.rays.from, y: r * B.rays.from }, { x: r, y: r, duration: B.rays.inS, ease: ease.outStrong, overwrite: true });
    acts.fromTo(this.prize, { rotation: P.turn }, { rotation: 0, duration: P.inS, ease: ease.spring, overwrite: true });
    acts.fromTo(this.prize.scale, { x: k * P.from, y: k * P.from }, { x: k, y: k, duration: P.inS, ease: ease.spring, overwrite: true });
    if (n > 1) this.slam();
    await acts.wait(B.ready);
  }
  /** «×3» comes down on the clapper with a blow of its own */
  private slam(): void {
    const { acts, sparks } = this.h, C = B.count, { count, prize } = this, k = C.k;
    count.alpha = 0;
    acts.line({ delay: K.first + K.snapS + C.at }).set(count, { alpha: 1 })
      .fromTo(count.scale, { x: k * C.from, y: k * C.from }, { x: k, y: k, duration: C.inS, ease: ease.inStrong })
      .add(() => {
        const x = prize.x + (this.body.x + C.x) * prize.scale.x, y = prize.y + C.y * prize.scale.y;
        accent("settle");
        haptic("big");
        fly(sparks, winLook.streak, x, y, Y.slam.streaks);
        burst(sparks, x, y, reelsLook.sale.bangs);
        this.press(Y.slam.press);
        this.blow(1);
      })
      .fromTo(count.scale, { x: k / C.squash, y: k * C.squash }, { x: k, y: k, duration: C.restS, ease: ease.spring, immediateRender: false });
  }
  /** «×3»; one video needs no number */
  private write(n: number): void {
    this.shade.visible = this.count.visible = n > 1;
    this.body.x = n > 1 ? -B.prize.aside : 0;
    this.figure.texture = part(`rl_tag_d${n}` as ArtName);
  }
  /** The arm goes up, snaps; all of it gives under the blow. The first time it is up already. */
  private snap(dt: number): void {
    const { arm, body, prize } = this, was = this.clap, t = (this.clap += dt), up = this.fresh ? 1 : outCubic((t + K.upS) / K.upS), give = K.squash * bell((t - K.snapS) / K.squashS); // not-look: all the way up
    arm.rotation = K.open * (t < 0 ? up : 1 - clamp01(t / K.snapS) ** 2);
    body.scale.set(1 + give, 1 - give); // not-look: its own size and what the blow does to it
    if (was < K.snapS && t >= K.snapS) {
      const [x, y] = K.tip, k = prize.scale.x;
      fly(this.h.sparks, winLook.streak, prize.x + (body.x + x) * k, prize.y + y * k, K.streaks);
      this.press(K.press);
      if (!this.fresh) {
        this.blow(K.power);
        this.wave(K.power);
      }
      this.fresh = false;
    }
    if (t > K.every / 2) this.clap = t - K.every; // not-look: the way to the next one begins
  }
  /** the star of light leaps, a ring runs out, the lamps blaze */
  private blow(power: number): void {
    this.since = 0;
    this.power = power;
    this.h.lamps(power);
  }
  step(dt: number): void {
    if (!this.visible) return;
    this.t += dt;
    const R = Y.rays, H = Y.hoops, { star, fan, hoop } = this, u = (this.since += dt) / H.s;
    star.rotation += dt * R.turn;
    fan.rotation += dt * R.turn2;
    star.scale.set(R.k * (1 + R.pop * this.power * Math.exp(-this.since * R.popOut)) * (1 + R.breath * Math.sin(this.t * R.hz)));
    fan.scale.set(R.k2 * (1 - R.breath * Math.sin(this.t * R.hz)));
    star.alpha = R.a2;
    fan.alpha = lerp(R.hot, R.a, clamp01(((this.stood += dt) - R.hotTill) / R.hotOut));
    hoop.visible = u < 1;
    if (hoop.visible) {
      hoop.scale.set(lerp(H.from, H.to, outCubic(u)));
      hoop.alpha = H.a * this.power * (1 - clamp01(u)) ** 2;
    }
    this.snap(dt);
    this.prize.pivot.y = B.prize.bob * Math.sin(this.t * B.prize.bobW);
  }
}
