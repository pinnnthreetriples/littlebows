// A won discount: the three small fans wind into one place and strike together, a great fan of cards leaps out of the blow in a burst of light and opens
// blade by blade (fan.ts), «−25 %» is hammered before it in gold, sign by sign, with no plate under it. They stand there while the velvet closes
// behind them, then the fan shuts and the sum flies up into the sign over the arch. Every value is a function of the time since the fans set off.
import { Container, Rectangle, type Sprite } from "pixi.js";
import { accent } from "../../core/sound";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { bell, clamp01, hump, lerp, outBack, outCubic, smooth, TAU } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import { burst, part, spr } from "../reels/parts";
import { Fan } from "./fan";
import type { WinShow } from "../reels/win/show";
import { winLook } from "../../design/parts/reelsWin";

const L = prizeLook, U = L.unite, B = L.born, S = B.sum, F = B.fan, R = L.rise, N = L.colors, STAGE = reelsLook.stage.w, MOST = 4, TAGS = reelsLook.cols.length;
const OFF = -1;
const between = (a: number, b: number): number => a + Math.random() * (b - a);

export interface RevealHost {
  sparks: Emitter;
  shake: (y: number, s: number) => void; camera: (k: number, x: number, y: number) => void; lamps: (k: number) => void;
}
interface Tag { s: Sprite; x: number; y: number; k: number; turn: number; lx: number; ly: number; way: number }

