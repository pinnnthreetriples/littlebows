// What the discount's stage turns into once videos are bought: they fly up out of their chests, meet over the podium and become one big
// clapper in a burst of light, coins falling round it, with how many it stands for; the podium's window shows the balance running down, the line under the podium
// what was taken from it. Built ahead with the stage, its clock is one timeline.
import { Container, type Sprite } from "pixi.js";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { winLook } from "../../design/parts/reelsWin";
import { ease } from "../../design/tokens";
import { clamp01, lerp, outCubic, smooth } from "../../fx/curves";
import { Emitter, fly, scaled } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import type { Acts } from "./acts";
import type { Chest } from "./chest";
import { Roll } from "./digits";
import { burst, part, spr, word } from "./parts";
import { Sum } from "./price";

const B = reelsLook.sale.bought, Y = prizeLook.joy, J = prizeLook.colors;
const even = (u: number): number => smooth(0, 1, u);

/** a word and a sum in stars beside it, their middle at 0 */
class Line extends Container {
  readonly sum: Sum;
  private word: ReturnType<typeof word> | null = null;
  constructor(most: number, private readonly sumK: number, private readonly room: number) {
    super({ label: "line" });
    this.sum = new Sum(most);
    this.sum.scale.set(sumK);
    this.addChild(this.sum);
  }
  write(text: string): void {
    this.word = this.addChild(word(text, "head", undefined, B.word));
    this.word.scale.set(B.word);
  }
  /** the size of the biggest sum it will show keeps it from jumping about */
  fit(v: number): void {
    const w = this.word;
    this.sum.set(v);
    if (!w) return;
    const sum = this.sum.wide * this.sumK, wide = w.wide * B.word, all = wide + B.gap + sum;
    w.x = (wide - all) / 2;
    this.sum.x = (all - sum) / 2;
    this.scale.set(Math.min(1, this.room / all));
  }
}

export class Bought extends Container {
  /** behind the podium: the wheel of light */
  readonly rays = new Container({ label: "rays" });
  /** in the podium's window */
  readonly purse = new Line(B.purse.most, B.purse.k, B.purse.room);
  private readonly paid = new Line(B.paid.most, B.paid.k, B.paid.room);
  private readonly prize = new Container({ label: "prize" });
  private readonly count = new Container({ label: "count" });
  private readonly figure = spr("rl_tag_d3");
  private readonly halo: Sprite;
  private readonly star = spr("rl_vd_burst");
  private readonly fan = spr("rl_bw_rays");
  /** they lie with the other lights: one draw call for all of them */
  readonly flash: Sprite;
  readonly hoop = spr("rl_bw_hoop");
  /** s since the videos met */
  private since = Infinity;
  private drop = 0;
  /** the falling coins: behind the podium, the prize and all that is read */
  readonly fall = new Emitter();
  private readonly shade: Sprite;
  private readonly roll = new Roll();
  private k = 1;
  /** there is no room for the line and the buttons at once */
  private tight = false;
  private t = 0;
  constructor(private readonly h: { acts: Acts; sparks: Emitter; coins: Emitter; lamps: (k: number) => void }, private readonly press: (y: number) => void) {
    super({ label: "bought" });
    this.eventMode = this.rays.eventMode = "none";
    this.halo = spr("rl_glow", 0, 0, B.halo.k);
    this.halo.tint = B.halo.tint;
    this.halo.alpha = B.halo.a;
    this.star.tint = Y.rays.tint;
    this.fan.tint = J.gold;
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
    this.prize.addChild(spr("rl_sc_video"), shade, this.count);
    this.shade = shade;
    this.addChild(this.paid, this.prize);
    this.hide();
  }
  steps(): (() => void)[] {
    return [() => this.purse.write(words.balance), () => this.paid.write(words.paid)];
  }
  /** where the videos meet, and how much smaller than laid out all of it is; `foot`: the line under the podium; `free`: the buttons begin there */
  place(x: number, y: number, k: number, foot: number, free: number): void {
    this.k = k;
    this.tight = foot > free;
    for (const c of [this.rays, this.flash, this.hoop]) c.position.set(x, y);
    this.prize.position.set(x, y);
    this.paid.position.set(x, foot);
  }
  /** `glow`: the light of the last blow may go out by itself */
  hide(glow = false): void {
    this.visible = this.rays.visible = this.purse.visible = false;
    if (!glow) this.flash.alpha = 0;
    this.hoop.visible = false;
    this.since = Infinity;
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
  /** a coin of the fountain, or one that falls from above */
  private coin(x: number, y: number, vx: number, vy: number, rain: boolean, behind = rain): void {
    const C = winLook.coin, R = Y.rain.coins, a = Math.random(), b = Math.random();
    (behind ? this.fall : this.h.coins).add({ art: "fx_coin", x, y, vx, vy, g: rain ? R.g : C.g, drag: C.drag, size: rain ? lerp(R.size, R.sizeMax, a * b) : lerp(C.size, C.sizeMax, a), life: rain ? R.life : C.life, fade: C.fade, vf: lerp(C.flip, C.flipMax, b), vr: 0 });
  }
  /** coins thrown up out of a place; `behind`: nothing that is read is under them */
  fountain(x: number, y: number, n: number, behind = false): void {
    const C = winLook.coin;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const a = -Math.PI / 2 + (Math.random() * 2 - 1) * C.spread, v = lerp(C.v, C.vMax, Math.random());
      this.coin(x, y, Math.cos(a) * v, Math.sin(a) * v, false, behind);
    }
  }

