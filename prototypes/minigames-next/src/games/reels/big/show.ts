// A big win: the reels are drawn into a point of light, it bursts, a title is thrown in and the sum runs up on a gold plate under a rain of
// coins, with a pulse that quickens. At the first step the title breaks and the three words of the next one strike one by one; when the whole
// sum is there the light goes out for a moment and the last title strikes: the plate opens into a grand frame, a crown falls, rockets go up.
// Then it all gathers into a point of light that flies up into the arch's counter, and the reels come back under it. Built ahead; every move is a function of its time.
import { Container, Rectangle } from "pixi.js";
import { haptic } from "../../../core/telegram";
import { ONE, reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, inCubic, lerp, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { type Emitter, scaled } from "../../../fx/particles";
import { spr } from "../parts";
import type { Cell } from "../reel";
import { Coins } from "./coins";
import { Light } from "./light";
import { Sum } from "./sum";
import { Word } from "./title";

const B = bigLook, K = B.course, S = B.suck, H = B.blow, X = B.crown, Q = B.pulse, TOP = B.tiers.length - 1, W = reelsLook.stage.w;
type Act = "none" | "suck" | "count" | "stand" | "gather" | "back";
export interface BigHost {
  sparks: Emitter; tap: () => void; /** the whole sum has flown into the counter */ value: (v: number) => void;
  /** the reels under it: all of them, their symbols, how near the eye is */
  field: Container; cells: () => readonly Cell[]; camera: (k: number, x: number, y: number) => void;
}
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

export class Big extends Container {
  /** the lights over it, in the layer of all the lights; the coins that fly over the whole machine */
  readonly over = new Container({ label: "bigOver" });
  readonly near: Container;
  private light!: Light;
  private sum!: Sum;
  private readonly coins: Coins;
  private readonly titles: Word[][] = B.titles.map(() => []);
  /** the point of light it has gathered into, on its way up into the counter, and what it leaves behind it */
  private readonly orb = spr("rl_vd_burst");
  private readonly tail = spr("rl_fm_streak");
  private rises = false;
  private pulled = false;
  private readonly crown = spr("rl_bw_crown");
  /** what jolts under a blow, and its lights */
  private readonly heart = new Container({ label: "bigHeart" });
  private readonly shine = new Container({ label: "bigShine" });
  /** the light behind the titles, the pieces of those that have broken */
  private readonly bits = new Container({ label: "bigBits" });
  private act: Act = "none";
  private cells: readonly Cell[] = [];
  private total = 0;
  private last = 0;
  private tier = -1;
  /** the step whose light and plate are here: it comes with the first blow of its title */
  private level = 0;
  /** s in this act; of the count; since the last title was thrown (below 0: the hush before it), how many of its words have struck; since the last blow; the crown */
  private t = 0;
  private n = 0;
  private thrown = 0;
  private falling = false;
  private struck = 0;
  private jolt = -1;
  private crowned = -1;
  private power = 0;
  /** the pulse: where in a beat it is, what is left of the last one */
  private beat = 0;
  private thump = 0;
  /** the same as the title and the plate show it: a beat swells in a few frames, not in one */
  private felt = 0;
  /** what still comes down after the last title, 1..0; rockets that wait to go up */
  private gush = 0;
  private salvo = 0;
  private hasty = false;
  /** how quickly it goes away */
  private brisk = 1;
  /** the first title has struck; how dark it is */
  private lit = false;
  private gloom = 0;
  private clock = 0;
  /** what comes by the time */
  private readonly owed = { dust: 0, fire: 0, glint: 0, suck: 0 };
  private low = 0;
  /** how big it all is: a low field takes it in smaller */
  private fit = 1;
  /** how much of a tall field's room there is between the title and the plate, 0..1 */
  private air = 0;
  private done: (() => void) | null = null;
  constructor(private readonly h: BigHost) {
    super({ label: "big" });
    this.coins = new Coins();
    this.near = this.coins.front;
    this.tail.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
    this.tail.rotation = -Math.PI / 2;
    this.orb.blendMode = this.tail.blendMode = "add";
    this.orb.visible = this.tail.visible = false;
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
        this.heart.addChild(this.coins.back, this.bits);
        this.addChild(l.dark, l.wheel, l.rays, this.heart);
      },
      () => {
        const s = (this.sum = new Sum());
        this.heart.addChild(s.body);
        this.shine.addChild(s.shine);
      },
      ...B.titles.flatMap((words, i) => words.map((look) => () => {
        const w = new Word(look);
        this.titles[i].push(w);
        this.bits.addChild(w.under);
        this.heart.addChild(w.body);
        this.shine.addChild(w.shine);
      })),
      () => {
        this.heart.addChild(this.crown);
        this.over.addChild(this.shine, this.light.over, this.tail, this.orb);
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
    this.fit = Math.min(1, tall / B.fit.tall);
    this.sum.air = this.air = clamp01((tall - B.fit.tall) / B.fit.more);
    this.titles.forEach((words, i) => words.forEach((w) => void (w.lift = this.air * B.fit.title[i])));
    this.light.place(tall);
    this.coins.half = tall / 2;
  }
  /** where the sum is at its end: in the counter; the stage's units */
  get at(): { x: number; y: number } {
    return reelsLook.arch.counter;
  }
  /** the middle of the sum on the plate, from the show's middle */
  private get sumY(): number {
    return this.low + this.plateY(this.level) * this.fit;
  }
  /** where the plate of a step stands, the title's word */
  private plateY(tier: number): number {
    return B.plate.y[tier] + this.air * B.fit.plate[tier];
  }
  private wordY(tier: number, y: number): number {
    return y + this.air * B.fit.title[tier];
  }
  /** Counts to `sum`, step by step. Resolves when it has stood, gathered into a point of light and flown into the counter; then `away`. */
  show(sum: number): Promise<void> {
    this.total = sum;
    this.sum.unit = sum > B.hundred.big ? 1000 : 100; // not-look: whole hundreds or thousands
    this.last = 0;
    while (B.tiers[this.last + 1] <= sum) this.last++;
    this.tier = this.jolt = this.crowned = -1;
    this.n = -K.wait;
    this.level = this.struck = this.power = this.gloom = this.beat = this.thump = this.gush = this.salvo = 0;
    this.falling = this.lit = this.hasty = this.rises = this.pulled = false;
    this.brisk = 1;
    this.cells = this.h.cells();
    this.coins.clear();
    this.light.open();
    this.light.step(0, 0, 0, 0, false, 0);
    this.visible = this.over.visible = this.near.visible = true;
    this.go("suck");
    haptic("win");
    return new Promise((done) => (this.done = done));
  }
  /** A tap: at once to the whole sum; when it stands already, on. Says whether it stood. */
  hurry(): boolean {
    if (this.act === "suck") this.t = K.suck;
    if (this.act === "suck" || this.act === "count") {
      this.n = Math.max(this.n, this.whole);
      this.hasty = true;
    }
    // the last title is on its way: it is seen to strike
    if (this.act !== "stand" || this.falling) return false;
    this.t = K.stand[this.last];
    this.brisk = K.brisk;
    return true;
  }
  /** nothing of it is left over the next spin; it goes with its line in machine.ts */
  rest(): void {}
  /** resolves when the reels are back in their places */
  away(_won?: readonly Cell[]): Promise<void> {
    return this.act === "none" ? Promise.resolve() : new Promise((done) => (this.done = done));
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
  /** s of the count from the first step on to the whole sum */
  private get onward(): number {
    return this.last < TOP ? lerp(K.least, K.count[1], (this.total - B.tiers[1]) / (B.tiers[TOP] - B.tiers[1])) : K.count[1] + K.more * Math.max(0, Math.log10(this.total / B.tiers[TOP]));
  }
  /** it goes on from the first step: the second title comes in the middle of the count */
  private get two(): boolean {
    return this.total > B.tiers[1];
  }
  private get whole(): number {
    return this.two ? K.count[0] + K.breath + this.onward : K.count[0];
  }
  /** what stands on the plate at the moment `n` of the count: to the first step, a breath, on to the whole sum */
  private value(n: number): number {
    if (n >= this.whole) return this.total;
    const from = n - K.count[0] - K.breath;
    if (!this.two) return lerp(0, this.total, smooth(0, 1, n / K.count[0]));
    return from <= 0 ? lerp(0, B.tiers[1], smooth(0, 1, n / K.count[0])) : lerp(B.tiers[1], this.total, smooth(0, 1, from / this.onward));
  }
  /** how near the next step is, 0..1: the last one stays near until its title is thrown */
  private get heat(): number {
    return inCubic(this.way);
  }
  /** how far on the way to it the count is, 0..1 */
  private get way(): number {
    if (this.act === "stand") return this.falling && this.thrown < 0 && !this.hasty ? 1 : 0;
    if (this.act !== "count" || this.n <= 0) return 0;
    const first = this.n < K.count[0] || !this.two;
    return clamp01(first ? this.n / K.count[0] : (this.n - K.count[0] - K.breath) / this.onward);
  }
  private get hushed(): boolean {
    return this.falling && this.thrown < 0;
  }

  // ---- blows ----
  /** the title of the step `i` comes: its words are thrown in, the one before it breaks as they come down on it */
  private raise(i: number): void {
    if (i === this.tier) return;
    const wait = i < TOP ? 0 : this.hasty ? K.quick : K.hush;
    this.tier = i;
    this.thrown = -wait;
    this.falling = true;
    this.struck = 0;
    for (const w of this.titles[i]) w.throwIn(wait + w.look.at);
  }
  /** a word strikes */
  private strike(word: Word): void {
    const { tier, sum, light, coins, fit } = this, { x, y, k } = word.look, words = this.titles[tier], whole = ++this.struck === words.length, at = this.low + this.wordY(tier, y) * fit;
    this.level = tier;
    this.falling = !whole;
    light.bang(tier, x * fit, at, k);
    this.guard(words);
    coins.hush(0, false);
    word.wave(k);
    // each blow throws the words that stand already
    for (let i = 0; i < this.struck - 1; i++) words[i].nudge(1);
    sum.fill(whole ? 0 : this.struck / words.length);
    if (!this.lit) sum.open();
    this.lit = true;
    sum.press();
    if (tier === TOP) sum.bloom();
    this.shock(k);
    this.thump = 0;
    this.spray(x * fit, at, H.streaks[tier] * k, words.length > 1 && !whole ? 1 / 2 : 1); // not-look: a short word is half as wide
    coins.burst(0, this.low, H.coins[tier] * k);
    if (whole) coins.close(at, H.close[tier], H.rim.x * fit, H.rim.y * fit);
    haptic(whole ? "big" : "land");
    if (!whole || this.act !== "stand") return;
    this.settle();
    if (tier === TOP) this.crowned = -X.at;
  }
  /** the whole sum stands */
  private settle(): void {
    this.t = 0;
    this.sum.land();
    this.salvo = H.salvo.n[this.tier];
    this.owed.fire = 0;
  }
  /** nothing flies before the title and the sum */
  private guard(words: readonly Word[]): void {
    let top = 0;
    for (const { look } of words) top = Math.min(top, this.wordY(this.tier, look.y) - look.high);
    this.coins.keep(this.low + top * this.fit, this.low + (this.plateY(this.level) + B.twinkle.plateH) * this.fit, this.fit);
  }
  /** lights that fly from the title's rim, up and to the sides: they cover neither its letters nor the sum under it */
  private spray(x: number, y: number, n: number, k: number): void {
    const L = B.streak, R = H.rim;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const a = ((i + Math.random()) / m) * TAU, c = Math.cos(a), s = Math.sin(a), q = s > R.down ? -s : s, v = rnd(L.vMin, L.vMax);
      this.h.sparks.add({ art: "rl_fm_streak", x: this.x + x + c * R.x * k * this.fit, y: this.y + y + q * R.y * this.fit, vx: c * v, vy: q * v * lerp(R.flat, 1, Math.abs(q)), g: L.g, drag: L.drag, size: rnd(L.sizeMin, L.sizeMax), life: rnd(L.lifeMin, L.lifeMax), fade: L.fade, align: true });
    }
  }
  private shock(k: number): void {
    this.jolt = 0;
    this.power = k;
  }
  /** a whole hundred */
  private tick(): void {
    haptic("tick");
    this.edge(this.x, this.y + this.sumY, B.hundred.streaks);
  }
  /** a few lights that jump off the plate's two ends */
  private edge(x: number, y: number, n: number): void {
    const L = B.streak;
    for (let i = 0; i < n; i++) {
      const d = i % 2 ? 1 : -1, v = rnd(L.vMin, L.vMax) / 2;
      this.h.sparks.add({ art: "rl_fm_streak", x: x + d * B.twinkle.plateW * this.fit, y: y + rnd(-1, 1) * B.twinkle.plateH * this.fit, vx: d * v, vy: rnd(-1, 1) * v, g: L.g, drag: L.drag, size: L.sizeMin, life: L.lifeMin, fade: L.fade, align: true }); // not-look: to either side
    }
  }
  /** the pulse: a beat throws the light out, the title with it, and coins jump up */
  private throb(dt: number, tier: number): void {
    const heat = this.way * this.way;
    this.thump *= Math.exp(-dt * Q.damp);
    if (this.falling || !this.lit) return;
    this.beat += dt * lerp(Q.hz[tier], Q.fast[tier], heat);
    if (this.beat < 1) return;
    this.beat -= 1;
    if (this.act === "stand" && tier === TOP) this.gush = Math.max(this.gush, Q.gush);
    this.thump = this.act === "stand" ? Q.stand : lerp(0.5, 1, heat); // not-look: a calm beat is half of a hot one
    const hot = this.act === "stand" ? Q.after[tier] : heat;
    this.light.swell(lerp(Q.light[0], Q.light[1], hot));
    this.light.ring(this.sumY, hot);
    this.coins.jump(lerp(Q.coins[0], Q.coins[1], hot));
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.act === "none") return;
    const leaves = this.act === "gather" || this.act === "back";
    this.t += leaves ? dt * this.brisk : dt;
    this.clock += dt;
    if (this.act === "suck") this.draw(dt);
    else if (this.act === "count") this.count(dt);
    else if (this.act === "stand" && this.t >= K.stand[this.last] && !this.falling) {
      this.go("gather");
    } else if (this.act === "gather") {
      if (this.t >= K.gather) this.land();
      else if (!this.pulled && this.t >= K.gather * B.gather.late) this.pull();
    } else if (this.act === "back") {
      this.rise();
      if (this.give()) return;
    }
    if (this.falling) this.fall(dt);
    const { act, heat, level } = this, out = act === "gather" ? this.closing : act === "back" ? 1 : 0;
    const to = act === "suck" ? smooth(0, 1, (this.t - B.velvet.lag) / B.velvet.inS) : act === "back" ? 1 - smooth(0, 1, this.t / B.velvet.outS) : 1;
    // a tap that cuts the way in short does not make it jump
    const dark = (this.gloom = Math.min(to, this.gloom + dt / B.velvet.leastS));
    if (act === "count" || act === "stand") this.throb(dt, level);
    const { charge } = this;
    this.light.step(dt, dark, charge, this.lit ? this.sumY : B.light.y, this.hushed, out);
    this.light.jewel(this.lit ? 0 : charge, act === "count" && this.falling ? this.birth : 0);
    const felt = (this.felt = lerp(this.felt, this.thump, 1 - Math.exp(-dt * Q.soft)));
    this.sum.step(dt, level, heat, felt, out);
    for (let i = 0; i < this.titles.length; i++) for (let j = 0; j < this.titles[i].length; j++) this.titles[i][j].step(dt, i < this.tier || !this.hushed ? heat : 0, felt, out > 0 ? Math.min(1, out * B.gather.title) : out, this.plateY(level));
    this.crowning(dt, out);
    if (this.hushed) this.coins.hush(dt, true);
    this.coins.step(dt, act === "gather" ? Math.max(0, out) : 0, 0, this.sumY);
    if (act === "count" || act === "stand") this.alive(dt, level);
    this.lens(dt, level, out);
    // the reels rest while they are not seen
    this.h.field.visible = dark < 1;
  }
  /** a title is on its way: the light is drawn in before the last one, then its words strike one after another */
  private fall(dt: number): void {
    const { titles, tier } = this;
    if (this.thrown < 0) this.draught(dt, 1 + this.thrown / K.hush, this.sumY, S.life * S.short);
    this.thrown += dt;
    if (this.thrown >= K.part) for (let i = 0; i < tier; i++) for (let j = 0; j < titles[i].length; j++) titles[i][j].break();
    while (this.falling && this.thrown >= titles[tier][this.struck].look.at + titles[tier][this.struck].look.hit) this.strike(titles[tier][this.struck]);
  }
  /** how much light the point has drawn in: it waits for the first title to strike */
  private get charge(): number {
    if (this.act === "suck") return clamp01(this.t / K.suck);
    if (this.hushed) return clamp01(1 + this.thrown / K.hush);
    // the point it all has gathered into is the one that flies up
    if (this.act === "gather") return B.gather.point * smooth(B.gather.from, 1, this.t / K.gather);
    if (this.act === "back") return B.gather.point * (1 - clamp01(this.t / B.gather.out));
    return !this.lit || (this.falling && !this.struck && this.tier === TOP) ? 1 : 0;
  }
  /** how far the first title has come out of its stone, 0..1 */
  private get birth(): number {
    return clamp01(this.thrown / this.titles[Math.max(0, this.tier)][0].look.hit);
  }
  /** it gathers: a breath out first, then in */
  private get closing(): number {
    const u = clamp01(this.t / K.gather), c = B.gather.back;
    return u * u * ((c + 1) * u - c);
  }
  /** the reels are drawn into the point */
  private draw(dt: number): void {
    const u = clamp01(this.t / K.suck);
    this.bend(u);
    this.draught(dt, u, B.light.y, S.life);
    if (u < 1) return;
    this.go("count");
    this.raise(this.n >= this.whole ? this.last : 0);
  }
  /** lights that fly into a point at `py`; `u`: how many */
  private draught(dt: number, u: number, py: number, life: number): void {
    const { owed } = this;
    owed.suck += dt * 60 * u;
    for (; owed.suck >= 1; owed.suck--)
      for (let i = 0, n = scaled(S.streaks); i < n; i++) {
        const a = Math.random() * TAU, v = S.from / S.life;
        this.h.sparks.add({ art: "rl_fm_streak", x: this.x + Math.cos(a) * S.from, y: this.y + py + Math.sin(a) * S.from, vx: -Math.cos(a) * v, vy: -Math.sin(a) * v, g: 0, size: rnd(S.size, S.sizeMax), life, fade: S.fade, align: true }); // frame-ok: a light is born
      }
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
    h.camera(B.suck.camera * Math.max(0, u) * u, px, py);
  }
  private count(dt: number): void {
    this.n += dt;
    const v = Math.floor(this.value(this.n));
    if (this.tier < 0 || (this.falling && !this.tier)) return;
    if (this.sum.write(v) && v < this.total && v > 0) this.tick();
    this.light.swell(H.heat.light * this.heat);
    if (this.n >= this.whole) {
      this.go("stand");
      if (this.tier < this.last) this.raise(this.last);
      else if (!this.falling) {
        // its title came in the middle of the count: the sum lands by itself
        this.settle();
        this.shock(H.land);
        haptic("big");
      }
    } else if (this.two && this.n >= K.count[0]) this.raise(1);
  }
  /** it is small already: the last lights fly in after it */
  private pull(): void {
    const { x } = this, y = this.y + this.sumY, G = B.gather, s = (K.gather * (1 - G.late)) / this.brisk;
    this.pulled = true;
    for (let i = 0, n = scaled(G.streaks); i < n; i++) {
      const a = Math.random() * TAU, v = S.from / s;
      this.h.sparks.add({ art: "rl_fm_streak", x: x + Math.cos(a) * S.from, y: y + Math.sin(a) * S.from, vx: -Math.cos(a) * v, vy: -Math.sin(a) * v, g: 0, size: rnd(S.size, S.sizeMax), life: s, fade: S.fade, align: true });
    }
  }
  /** it is a point: it flies up, and the reels come back */
  private land(): void {
    const { x } = this, y = this.y + this.sumY;
    this.h.sparks.add({ art: "rl_vd_burst", x, y, g: 0, vr: 0, size: B.gather.burst, grow: 1, life: B.gather.flash, fade: 2 });
    this.sum.hide();
    for (const words of this.titles) for (const w of words) w.hide();
    this.crown.visible = this.near.visible = false;
    this.coins.clear();
    this.rises = true;
    this.go("back");
  }
  /** the light goes up, quicker and quicker, into the counter, which says the sum then */
  private rise(): void {
    if (!this.rises) return;
    const { orb, tail } = this, F = B.gather.fly, u = clamp01(this.t / F.s), e = Math.pow(u, F.pow), to = this.at;
    orb.visible = tail.visible = this.rises = u < 1;
    orb.position.set(e * (to.x - this.x), lerp(this.sumY, to.y - this.y, e));
    orb.scale.set(lerp(F.k[0], F.k[1], u));
    orb.rotation = F.turn * u;
    tail.position.copyFrom(orb.position);
    tail.scale.set(F.tail[0] * bell(u * 0.75), F.tail[1]); // not-look: it is longest near the end of the way
    if (u < 1) return;
    this.h.value(this.total);
    this.finish();
  }
  private give(): boolean {
    const u = clamp01(this.t / K.away);
    this.bend(1 - outBack(u, S.over));
    if (u < 1 || this.rises) return false;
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
    // in the hush nothing new comes; after the last blow it pours
    this.gush = Math.max(0, this.gush - dt / H.gush.s);
    if (!this.hushed) this.coins.pour(dt, tier, 1 + H.heat.coins * this.heat + H.gush.k * this.gush);
    owed.dust += (dt * D.rate[tier] * scaled(100)) / 100;
    for (; owed.dust >= 1; owed.dust--) {
      const u = Math.random();
      h.sparks.add({ art: "rl_glow", tint: D.tints[Math.floor(u * D.tints.length)], x: rnd(0, W), y: this.y + rnd(-1, 1) * this.coins.half, vx: rnd(-D.v, D.v), vy: -D.up * Math.random(), g: 0, size: lerp(D.size, D.sizeMax, u * u), life: D.life, fade: D.fade, alpha: D.a * (1 - u * D.soft) }); // frame-ok: a light is born
    }
    owed.glint += dt;
    if (owed.glint > Z.every) {
      owed.glint = 0;
      const up = Math.random() < 0.6; // not-look: more of them on the title
      h.sparks.add({ art: "fx_glint", x: this.x + rnd(-1, 1) * (up ? Z.w : Z.plateW), y: this.y + this.low + (up ? this.wordY(tier, B.titles[tier][0].y) + rnd(-Z.h, Z.h) : this.plateY(tier) + (Math.random() < 0.5 ? -Z.plateH : Z.plateH)) * this.fit, g: 0, size: rnd(Z.size, Z.sizeMax), grow: Z.grow, life: Z.life, fade: Z.fade, vr: Z.turn }); // frame-ok: a glint is born
    }
    if (this.act !== "stand" || this.falling) return;
    owed.fire += dt;
    if (owed.fire < (this.salvo > 0 ? H.salvo.lag : F.every[tier])) return;
    owed.fire = 0;
    this.salvo = Math.max(0, this.salvo - 1);
    this.rocket();
  }
  private rocket(): void {
    const F = B.fire, { sparks } = this.h, x = this.x + rnd(F.x[0], F.x[1]) * (Math.random() < 0.5 ? -1 : 1), y = this.y + this.low + rnd(F.y[0], F.y[1]), tint = F.tints[Math.floor(Math.random() * F.tints.length)];
    sparks.add({ art: "rl_vd_burst", tint: F.flashTint, alpha: F.flashA, x, y, g: 0, vr: 0, size: F.flash, grow: 0.5, life: 0.4, fade: 3 }); // not-look: a short flash
    for (let i = 0, n = scaled(F.n); i < n; i++) {
      const a = (i / n) * TAU + Math.random() / 3, v = rnd(F.vMin, F.v);
      sparks.add({ art: "rl_fm_streak", tint, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: F.g, drag: F.drag, size: rnd(F.size, F.sizeMax), life: F.life * rnd(0.6, 1), fade: F.fade, align: true }); // not-look: a share of the look's life
    }
    for (let i = 0, n = scaled(F.glints); i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0, F.vMin);
      sparks.add({ art: "fx_glint", tint, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: F.g / 2, drag: F.drag / 2, size: F.glint * rnd(0.5, 1), life: F.life * 1.4, fade: F.fade, vr: 3 }); // not-look: a glint outlives the streaks
    }
  }
  /** the crown falls on the last title and stays on it */
  private crowning(dt: number, out: number): void {
    const { crown } = this;
    crown.visible = this.crowned >= 0 && this.last === TOP;
    if (this.last < TOP || (this.act !== "stand" && this.act !== "gather") || this.falling) return;
    const was = this.crowned;
    this.crowned += dt;
    if (was < 0) return;
    const { word } = this.titles[TOP][0], c = this.crowned, whole = X.sink + X.hang + X.s, u = clamp01((c - X.sink - X.hang) / X.s), since = Math.max(0, c - whole), ring = X.ring * Math.sin(since * X.ringHz) * Math.exp(-since * X.ringDamp), k = word.scale.x;
    const up = X.up * k * (1 + ring / 2), near = lerp(X.near, 1, inCubic(u));
    // it sinks into sight, hangs a moment drawn up a little, and falls
    const drawn = smooth(X.sink, X.sink + X.hang, c) * X.drawn, over = word.y - Math.cos(word.rotation) * up, hung = lerp(X.from, over - X.hover, outCubic(c / X.sink)) - drawn;
    crown.position.set(word.x + Math.sin(word.rotation) * up, lerp(hung, over, inCubic(u)));
    crown.scale.set(k * X.k * near * (1 - ring), k * X.k * near * (1 + ring));
    crown.rotation = X.turn * (1 - outCubic(u)) + word.rotation;
    if (was >= whole || c < whole || out > 0) return;
    haptic("big");
    this.shock(X.power);
    this.thump = 1;
    this.light.bang(TOP, 0, this.low + crown.y * this.fit, X.power);
    this.spray(0, this.low + crown.y * this.fit, H.streaks[1], X.power / 2); // not-look: it is half as wide as a title
    this.titles[TOP][0].nudge(-1);
    this.titles[TOP][0].wave(X.power);
    this.sum.crowned();
    this.gush = 1;
    this.salvo = H.salvo.crown;
    this.owed.fire = 0;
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
      k += H.camera.k[tier] * Math.exp(-this.jolt * H.camera.damp[tier]) * this.power;
    }
    if (out < 0) k -= out;
    k *= this.fit;
    heart.visible = shine.visible = 1 - out > B.gather.least;
    heart.y = shine.y = y;
    heart.rotation = shine.rotation = turn;
    heart.scale.set(k);
    shine.scale.set(k);
  }
  override destroy(): void {
    super.destroy({ children: true });
  }
}
