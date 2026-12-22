// What the discount's stage turns into once videos are bought: they fly up out of their chests, meet over the podium and become one big
// clapper in a wheel of light with how many it stands for; the podium's window shows the balance running down, the line under the podium
// what was taken from it. Built ahead with the stage, its clock is one timeline.
import { Container, type Sprite } from "pixi.js";
import { haptic } from "../../core/telegram";
import { ONE, reelsLook } from "../../design/parts/reels";
import { ease } from "../../design/tokens";
import { smooth } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import { words } from "../../i18n/reels/ru";
import type { Acts } from "./acts";
import type { Chest } from "./chest";
import { Digits, Roll } from "./digits";
import { burst, spr, word } from "./parts";
import { Sum } from "./price";

const B = reelsLook.sale.bought, SIGNS = reelsLook.digit.signs, SIGN0 = 10, D = reelsLook.digit;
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
  write(text: string, tint?: number): void {
    this.word = this.addChild(word(text, "head"));
    if (tint !== undefined) this.word.tint = tint;
  }
  /** the size of the biggest sum it will show keeps it from jumping about */
  fit(v: number): void {
    const w = this.word;
    this.sum.set(v);
    if (!w) return;
    const sum = this.sum.wide * this.sumK, all = w.wide + B.gap + sum;
    w.x = (w.wide - all) / 2;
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
  private readonly count = new Digits("rl_dw", 2);
  /** it lies with the other lights: one draw call for all of them */
  readonly flash: Sprite;
  private readonly shade: Sprite;
  private readonly roll = new Roll();
  private k = 1;
  private t = 0;
  constructor(private readonly h: { acts: Acts; sparks: Emitter }) {
    super({ label: "bought" });
    this.eventMode = this.rays.eventMode = "none";
    for (let i = 0; i < B.rays.n; i++) {
      const s = spr("rl_beam");
      s.anchor.set(0.5, 0);
      s.scale.set(B.rays.w, i % 2 ? B.rays.h : B.rays.short);
      s.rotation = (i / B.rays.n) * Math.PI * 2;
      s.tint = B.rays.tint;
      s.blendMode = "add";
      this.rays.addChild(s);
    }
    const halo = spr("rl_glow", 0, 0, B.halo.k);
    halo.tint = B.halo.tint;
    halo.alpha = B.halo.a;
    halo.blendMode = "add";
    this.rays.addChild(halo);
    this.flash = spr("rl_glow");
    this.flash.tint = B.flash.tint;
    this.flash.blendMode = "add";
    this.count.position.set(B.count.x, B.count.y);
    const shade = spr("rl_shade", B.count.x, B.count.y, B.count.shade);
    this.prize.addChild(spr("rl_sc_video"), shade, this.count);
    this.shade = shade;
    this.addChild(this.paid, this.prize);
    this.hide();
  }
  steps(): (() => void)[] {
    return [() => this.purse.write(words.balance, B.purse.ink), () => this.paid.write(words.paid)];
  }
  /** where the videos meet, and how much smaller than laid out all of it is */
  place(x: number, y: number, k: number, foot: number): void {
    this.k = k;
    for (const c of [this.rays, this.flash]) c.position.set(x, y);
    this.prize.position.set(x, y);
    this.paid.position.set(x, foot);
  }
  hide(): void {
    this.visible = this.rays.visible = this.purse.visible = false;
    this.flash.alpha = 0;
  }

  /** The balance runs from `had` down by `price`. */
  pay(had: number, price: number): void {
    const { acts } = this.h, P = B.pay;
    this.purse.visible = true;
    this.purse.fit(had);
    this.roll.set(had);
    acts.fromTo(this.purse, { alpha: 0 }, { alpha: 1, duration: P.inS, overwrite: true });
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
    await acts.wait(U.s + M.at + M.s + (n - 1) * U.lag);
    this.write(n);
    this.visible = this.rays.visible = true;
    haptic("big");
    burst(sparks, x, y, B.bangs);
    const F = B.flash, P = B.prize, k = P.k * this.k, r = this.k;
    acts.fromTo(this.flash, { alpha: 1 }, { alpha: 0, duration: F.s, overwrite: true });
    acts.fromTo(this.flash.scale, { x: F.from, y: F.from }, { x: F.k, y: F.k, duration: F.s, ease: ease.out, overwrite: true });
    acts.fromTo(this.rays, { alpha: 0 }, { alpha: 1, duration: B.rays.inS, overwrite: true });
    acts.fromTo(this.rays.scale, { x: r * B.rays.from, y: r * B.rays.from }, { x: r, y: r, duration: B.rays.inS, ease: ease.outStrong, overwrite: true });
    acts.fromTo(this.prize, { rotation: P.turn }, { rotation: 0, duration: P.inS, ease: ease.spring, overwrite: true });
    acts.fromTo(this.prize.scale, { x: k * P.from, y: k * P.from }, { x: k, y: k, duration: P.inS, ease: ease.spring, overwrite: true });
    acts.fromTo(this.count.scale, { x: 0, y: 0 }, { ...ONE, duration: B.count.inS, delay: B.count.at, ease: ease.popStrong, overwrite: true });
    acts.fromTo(this.paid, { alpha: 0 }, { alpha: 1, duration: B.paid.inS, delay: B.paid.at, overwrite: true });
    await acts.wait(B.ready);
  }
  /** «×3»; one video needs no number */
  private write(n: number): void {
    const C = B.count, one = n < 2;
    this.shade.visible = !one;
    this.count.begin();
    [SIGN0 + SIGNS.indexOf("×"), n].forEach((g, i) => one || this.count.put(g, (i - 1 / 2) * C.step, 0, C.k, C.k, -D.h, D.h));
    this.count.end();
  }
  step(dt: number): void {
    if (this.roll.moving) {
      this.roll.step(dt);
      this.purse.sum.set(Math.round(this.roll.v));
    }
    if (!this.visible) return;
    this.t += dt;
    this.rays.rotation += dt * B.rays.w0;
    this.prize.pivot.y = B.prize.bob * Math.sin(this.t * B.prize.bobW);
  }
}
