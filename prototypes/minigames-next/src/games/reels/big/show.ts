// A big win: the reels are drawn into a point of light, it bursts, a title is thrown in and the sum runs up on a gold plate under a rain of
// coins. At each step of the sum the title breaks and a bigger one strikes, with more light and more coins; the last one is crowned. Then
// it all gathers into the point the won stars fly from, and the reels come back. Built ahead; every move is a function of its time.
import { Container, Rectangle } from "pixi.js";
import { haptic } from "../../../core/telegram";
import { ONE, reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { clamp01, inCubic, lerp, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { type Emitter, fly, scaled } from "../../../fx/particles";
import { spr } from "../parts";
import type { Cell } from "../reel";
import { Coins } from "./coins";
import { Light } from "./light";
import { Sum } from "./sum";
import { Title } from "./title";

const B = bigLook, K = B.course, S = B.suck, H = B.blow, X = B.crown, W = reelsLook.stage.w;
type Act = "none" | "suck" | "count" | "stand" | "gather" | "stood" | "back";
export interface BigHost {
  sparks: Emitter; tap: () => void; value: (v: number) => void;
  /** the reels under it: all of them, their symbols, the lights and the frames of the winning places, how near the eye is */
  field: Container; cells: () => readonly Cell[]; marks: readonly Container[]; camera: (k: number, x: number, y: number) => void;
}
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

export class Big extends Container {
  /** the lights over it, in the layer of all the lights; the coins that fly over the whole machine */
  readonly over = new Container({ label: "bigOver" });
  readonly near: Container;
  private light!: Light;
  private sum!: Sum;
  private readonly coins: Coins;
  private readonly titles: Title[] = [];
  private readonly crown = spr("rl_bw_crown");
  /** what jolts under a blow, and its lights */
  private readonly heart = new Container({ label: "bigHeart" });
  private readonly shine = new Container({ label: "bigShine" });
  private act: Act = "none";
  private cells: readonly Cell[] = [];
  private total = 0;
  private last = 0;
  private tier = -1;
  /** s in this act; of the count; since the last title was thrown, struck; since the last blow; the crown */
  private t = 0;
  private n = 0;
  private thrown = -1;
  private jolt = -1;
  private crowned = -1;
  private power = 0;
  /** the first title has struck; how dark it is */
  private struck = false;
  private gloom = 0;
  private clock = 0;
  /** what comes by the time */
  private readonly owed = { dust: 0, fire: 0, glint: 0, suck: 0 };
  private low = 0;
  private done: (() => void) | null = null;
  constructor(private readonly h: BigHost) {
    super({ label: "big" });
    this.coins = new Coins();
    this.near = this.coins.front;
    this.over.eventMode = "none";
    this.eventMode = "static";
    this.on("pointertap", h.tap);
    this.crown.visible = this.visible = this.over.visible = this.near.visible = false;
  }
  /** what it is made of, a piece a step */
  steps(): (() => void)[] {
    return [
      () => {
        const l = (this.light = new Light());
        this.heart.addChild(l.wheel, this.coins.back);
        this.addChild(l.dark, l.rays, this.heart);
      },
      () => {
        const s = (this.sum = new Sum());
        this.heart.addChild(s.body);
        this.shine.addChild(s.shine);
      },
      ...B.titles.map((_, i) => () => {
        const w = (this.titles[i] = new Title(i));
        this.heart.addChild(w.body);
        this.shine.addChild(w.shine);
      }),
      () => {
        this.heart.addChild(this.crown);
        this.over.addChild(this.shine, this.light.over);
      },
    ];
  }
  place(top: number, bottom: number): void {
    const tall = bottom - top;
    this.position.set(W / 2, (top + bottom) / 2);
    this.over.position.copyFrom(this.position);
    this.near.position.copyFrom(this.position);
    this.hitArea = new Rectangle(-W / 2, -tall / 2, W, tall);
    this.low = Math.max(0, (tall - B.fit.tall) * B.fit.low);
    this.light.place(tall);
    this.coins.half = tall / 2;
  }
  /** where the sum stands, the stage's units */
  get at(): { x: number; y: number } {
    return { x: this.x, y: this.y + this.low + B.plate.y };
  }
  /** Counts to `sum`, step by step. Resolves when it has stood and gathered into the point `at`; then `away`. */
  show(sum: number): Promise<void> {
    this.total = sum;
    this.last = 0;
    while (B.tiers[this.last + 1] <= sum) this.last++;
    this.tier = this.thrown = this.jolt = this.crowned = -1;
    this.n = -K.wait;
    this.power = this.gloom = 0;
    this.struck = false;
    this.cells = this.h.cells();
    this.coins.clear();
    this.light.open();
    this.light.step(0, 0, 0, 0);
    this.visible = this.over.visible = this.near.visible = true;
    this.go("suck");
    haptic("win");
    return new Promise((done) => (this.done = done));
  }
  /** A tap: at once to the whole sum; when it stands already, on. Says whether it stood. */
  hurry(): boolean {
    if (this.act === "suck") this.t = K.suck;
    if (this.act === "suck" || this.act === "count") this.n = Math.max(this.n, this.whole);
    if (this.act !== "stand") return false;
    this.t = K.stand;
    return true;
  }
  /** the reels come back */
  away(): Promise<void> {
    this.go("back");
    return new Promise((done) => (this.done = done));
  }
  private go(act: Act): void {
    this.act = act;
    this.t = 0;
  }
  private finish(): void {
    const { done } = this;
    this.done = null;
    done?.();
  }
  private get whole(): number {
    return Math.max(1, this.last) * (K.count + K.breath) - K.breath;
  }
  /** what stands on the plate at the moment `n` of the count: from step to step, a breath on each */
  private value(n: number): number {
    if (n >= this.whole) return this.total;
    const each = K.count + K.breath, i = Math.max(0, Math.floor(n / each)), from = i ? B.tiers[i] : 0, to = i + 1 >= this.last ? this.total : B.tiers[i + 1];
    return lerp(from, to, smooth(0, 1, (n - i * each) / K.count));
  }
  /** how near the next step is, 0..1 */
  private get heat(): number {
    return this.act === "count" && this.n > 0 ? inCubic(clamp01((this.n % (K.count + K.breath)) / K.count)) : 0;
  }

  // ---- blows ----
  /** the title of the step `i` is thrown in, the one before it breaks as it comes down on it */
  private raise(i: number): void {
    if (i === this.tier) return;
    this.tier = i;
    this.thrown = 0;
    this.titles[i].throwIn();
  }
  private strike(): void {
    const { tier, sum, light, coins } = this, y = B.title.y;
    this.thrown = -1;
    light.bang(tier, this.low + y / 2);
    if (!this.struck) sum.open();
    this.struck = true;
    sum.press();
    this.shock(1);
    fly(this.h.sparks, B.streak, this.x, this.y + this.low + y / 2, H.streaks[tier]);
    coins.burst(0, this.low, H.coins[tier]);
    haptic("big");
    if (this.act === "stand") {
      sum.land();
      this.crowned = -X.at;
    }
  }
  private shock(k: number): void {
    this.jolt = 0;
    this.power = k;
  }
  /** a whole hundred */
  private tick(): void {
    haptic("tick");
    this.light.swell(H.camera.k * 4);
    const { x, y } = this.at;
    fly(this.h.sparks, B.streak, x, y, B.hundred.streaks);
    this.coins.burst(0, this.low + B.plate.y, B.hundred.coins, true);
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.act === "none") return;
    this.t += dt;
    this.clock += dt;
    if (this.act === "suck") this.draw(dt);
    else if (this.act === "count") this.count(dt);
    else if (this.act === "stand" && this.t >= K.stand) {
      this.go("gather");
      this.pull();
    } else if (this.act === "gather" && this.t >= K.gather) this.land();
    else if (this.act === "back" && this.give()) return;
    if (this.thrown >= 0) {
      this.thrown += dt;
      if (this.thrown >= K.part) for (let i = 0; i < this.tier; i++) this.titles[i].break();
      if (this.thrown >= K.hit) this.strike();
    }
    const { act } = this, tier = Math.max(0, this.tier), out = act === "gather" ? this.closing : act === "stood" || act === "back" ? 1 : 0;
    const to = act === "suck" ? smooth(0, 1, (this.t - B.velvet.lag) / B.velvet.inS) : act === "back" ? 1 - smooth(0, 1, this.t / K.away) : 1;
    // a tap that cuts the way in short does not make it jump
    const dark = (this.gloom = Math.min(to, this.gloom + dt / B.velvet.leastS));
    this.light.step(dt, dark, this.charge, out);
    this.sum.step(dt, tier, this.heat, out);
    for (let i = 0; i < this.titles.length; i++) this.titles[i].step(dt, out, B.plate.y);
    this.crowning(dt, out);
    this.coins.step(dt, act === "gather" ? Math.max(0, out) : 0, 0, this.low + B.plate.y);
    if (act === "count" || act === "stand") this.alive(dt, tier);
    this.lens(dt, tier, out);
    // the reels rest while they are not seen
    this.h.field.visible = dark < 1;
  }
  /** how much light the point has drawn in: it waits for the first title to strike */
  private get charge(): number {
    return this.act === "suck" ? clamp01(this.t / K.suck) : this.act !== "back" && !this.struck ? 1 : 0;
  }
  /** it gathers: a breath out first, then in */
  private get closing(): number {
    const u = clamp01(this.t / K.gather), c = B.gather.back;
    return u * u * ((c + 1) * u - c);
  }
  /** the reels are drawn into the point */
  private draw(dt: number): void {
    const u = clamp01(this.t / K.suck), { owed } = this;
    this.bend(u);
    owed.suck += dt * 60 * u;
    for (; owed.suck >= 1; owed.suck--)
      for (let i = 0, n = scaled(S.streaks); i < n; i++) {
        const a = Math.random() * TAU, v = S.from / S.life;
        this.h.sparks.add({ art: "rl_fm_streak", x: this.x + Math.cos(a) * S.from, y: this.y + B.light.y + Math.sin(a) * S.from, vx: -Math.cos(a) * v, vy: -Math.sin(a) * v, g: 0, size: rnd(S.size, S.sizeMax), life: S.life, fade: S.fade, align: true }); // frame-ok: a light is born
      }
    if (u < 1) return;
    this.go("count");
    this.raise(this.n >= this.whole ? this.last : 0);
  }
  /** `u`: how far the symbols have gone into the point, 0..1 (a little over it on the way back) */
  private bend(u: number): void {
    const { cells, h } = this, px = this.x, py = this.y + B.light.y;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i], dx = px - c.x, dy = py - c.y, far = Math.min(1, Math.hypot(dx, dy) / this.y), own = u < 0 ? u : Math.pow(clamp01(u * (1 + S.late) - S.late * far), S.pow);
      const a = S.whirl * own * (dx < 0 ? -1 : 1), k = S.far * own, s = Math.sin(a), q = Math.cos(a), sx = dx * k, sy = dy * k;
      c.scale.set(ONE.x * (1 - k));
      c.rotation = a;
      if (k < 1) c.pivot.set(-(q * sx + s * sy) / (1 - k), -(q * sy - s * sx) / (1 - k));
    }
    for (let i = 0; i < h.marks.length; i++) h.marks[i].alpha *= 1 - clamp01(u * 2);
    h.camera(B.suck.camera * Math.max(0, u) * u, px, py);
  }
  private count(dt: number): void {
    this.n += dt;
    const v = Math.floor(this.value(this.n));
    if (this.tier < 0 || (this.thrown >= 0 && !this.tier)) return;
    if (this.sum.write(v) && v < this.total && v > 0) this.tick();
    this.h.value(v);
    this.light.swell(H.heat.light * this.heat);
    let i = this.tier;
    while (i < this.last && v >= B.tiers[i + 1]) i++;
    this.raise(i);
    if (this.n >= this.whole) this.go("stand");
  }
  /** it begins to gather: the lights fly in with it */
  private pull(): void {
    const { x, y } = this.at, G = B.gather;
    for (let i = 0, n = scaled(G.streaks); i < n; i++) {
      const a = Math.random() * TAU, v = S.from / K.gather;
      this.h.sparks.add({ art: "rl_fm_streak", x: x + Math.cos(a) * S.from, y: y + Math.sin(a) * S.from, vx: -Math.cos(a) * v, vy: -Math.sin(a) * v, g: 0, size: rnd(S.size, S.sizeMax), life: K.gather, fade: S.fade, align: true });
    }
  }
  /** it is a point: the stars fly out of it */
  private land(): void {
    const { x, y } = this.at;
    fly(this.h.sparks, B.streak, x, y, H.streaks[0]);
    this.h.sparks.add({ art: "rl_vd_burst", x, y, g: 0, vr: 0, size: B.fire.flash, grow: 1, life: B.gather.flash, fade: 2 });
    this.sum.hide();
    for (const w of this.titles) w.hide();
    this.crown.visible = this.near.visible = false;
    this.coins.clear();
    this.go("stood");
    this.finish();
  }
  private give(): boolean {
    const u = clamp01(this.t / K.away);
    this.bend(1 - outBack(u, S.over));
    if (u < 1) return false;
    for (const c of this.cells) { // frame-ok: once, at the end
      c.pivot.set(0);
      c.rotation = 0;
      c.scale.set(ONE.x);
    }
    this.h.camera(0, 0, 0);
    this.h.field.visible = true;
    this.light.hide();
    this.visible = this.over.visible = this.near.visible = false;
    this.act = "none";
    this.finish();
    return true;
  }
  /** what never stops while it lasts: the coins, the dust, glints on the gold, the fireworks */
  private alive(dt: number, tier: number): void {
    const { owed, h } = this, D = B.dust, F = B.fire, Z = B.twinkle;
    this.coins.pour(dt, tier, 1 + H.heat.coins * this.heat);
    owed.dust += (dt * D.rate[tier] * scaled(100)) / 100;
    for (; owed.dust >= 1; owed.dust--) {
      const u = Math.random();
      h.sparks.add({ art: "rl_glow", tint: D.tints[Math.floor(u * D.tints.length)], x: rnd(0, W), y: this.y + rnd(-1, 1) * this.coins.half, vx: rnd(-D.v, D.v), vy: -D.up * Math.random(), g: 0, size: lerp(D.size, D.sizeMax, u * u), life: D.life, fade: D.fade, alpha: D.a * (1 - u * D.soft) }); // frame-ok: a light is born
    }
    owed.glint += dt;
    if (owed.glint > Z.every) {
      owed.glint = 0;
      const up = Math.random() < 0.6; // not-look: more of them on the title
      h.sparks.add({ art: "fx_glint", x: this.x + rnd(-1, 1) * (up ? Z.w : Z.plateW), y: this.y + this.low + (up ? B.title.y + rnd(-Z.h, Z.h) : B.plate.y + (Math.random() < 0.5 ? -Z.plateH : Z.plateH)), g: 0, size: rnd(Z.size, Z.sizeMax), grow: Z.grow, life: Z.life, fade: Z.fade, vr: Z.turn }); // frame-ok: a glint is born
    }
    if (tier < B.tiers.length - 1) return;
    owed.fire += dt;
    if (owed.fire < F.every) return;
    owed.fire = 0;
    this.rocket();
  }
  private rocket(): void {
    const F = B.fire, { sparks } = this.h, x = this.x + rnd(F.x[0], F.x[1]) * (Math.random() < 0.5 ? -1 : 1), y = this.y + this.low + rnd(F.y[0], F.y[1]), tint = F.tints[Math.floor(Math.random() * F.tints.length)];
    sparks.add({ art: "rl_vd_burst", tint, x, y, g: 0, vr: 0, size: F.flash, grow: 0.5, life: 0.4, fade: 3 }); // not-look: a short flash
    for (let i = 0, n = scaled(F.n); i < n; i++) {
      const a = (i / n) * TAU + Math.random() / 3, v = rnd(F.vMin, F.v);
      sparks.add({ art: "rl_fm_streak", tint, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: F.g, drag: F.drag, size: rnd(F.size, F.sizeMax), life: F.life * rnd(0.6, 1), fade: F.fade, align: true }); // not-look: a share of the look's life
    }
    for (let i = 0, n = scaled(F.glints); i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0, F.vMin);
      sparks.add({ art: "fx_glint", tint, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: F.g / 2, drag: F.drag / 2, size: F.glint * rnd(0.5, 1), life: F.life * 1.4, fade: F.fade, vr: 3 }); // not-look: a glint outlives the streaks
    }
  }
  /** the crown falls on the last title */
  private crowning(dt: number, out: number): void {
    const { crown } = this;
    crown.visible = this.crowned >= 0 && this.last === B.tiers.length - 1;
    if (this.act !== "stand" && this.act !== "gather") return;
    const was = this.crowned;
    this.crowned += dt;
    if (this.last < B.tiers.length - 1 || was < 0) return;
    const c = this.crowned, u = clamp01(c / X.s), since = Math.max(0, c - X.s), ring = Math.sin(since * X.ringHz) * Math.exp(-since * X.ringDamp);
    crown.y = lerp(lerp(X.from, X.y, inCubic(u)) + X.ring * ring * 100, B.plate.y, out);
    crown.scale.set(X.k * (1 - out) * (1 - X.ring * ring), X.k * (1 - out) * (1 + X.ring * ring));
    crown.rotation = X.turn * (1 - outCubic(u)) + X.sway * Math.sin(this.clock * X.hz) * u;
    if (was >= X.s || c < X.s) return;
    haptic("land");
    this.shock(0.6); // not-look: a lesser blow
    this.light.swell(1);
    fly(this.h.sparks, B.streak, this.x, this.y + this.low + X.y, H.streaks[1]);
  }
  /** the jolt of a blow and the eye that comes nearer with the count */
  private lens(dt: number, tier: number, out: number): void {
    const J = H.shake, { heart, shine } = this;
    let y = this.low, turn = 0, k = 1 + H.creep * this.heat;
    if (this.jolt >= 0) {
      this.jolt += dt;
      const fade = Math.exp(-this.jolt * J.damp) * this.power;
      y += J.y[tier] * Math.sin(this.jolt * J.hz) * fade;
      turn = J.turn * Math.cos(this.jolt * J.hz) * fade * (tier % 2 ? -1 : 1);
      k += H.camera.k * Math.exp(-this.jolt * H.camera.damp) * this.power;
    }
    if (out < 0) k -= out;
    heart.y = shine.y = y;
    heart.rotation = shine.rotation = turn;
    heart.scale.set(k);
    shine.scale.set(k);
  }
  override destroy(): void {
    super.destroy({ children: true });
  }
}