export class Reveal {
  /** the light behind, the fan and its sum; the light over all lies with the other lights */
  readonly back = new Container({ label: "revealBack" });
  readonly body = new Container({ label: "reveal" });
  readonly lights = new Container({ label: "revealLights" });
  private readonly tags: Tag[] = Array.from({ length: TAGS }, () => ({ s: spr("rl_tag"), x: 0, y: 0, k: 1, turn: 0, lx: 0, ly: 0, way: 0 }));
  private fan!: Fan;
  /** the dark that the reels go down in; the soft dark between the fan and the sum */
  private readonly dusk = spr("rl_glow");
  private readonly shade = spr("rl_glow");
  private readonly row = new Container({ label: "greatSum" });
  private readonly signs: Sprite[] = [];
  private readonly hot: Sprite[] = [];
  private readonly at: number[] = [];
  private readonly glow = spr("rl_glow");
  private readonly rays = spr("rl_bw_rays");
  private readonly burst = spr("rl_vd_burst");
  /** the sum's tail on its way up; how far it has flown since its last spark, where it was */
  private readonly tail = spr("rl_fm_streak");
  private way = 0;
  private lx = 0;
  private ly = 0;
  private readonly core = spr("rl_glow");
  private readonly spark = spr("rl_vd_burst");
  private readonly flash = spr("rl_glow");
  private readonly hoops = B.hoops.map(() => spr("rl_bw_hoop"));
  private n = 0;
  private used = 0;
  private t = OFF;
  private was = OFF;
  private blown = false;
  private folded = false;
  /** s since it was told to fly up; what takes it there */
  private up = OFF;
  private readonly to = { x: 0, y: 0 };
  /** how big its figures are there */
  private end = 1;
  private taken: (() => void) | null = null;
  /** when the sum has stood long enough; who waits for it */
  private stood = 0;
  private waits: (() => void) | null = null;
  /** where a tap hurries it: over the console, while that still answers */
  private readonly area = new Rectangle(-STAGE, 0, 3 * STAGE, 0);
  private low = 0;
  private pull = 0;
  private glint = 0;
  /** s since the velvet struck behind it */
  private hit = OFF;
  x = STAGE / 2;
  y = 0;
  constructor(private readonly h: RevealHost) {
    const adds = [this.glow, this.rays, this.burst, this.tail, this.core, this.spark, this.flash, ...this.hoops];
    for (const s of adds) s.blendMode = "add";
    this.glow.tint = N.amber;
    this.flash.tint = N.cream;
    this.rays.tint = N.gold;
    this.core.tint = this.burst.tint = this.spark.tint = N.warm;
    this.tail.tint = N.amber;
    this.tail.anchor.x = R.tail.ax;
    for (const s of this.hoops) s.tint = N.gold;
    this.dusk.tint = B.dusk.tint;
    this.back.addChild(this.dusk, this.glow, this.rays, this.burst, this.tail);
    this.shade.tint = F.shade.tint;
    this.body.addChild(...this.tags.map((q) => q.s), this.shade, this.row);
    this.lights.addChild(this.core, this.spark, ...this.hoops, this.flash);
    for (let i = 0; i < MOST; i++) {
      const s = spr("rl_tag_minus"), g = spr("rl_tag_minus");
      g.blendMode = "add";
      this.signs.push(s);
      this.hot.push(g);
      this.at.push(0);
      this.row.addChild(s);
      this.lights.addChild(g);
    }
    this.back.eventMode = this.lights.eventMode = "none";
    this.body.interactiveChildren = false;
    this.body.hitArea = this.area;
    this.show(false);
  }
  /** its great fan: the cards come with the pictures of the stage */
  make(): void {
    this.fan = new Fan(prizeLook.born.fan, (i) => this.click(i));
    this.body.addChildAt(this.fan.body, TAGS);
  }
  place(top: number, bottom: number): void {
    this.y = lerp(top, bottom, U.y);
    this.low = bottom;
  }
  /** the console has gone: a tap on its place counts too */
  cover(): void {
    this.area.height = 2 * this.low; // not-look: more than any screen has
  }
  private show(on: boolean): void {
    this.back.visible = this.body.visible = this.lights.visible = on;
  }
  get on(): boolean {
    return this.t >= 0;
  }
  /** The winners' tags are its own now. When (s from now) the velvet may start to close. */
  begin(percent: number, win: WinShow): number {
    this.n = win.prizes((i, x, y, k, turn) => {
      const q = this.tags[i];
      q.x = q.lx = x;
      q.y = q.ly = y;
      q.k = k;
      q.turn = turn;
      q.way = 0;
    });
    this.write(percent);
    // the signs' light waits for the signs: it stood in the stage's corner while the tags wound in
    for (const g of this.hot) g.visible = false;
    this.t = this.was = 0;
    this.up = this.hit = OFF;
    this.pull = this.glint = 0;
    this.fan.start();
    this.blown = this.folded = false;
    // nothing of the sum is seen before the blow
    for (let i = 0; i < MOST; i++) this.signs[i].visible = this.hot[i].visible = false;
    this.tail.visible = false;
    this.show(true);
    this.step(0);
    this.area.height = this.low - reelsLook.console.h * reelsLook.console.k;
    return (this.stood = U.s + S.at + this.used * S.lag + B.hold);
  }
  /** resolves when the sum has stood long enough */
  shown(): Promise<void> {
    return new Promise((done) => (this.waits = done));
  }
  private write(percent: number): void {
    const W = S.w, digits = String(percent), WIDE = reelsLook.digit.wide;
    let all = W.minus + W.pct;
    for (const d of digits) all += WIDE[+d] + W.gap;
    let x = -all / 2;
    this.used = digits.length + 2;
    const put = (i: number, art: ArtName, wide: number): void => {
      this.signs[i].texture = this.hot[i].texture = part(art);
      this.at[i] = x + wide / 2;
      x += wide;
    };
    put(0, "rl_tag_minus", W.minus);
    for (let i = 0; i < digits.length; i++) put(i + 1, `rl_tag_d${digits[i]}` as ArtName, WIDE[+digits[i]] + W.gap);
    put(this.used - 1, "rl_tag_pct", W.pct);
  }
  /** the velvet has struck behind it: it jumps */
  struck(): void {
    if (!this.on) return;
    this.hit = 0;
    this.fan.strike(0, F.velvet.turn, F.velvet.long, F.spread);
  }
  /** s from the call of `fly` to the blow on the sign */
  readonly flight = R.crouch + R.s;
  /** Up into the sign at x, y, where its figures are `k` big; resolves as it goes in. */
  fly(x: number, y: number, k: number): Promise<void> {
    if (!this.on) return Promise.resolve();
    this.end = k;
    this.to.x = x;
    this.to.y = y;
    this.up = this.way = 0;
    this.lx = this.x;
    this.ly = this.y + S.y;
    return new Promise((done) => (this.taken = done));
  }
  stop(): void {
    this.t = OFF;
    this.show(false);
    this.h.camera(0, 0, 0);
    this.taken?.();
    this.taken = this.waits = null;
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.t < 0) return;
    this.was = this.t;
    this.t += dt;
    const { t } = this, b = t - U.s;
    if (this.up >= 0) this.up += dt;
    if (this.hit >= 0) this.hit += dt;
    if (this.waits && this.t >= this.stood) {
      this.waits();
      this.waits = null;
    }
    if (b < 0) this.gather(t, dt);
    else if (!this.blown) this.blow();
    const on = b >= 0, u = this.up < 0 ? 0 : clamp01((this.up - R.crouch) / R.s);
    for (let i = 0; i < TAGS; i++) this.tags[i].s.visible = !on && i < this.n;
    this.fan.visible = this.shade.visible = this.row.visible = on;
    this.light(t, b, u);
    if (!on) return;
    const x = lerp(this.x, this.to.x, u) + R.arc * hump(u) * (this.to.x > this.x ? -1 : 0), crouch = this.up < 0 ? 0 : bell(clamp01(this.up / R.crouch)), y = lerp(this.y, this.to.y, u ** R.pow) + R.down * crouch;
    this.sum(b, x, y, u, crouch);
    this.spread(b, dt);
    if (this.up >= 0) this.trail(u);
    this.gleams(b, dt, u);
    if (u >= 1) this.land();
  }
  /** each draws back, then they wind into the middle, quicker and quicker */
  private gather(t: number, dt: number): void {
    const { h } = this, D = U.tail;
    for (let i = 0; i < this.n; i++) {
      const q = this.tags[i], { s } = q, from = i * U.lag, w = clamp01((t - from) / (U.s - from)), back = hump(clamp01((t - from) / (2 * U.backS))) * (1 - w), go = w ** U.pow;
      const dx = q.x - this.x, dy = q.y - this.y, a = U.turns * TAU * go, r = (1 + U.back * back) * (1 - go), c = Math.cos(a), n = Math.sin(a);
      const x = this.x + (dx * c - dy * n) * r, y = this.y + (dx * n + dy * c) * r, k = q.k * lerp(1 + U.swell * smooth(0, 0.6, w), U.end, smooth(0.6, 1, w)); // not-look: it swells first, then is drawn in
      s.position.set(x, y);
      s.scale.set(k * (1 - U.squeeze * go), k * (1 + U.squeeze * go));
      s.rotation = q.turn + U.spin * go;
      s.alpha = 1;
      const mx = x - q.lx, my = y - q.ly, way = Math.hypot(mx, my) || 1;
      q.way += way;
      q.lx = x;
      q.ly = y;
      if (q.way < D.step) continue;
      q.way = 0;
      // a comet's tail: its lights lie along the way, a little behind
      h.sparks.add({ art: "rl_fm_streak", x: x - (mx / way) * D.size * 0.3, y: y - (my / way) * D.size * 0.3, vx: (mx / way) * D.v, vy: (my / way) * D.v, g: 0, size: D.size, life: D.life, fade: D.fade, alpha: D.a, align: true }); // not-look: a third of it behind
      burst(h.sparks, x, y, D.dust);
    }
    this.pull -= dt;
    if (this.pull > 0) return;
    const G = U.pull, a = Math.random() * TAU, r = G.r * between(0.6, 1); // not-look: they come from not one ring
    this.pull = G.every;
    h.sparks.add({ art: "rl_fm_streak", x: this.x + Math.cos(a) * r, y: this.y + Math.sin(a) * r, vx: (-Math.cos(a) * r) / G.life, vy: (-Math.sin(a) * r) / G.life, g: 0, size: G.size, life: G.life, fade: G.fade, align: true });
  }
  private blow(): void {
    const { h, x, y } = this;
    this.blown = true;
    accent("light");
    haptic("big");
    fly(h.sparks, winLook.streak, x, y, B.streaks);
    h.lamps(1);
    h.shake(B.shake.y, B.shake.s);
  }
  /** the light it gathers in, the burst it hangs before, the rings, the eye */
  private light(t: number, b: number, u: number): void {
    const { glow, burst: star, rays, core, spark, flash, x, y } = this, C = U.core, on = clamp01(b / B.burst.inS), go = 1 - smooth(0, R.lightS, this.up), w = b < 0 ? (t / U.s) ** 2 * lerp(1, C.least, smooth(-C.breath[0], -C.breath[1], b)) : 0, beat = 1 + 0.2 * Math.sin(t * C.hz) * w; // not-look: it trembles a fifth
    const F = B.flare, f = clamp01(b / F.s);
    core.visible = b < 0;
    spark.visible = f < 1;
    if (b >= 0 && f < 1) {
      spark.scale.set(lerp(F.from, F.k, outCubic(f)));
      spark.rotation = f * F.turn;
      spark.alpha = F.a * (1 - f) ** 2;
    }
    if (b < 0) {
      core.position.set(x, y);
      spark.position.set(x, y);
      core.scale.set(C.k * w * beat);
      core.alpha = C.a * w;
      spark.scale.set(C.burst * w * beat);
      spark.alpha = 1; // not-look: all of it
      spark.rotation = -t * C.hz * w * 0.1; // not-look: slowly
    }
    const { dusk } = this, V = B.dusk;
    dusk.visible = go > 0;
    dusk.alpha = V.a * smooth(-U.s, V.inS, b) * go;
    dusk.scale.set(V.kx, V.ky);
    dusk.position.set(x, y);
    glow.visible = star.visible = rays.visible = b >= 0 && go > 0;
    if (glow.visible) {
      for (const s of this.back.children) s.position.set(x, y - S.y / 2);
      glow.scale.set(B.glow.k * (1 + B.burst.breath * Math.sin(t * B.burst.hz)));
      glow.alpha = B.glow.a * on * go;
      star.scale.set(B.burst.k * (1 + B.burst.pop * Math.exp(-b * B.burst.popOut)) * lerp(B.burst.from, 1, outBack(on)) * (1 + B.burst.breath * Math.sin(t * B.burst.hz)) * lerp(0.6, 1, go)); // not-look: it shrinks as it goes out
      star.rotation = t * B.burst.turn;
      star.alpha = B.burst.a * go;
      rays.scale.set(B.rays.k * lerp(B.rays.from, 1, outCubic(b / B.rays.s)));
      rays.rotation = t * B.rays.turn;
      rays.alpha = B.rays.a * on * go;
    }
    flash.visible = b >= 0 && b < B.flash.s;
    if (flash.visible) {
      const v = b / B.flash.s;
      flash.position.set(x, y);
      flash.scale.set(lerp(B.flash.from, B.flash.k, outCubic(v)));
      flash.alpha = B.flash.a * (1 - v) ** 2;
    }
    for (let i = 0; i < this.hoops.length; i++) {
      const s = this.hoops[i], H = B.hoops[i], q = (b - H[0]) / H[3];
      s.visible = q > 0 && q < 1;
      if (!s.visible) continue;
      s.position.set(x, y);
      s.scale.set(lerp(H[1], H[2], outCubic(q)));
      s.rotation = (i + q) * B.hoopTurn;
      s.alpha = B.hoopA * (1 - q) ** 2;
    }
    if (b >= 0 && b < B.camera.s + dtMost) this.h.camera(B.camera.k * bell(Math.sqrt(clamp01(b / B.camera.s))), x, y);
    this.lights.visible = u < 1;
  }
  /** the fan under the sum: it leaps out of the blow shut and half turned, opens; it stands behind the sum until that has left, then shuts at once and is sparks */
  private spread(b: number, dt: number): void {
    const { fan, shade, row } = this, N = F.born, Q = F.shade, D = F.shut, { body } = fan, q = clamp01(b / N.s), up = this.up < 0 ? OFF : this.up - R.crouch, w = clamp01(up / D.all), k = F.k * lerp(N.from, 1, outBack(q, N.over)) * lerp(1, D.end, w * w);
    body.position.set(this.x, this.y + S.y + F.y);
    body.scale.set(k);
    body.rotation = N.turn * (1 - outCubic(q));
    body.alpha = 1 - smooth(D.gone[0], D.gone[1], w);
    fan.step(b, dt, up);
    if (w >= 1 && !this.folded) {
      this.folded = true;
      fly(this.h.sparks, winLook.streak, this.x, this.y + S.y, D.sparks);
    }
    const on = smooth(S.at - S.s, S.at + this.used * S.lag, b);
    shade.alpha = Q.a * on * (1 - w);
    shade.position.set(row.x, row.y);
    shade.scale.set(Q.kx * lerp(0.4, 1, on), Q.ky); // not-look: it widens with the signs
  }
  /** a blade has clicked into its place: a spark flies off its stone */
  private click(i: number): void {
    const a = this.fan.at(i), r = F.tip * F.k;
    accent("blade");
    haptic("tick");
    fly(this.h.sparks, winLook.streak, this.x + Math.sin(a) * r, this.y + S.y + F.y - Math.cos(a) * r, F.sparks);
  }
  /** the signs of the sum come down one after another, stand, breathe */
  private sum(b: number, x: number, y: number, u: number, crouch: number): void {
    const { row, h } = this, k = lerp(S.k, this.end, smooth(0, 1, u)) * (1 + S.breath * Math.sin(b * S.breathHz)) * (1 + S.near * smooth(0, S.nearS, b - S.at - this.used * S.lag)) * (this.hit < 0 ? 1 : 1 + S.jolt * Math.exp(-this.hit * S.damp) * Math.cos(this.hit * S.hz));
    // the figures without their minus stand in the middle there
    row.position.set(x - (S.w.minus / 2) * k * u, y + S.y * (1 - u));
    row.scale.set(k * (1 + R.stretch * crouch - R.stretch * bell(u)), k * (1 - R.stretch * crouch + R.stretch * bell(u)));
    for (let i = 0; i < MOST; i++) {
      const s = this.signs[i], v = b - S.at - i * S.lag, q = clamp01(v / S.s), after = Math.max(0, v - S.s);
      s.visible = i < this.used && v > 0;
      if (!s.visible) continue;
      s.position.set(this.at[i] * lerp(S.side, 1, q * q), 0);
      s.scale.set(lerp(S.from, 1, q * q) * (1 - S.over * Math.sin(Math.PI * clamp01(after / S.overS)) * (1 - clamp01(after / S.overS))));
      s.alpha = smooth(0, S.inU, q);
      const left = 1 - smooth(R.minus[0], R.minus[1], u);
      if (!i && u > 0) s.scale.set(left);
      if (q < 1 || v - S.s >= this.t - this.was) continue;
      const last = i === this.used - 1;
      accent(last ? "settle" : "tally");
      haptic(last ? "land" : "tick");
      this.fan.strike(Math.atan2(this.at[i], F.tip), F.strike.turn, F.strike.long, F.strike.wide); // the blades over it bend away and spring back
      fly(h.sparks, winLook.streak, x + this.at[i] * k, row.y, last ? S.last : S.streaks);
      if (last) h.lamps(0.6); // not-look: a weaker blow
    }
  }
  /** on the way up its light goes with it: the glow and the star shrink to it, the tail grows with its speed, sparks are left along the way */
  private trail(u: number): void {
    const { row, glow, burst: star, tail, h } = this, F = R.tail, D = U.tail, q = smooth(0, R.lightS, this.up), dx = row.x - this.lx, dy = row.y - this.ly, way = Math.hypot(dx, dy);
    glow.visible = star.visible = true;
    glow.position.set(row.x, row.y);
    star.position.set(row.x, row.y);
    glow.scale.set(lerp(B.glow.k, R.glow.k, q));
    glow.alpha = lerp(B.glow.a, R.glow.a, q);
    star.scale.set(lerp(B.burst.k, R.star, q));
    star.alpha = B.burst.a;
    tail.visible = u > 0 && way > 0;
    this.lx = row.x;
    this.ly = row.y;
    if (!tail.visible) return;
    tail.position.set(row.x, row.y);
    tail.rotation = Math.atan2(dy, dx);
    tail.scale.set(F.long * smooth(0, 0.7, u), F.wide * (1 - u / 2)); // not-look: it is thinner as the sum gets smaller
    tail.alpha = F.a * smooth(0, 0.3, u); // not-look: it comes softly
    this.way += way;
    if (this.way < D.step * 2) return; // not-look: a spark at every second place of the tags' tails
    this.way = 0;
    burst(h.sparks, row.x, row.y, D.dust);
    h.sparks.add({ art: "rl_fm_streak", x: row.x - dx, y: row.y - dy, vx: (dx / way) * D.v, vy: (dy / way) * D.v, g: 0, size: D.size, life: D.life, fade: D.fade, alpha: D.a, align: true });
  }
  /** the light of each strike on its sign; then a light that runs over all of them; the gold glitters */
  private gleams(b: number, dt: number, u: number): void {
    const { row, h } = this, G = S.gleam, all = S.at + this.used * S.lag + S.s, run = b > all ? (((b - all) % G.every) / G.s) * 2 - 1 : 2, half = (this.at[this.used - 1] - this.at[0]) / 2 + S.w.pct;
    for (let i = 0; i < MOST; i++) {
      const s = this.signs[i], g = this.hot[i], v = b - S.at - i * S.lag - S.s, hot = v < 0 ? 0 : 1 - clamp01(v / S.hot), d = (this.at[i] / half - run * G.wide) / 0.4; // not-look: how wide the light is
      g.visible = s.visible && u < 1;
      if (!g.visible) continue;
      g.alpha = Math.min(1, hot + G.a * Math.exp(-d * d) + u);
      g.position.set(row.x + s.x * row.scale.x, row.y);
      g.scale.set(s.scale.x * row.scale.x, s.scale.y * row.scale.y);
    }
    this.glint -= dt;
    if (this.glint > 0 || u > 0 || b < all) return;
    const W = B.twinkle, Q = winLook.glint;
    this.glint = W.every;
    h.sparks.add({ art: "fx_glint", x: this.x + between(-W.x, W.x), y: this.y + S.y + between(-W.y, W.y), vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow * between(0.4, 1), life: Q.life, fade: Q.fade, vr: Q.turn }); // not-look: they differ
    // and a stone of the fan
    const a = this.fan.at(Math.floor(Math.random() * F.n)), r = F.tip * F.k;
    h.sparks.add({ art: "fx_glint", x: this.x + Math.sin(a) * r, y: this.y + S.y + F.y - Math.cos(a) * r, vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow, life: Q.life, fade: Q.fade, vr: Q.turn });
  }
  private land(): void {
    const { h, to } = this, H = R.hit;
    fly(h.sparks, winLook.streak, to.x, to.y, H.streaks);
    h.sparks.add({ art: "rl_glow", x: to.x, y: to.y, vx: 0, vy: 0, g: 0, size: H.glow.size, grow: H.glow.grow, life: H.glow.life, fade: H.glow.fade, tint: N.gold });
    h.lamps(1);
    accent("collect");
    haptic("win");
    this.stop();
  }
}
/** the eye is let go in the frame after its move */
const dtMost = 0.1; // not-look: the longest frame