  /** The balance runs from `had` down by `price`. */
  pay(had: number, price: number): void {
    this.fall.clear();
    const { acts } = this.h, P = B.pay;
    this.purse.visible = true;
    this.purse.fit(had);
    this.roll.set(had);
    acts.fromTo(this.purse, { alpha: 0 }, { alpha: 1, duration: P.inS, delay: P.inAt, overwrite: true });
    acts.call(P.at, () => void this.roll.go(had - price, P.s, even).then(() => {
      haptic("land");
      this.purse.fit(had - price);
      acts.fromTo(this.purse.sum.scale, { x: B.purse.k * P.pop, y: B.purse.k * P.pop }, { x: B.purse.k, y: B.purse.k, duration: P.popS, ease: ease.popStrong, overwrite: true });
    }));
    this.paid.fit(price);
  }
  /** The videos of these chests rise in a row, come together and are one; resolves when it stands. */
  async join(from: readonly Chest[]): Promise<void> {
    const { acts, sparks } = this.h, { x, y } = this.prize, U = B.up, M = B.merge, n = from.length;
    from.forEach((c, i) => c.fly({ x: x + (i - (n - 1) / 2) * U.dx * this.k, y: y + U.dy * this.k }, { x, y }, this.k, i * U.lag));
    // the light they fly into: it is there before the first comes, each that falls into it strikes sparks
    const C = Y.core, { flash } = this, last = M.s + (n - 1) * U.lag;
    acts.fromTo(flash, { alpha: 0 }, { alpha: 1, duration: M.s, delay: U.s, ease: ease.out, overwrite: true });
    acts.fromTo(flash.scale, { x: C.from, y: C.from }, { x: C.k, y: C.k, duration: M.at + last, delay: U.s, ease: ease.in, overwrite: true });
    for (let i = 0; i < n - 1; i++) acts.call(U.s + M.at + M.s + i * U.lag, () => {
      haptic("tick");
      fly(sparks, winLook.streak, x, y, C.streaks);
    });
    await acts.wait(U.s + M.at + M.s + (n - 1) * U.lag);
    this.write(n);
    this.visible = this.rays.visible = true;
    haptic("big");
    burst(sparks, x, y, B.bangs);
    fly(sparks, winLook.streak, x, y, Y.meet.streaks);
    this.fountain(x, y, Y.meet.coins, true);
    this.h.lamps(1);
    this.since = this.drop = 0;
    const F = B.flash, P = B.prize, k = P.k * this.k, r = this.k;
    acts.fromTo(this.flash, { alpha: 1 }, { alpha: 0, duration: F.s, overwrite: true });
    acts.fromTo(this.flash.scale, { x: F.from, y: F.from }, { x: F.k, y: F.k, duration: F.s, ease: ease.out, overwrite: true });
    acts.fromTo(this.rays, { alpha: 0 }, { alpha: 1, duration: B.rays.inS, overwrite: true });
    acts.fromTo(this.rays.scale, { x: r * B.rays.from, y: r * B.rays.from }, { x: r, y: r, duration: B.rays.inS, ease: ease.outStrong, overwrite: true });
    acts.fromTo(this.prize, { rotation: P.turn }, { rotation: 0, duration: P.inS, ease: ease.spring, overwrite: true });
    acts.fromTo(this.prize.scale, { x: k * P.from, y: k * P.from }, { x: k, y: k, duration: P.inS, ease: ease.spring, overwrite: true });
    if (n > 1) this.slam();
    Y.wells.at.forEach((s) => acts.call(s, () => this.wells()));
    acts.fromTo(this.paid, { alpha: 0 }, { alpha: 1, duration: B.paid.inS, delay: B.paid.at, overwrite: true });
    await acts.wait(B.ready);
  }
  /** the buttons come: on a short field what was paid gives them its place */
  yield(): void {
    if (this.tight) this.h.acts.to(this.paid, { alpha: 0, duration: B.paid.inS, overwrite: true });
  }
  /** «×3» comes down on the clapper with a blow of its own */
  private slam(): void {
    const { acts, sparks } = this.h, C = B.count, { count, prize } = this, k = C.k;
    count.alpha = 0;
    acts.line({ delay: C.at }).set(count, { alpha: 1 })
      .fromTo(count.scale, { x: k * C.from, y: k * C.from }, { x: k, y: k, duration: C.inS, ease: ease.in })
      .add(() => {
        const x = prize.x + C.x * prize.scale.x, y = prize.y + C.y * prize.scale.y;
        haptic("big");
        fly(sparks, winLook.streak, x, y, Y.slam.streaks);
        burst(sparks, x, y, reelsLook.sale.bangs);
        this.press(Y.slam.press);
        this.h.lamps(1);
        this.since = 0;
      })
      .fromTo(count.scale, { x: k / C.squash, y: k * C.squash }, { x: k, y: k, duration: C.restS, ease: ease.spring, immediateRender: false });
  }
  /** coins are thrown up from both ends of the podium */
  private wells(): void {
    const W = Y.wells;
    if (!this.visible) return;
    haptic("tick");
    for (let i = -1; i < 2; i += 2) {
      const x = this.prize.x + i * W.x * this.k, y = this.prize.y + W.y * this.k;
      this.fountain(x, y, W.coins, true);
      fly(this.h.sparks, winLook.streak, x, y, W.streaks);
    }
  }
  /** «×3»; one video needs no number */
  private write(n: number): void {
    this.shade.visible = this.count.visible = n > 1;
    this.figure.texture = part(`rl_tag_d${n}` as ArtName);
  }
  step(dt: number): void {
    if (this.roll.moving) {
      this.roll.step(dt);
      this.purse.sum.set(Math.round(this.roll.v));
    }
    if (!this.visible) return;
    this.t += dt;
    const R = Y.rays, K = Y.hoops, { star, fan, hoop } = this, u = (this.since += dt) / K.s;
    star.rotation += dt * R.turn;
    fan.rotation += dt * R.turn2;
    star.scale.set(R.k * (1 + R.pop * Math.exp(-this.since * R.popOut)) * (1 + R.breath * Math.sin(this.t * R.hz)));
    fan.scale.set(R.k2 * (1 - R.breath * Math.sin(this.t * R.hz)));
    star.alpha = R.a2;
    fan.alpha = R.a;
    hoop.visible = u < 1;
    if (hoop.visible) {
      hoop.scale.set(lerp(K.from, K.to, outCubic(u)));
      hoop.alpha = K.a * (1 - clamp01(u)) ** 2;
    }
    this.rain(dt);
    this.prize.pivot.y = B.prize.bob * Math.sin(this.t * B.prize.bobW);
  }
  private rain(dt: number): void {
    const R = Y.rain;
    this.drop -= dt;
    if (this.since > R.s || this.drop > 0) return;
    this.drop = R.every;
    this.coin(Math.random() * reelsLook.stage.w, -R.coins.sizeMax, (Math.random() - 0.5) * R.coins.v, R.coins.v, true);
  }
}
