// A big win: the screen is its own. A dark veil over the reels, turning rays, the sum in big digits that climbs from step to step, and at each
// step a new title slams in with a flash and salvos of stars from the sides. Built once, ahead; every move is a function of its time.
import { Container, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../core/telegram";
import { reelsLook } from "../../design/parts/reels";
import { clamp01, lerp, outBack, smooth } from "../../fx/curves";
import { Emitter, scaled } from "../../fx/particles";
import { rays } from "../../fx/textures";
import { words } from "../../i18n/reels/ru";
import type { Acts } from "./acts";
import { long } from "./digits";
import { burst, middle, spr, word } from "./parts";

const B = reelsLook.big, D = B.digit, W = reelsLook.stage.w, TEN = 10;
type Word = ReturnType<typeof word>;
export interface BigHost { acts: Acts; sparks: Emitter; shake: (y: number, s: number) => void; tap: () => void; value: (v: number) => void }

export class Big extends Container {
  private readonly veil: Sprite = middle(Texture.WHITE);
  private readonly fan: Sprite;
  private readonly light: Sprite;
  private readonly flash: Sprite = middle(Texture.WHITE);
  private readonly stars = new Emitter();
  private readonly heart = new Container({ label: "heart" });
  private readonly titles: Word[] = [];
  private readonly glyphs: Word[] = [];
  private readonly digits: Sprite[] = [];
  private readonly star: Sprite;
  private sum = 0;
  private shown = -1;
  private tier = 0;
  private last = 0;
  private t = 0;
  private since = 0;
  private counting = false;
  private tall = 0;
  private done: (() => void) | null = null;
  constructor(private readonly h: BigHost) {
    super({ label: "big" });
    this.veil.tint = B.veil;
    this.veil.alpha = B.veilA;
    this.fan = middle(rays("reels", "gold7", 1));
    this.fan.setSize(B.rays.r * 2);
    this.fan.alpha = B.rays.a;
    this.light = spr("rl_glow", 0, 0, B.light.k);
    this.light.tint = B.light.tint;
    this.light.alpha = B.light.a;
    this.flash.tint = B.flash.tint;
    this.flash.blendMode = "add";
    this.star = spr("rl_star", 0, 0, D.star);
    this.heart.addChild(this.star);
    this.addChild(this.veil, this.fan, this.light, this.stars, this.heart, this.flash);
    this.eventMode = "static";
    this.on("pointertap", h.tap);
    this.visible = false;
  }
  /** its letters, made ahead one a step */
  steps(): (() => void)[] {
    return [
      ...Array.from({ length: TEN }, (_, i) => () => void (this.glyphs[i] = word(String(i), "win", undefined, D.k))),
      () => {
        for (let i = 0; i < D.most; i++) {
          const s = middle(Texture.EMPTY);
          this.digits.push(s);
          this.heart.addChild(s);
        }
      },
      ...words.big.map((text, i) => () => {
        const w = word(text, "win", B.title.w / B.title.k, B.title.k);
        this.titles[i] = w;
        w.visible = false;
        this.addChildAt(w, this.getChildIndex(this.flash));
      }),
    ];
  }
  place(top: number, bottom: number): void {
    const y = (top + bottom) / 2, up = reelsLook.paper.above;
    this.position.set(W / 2, y);
    this.tall = bottom - top;
    for (const s of [this.veil, this.flash]) {
      s.setSize(W, this.tall + 2 * up);
      s.y = 0;
    }
    this.heart.y = D.y;
  }
  /** where the sum stands, the stage's units */
  get at(): { x: number; y: number } {
    return { x: this.x, y: this.y + D.y };
  }
  /** Counts to `sum`, step by step. Resolves when it stands; then `away`. */
  show(sum: number): Promise<void> {
    this.sum = sum;
    this.last = 0;
    while (B.tiers[this.last + 1] <= sum) this.last++;
    this.tier = -1;
    this.t = 0;
    this.shown = -1;
    this.counting = true;
    this.visible = true;
    this.h.acts.fromTo(this, { alpha: 0 }, { alpha: 1, duration: B.inS, overwrite: true });
    this.enter(0);
    return new Promise((done) => (this.done = done));
  }
  hurry(): void {
    if (this.counting) this.t = this.whole;
  }
  async away(): Promise<void> {
    await this.h.acts.end(this.h.acts.to(this, { alpha: 0, duration: B.outS, overwrite: true }));
    this.visible = false;
  }
  private get whole(): number {
    return Math.max(1, this.last) * (B.stepS + B.pauseS) - B.pauseS;
  }
  /** what stands on the drums at the moment `t`: from step to step, a breath on each */
  private value(t: number): number {
    if (t >= this.whole) return this.sum;
    const each = B.stepS + B.pauseS, i = Math.floor(t / each), from = i ? B.tiers[i] : 0, to = i + 1 >= this.last ? this.sum : B.tiers[i + 1];
    return lerp(from, to, smooth(0, 1, (t - i * each) / B.stepS));
  }
  /** a new title slams in */
  private enter(i: number): void {
    if (i === this.tier) return;
    this.tier = i;
    this.since = 0;
    this.titles.forEach((w, k) => (w.visible = k === i));
    haptic("big");
    this.h.shake(B.shake.y, B.shake.s);
    burst(this.h.sparks, this.x, this.y + B.title.y, B.bangs, B.title.w);
    this.salvo();
  }
  private salvo(): void {
    const S = B.salvo;
    for (let i = 0, n = scaled(S.n) * (1 + this.tier); i < n; i++) {
      const side = i % 2 ? 1 : -1;
      this.stars.add({
        art: "rl_star", x: side * (W / 2 + S.side), y: this.tall / 2 - S.up * Math.random(), vx: -side * S.vx * (0.3 + Math.random()), vy: -S.vy * (0.5 + Math.random() / 2), g: S.g, // not-look: shares of the look's speeds
        size: S.k * (0.5 + Math.random()), vf: TEN * (1 + Math.random()), life: S.life, delay: Math.random() / 4,
      });
    }
  }
  step(dt: number): void {
    if (!this.visible) return;
    this.since += dt;
    this.stars.step(dt * 1000);
    this.fan.rotation += dt * B.rays.turn;
    const S = B.slam, w = this.titles[this.tier], F = B.flash;
    if (w) {
      w.y = B.title.y;
      w.alpha = clamp01(this.since / S.fadeS);
      w.scale.set(B.title.k * lerp(S.from, 1, outBack(this.since / S.s, S.over)));
    }
    this.flash.alpha = F.a * clamp01(1 - this.since / F.s);
    this.flash.visible = this.flash.alpha > 0;
    const kick = clamp01(1 - this.since / B.kickS);
    this.heart.scale.set(this.wide * (1 + B.kick * kick * kick + B.beat * Math.sin(this.t * B.beatHz)));
    this.t += dt;
    if (!this.counting) return;
    const v = Math.floor(this.value(this.t));
    if (v !== this.shown) this.write(v);
    let i = this.tier;
    while (i < this.last && v >= B.tiers[i + 1]) i++;
    this.enter(i);
    if (this.t < this.whole) return;
    this.counting = false;
    this.done?.();
    this.done = null;
  }
  private wide = 1;
  /** the digits and the star side by side, their middle in the middle; they shrink only when they would not fit */
  private write(v: number): void {
    this.shown = v;
    this.h.value(v);
    const n = long(v), starW = this.star.width;
    let all = D.starGap + starW, x = v;
    for (let i = 0; i < D.most; i++) {
      const s = this.digits[i];
      s.visible = i < n;
      if (i >= n) continue;
      const g = this.glyphs[x % TEN], pic = g.label2.parts[0];
      x = Math.floor(x / TEN);
      s.texture = pic.texture;
      s.scale.set(reelsLook.stage.bake * D.k);
      all += g.wide * D.k + D.gap;
    }
    let right = all / 2;
    this.star.x = right - starW / 2;
    right -= starW + D.starGap;
    x = v;
    for (let i = 0; i < n && i < D.most; i++) {
      const wide = this.glyphs[x % TEN].wide * D.k + D.gap;
      this.digits[i].x = right - wide / 2;
      right -= wide;
      x = Math.floor(x / TEN);
    }
    this.wide = Math.min(1, B.title.w / all);
  }
  override destroy(): void {
    for (const g of this.glyphs) g.destroy({ children: true });
    super.destroy({ children: true });
  }
}
