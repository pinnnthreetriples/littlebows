// A won discount: the three small fans wind into one place and strike together, a great fan of cards leaps out of the blow in a burst of light and opens
// blade by blade (saleFan.ts), «−25 %» is hammered before it in gold, sign by sign, with no plate under it. They stand there till the red page's shade
// has covered them (saleOver.ts). A tap hurries it. Every value is a function of the time since the fans set off.
import { Container, Rectangle, type Sprite } from "pixi.js";
import { accent } from "../../core/sound";
import { haptic } from "../../core/telegram";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { bell, clamp01, hump, lerp, outBack, outCubic, smooth, TAU } from "../../fx/curves";
import { type Emitter, fly } from "../../fx/particles";
import { burst, part, spr } from "./parts";
import { Fan } from "./saleFan";
import type { WinShow } from "./win/show";
import { winLook } from "../../design/parts/reelsWin";

const L = prizeLook, U = L.unite, B = L.born, S = B.sum, F = B.fan, N = L.colors, STAGE = reelsLook.stage.w, MOST = 4, TAGS = reelsLook.cols.length;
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
  private readonly core = spr("rl_glow");
  private readonly spark = spr("rl_vd_burst");
  private readonly flash = spr("rl_glow");
  private readonly hoops = B.hoops.map(() => spr("rl_bw_hoop"));
  private n = 0;
  private used = 0;
  private t = OFF;
  private was = OFF;
  private blown = false;
  /** how quick it goes: a tap hurries it, and `run` comes to it */
  private pace = 1;
  private run = 1;
  /** when the sum has stood long enough; who waits for it */
  private stood = 0;
  private waits: (() => void) | null = null;
  /** where a tap hurries it: over the console, which still answers */
  private readonly area = new Rectangle(-STAGE, 0, 3 * STAGE, 0);
  private pull = 0;
  private glint = 0;
  x = STAGE / 2;
  y = 0;
  constructor(private readonly h: RevealHost) {
    const adds = [this.glow, this.rays, this.burst, this.core, this.spark, this.flash, ...this.hoops];
    for (const s of adds) s.blendMode = "add";
    this.glow.tint = N.amber;
    this.flash.tint = N.cream;
    this.rays.tint = N.gold;
    this.core.tint = this.burst.tint = this.spark.tint = N.warm;
    for (const s of this.hoops) s.tint = N.gold;
    this.dusk.tint = B.dusk.tint;
    this.back.addChild(this.dusk, this.glow, this.rays, this.burst);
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
    this.body.eventMode = "static";
    this.body.on("pointerdown", () => void (this.pace = L.hurry.k));
    this.show(false);
  }
  /** its great fan: the cards come with the pictures of the stage */
  make(): void {
    this.fan = new Fan(prizeLook.born.fan, (i) => this.click(i));
    this.body.addChildAt(this.fan.body, TAGS);
  }
  place(top: number, bottom: number): void {
    this.y = lerp(top, bottom, U.y);
    this.area.height = bottom - reelsLook.console.h * reelsLook.console.k;
  }
  private show(on: boolean): void {
    this.back.visible = this.body.visible = this.lights.visible = on;
  }
  get on(): boolean {
    return this.t >= 0;
  }
  /** The winners' tags are its own now. */
  begin(percent: number, win: WinShow): void {
    this.n = win.prizes((i, x, y, k, turn) => {
      const q = this.tags[i];
      q.x = q.lx = x;
      q.y = q.ly = y;
      q.k = k;
      q.turn = turn;
      q.way = 0;
    });
    this.pace = this.run = 1;
    this.write(percent);
    // the signs' light waits for the signs: it stood in the stage's corner while the tags wound in
    for (const g of this.hot) g.visible = false;
    this.t = this.was = 0;
    this.pull = this.glint = 0;
    this.fan.start();
    this.blown = false;
    // nothing of the sum is seen before the blow
    for (let i = 0; i < MOST; i++) this.signs[i].visible = this.hot[i].visible = false;
    this.show(true);
    this.step(0);
    this.stood = U.s + S.at + this.used * S.lag + B.hold;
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
  stop(): void {
    this.t = OFF;
    this.show(false);
    this.h.camera(0, 0, 0);
    this.waits = null;
  }

  // ---- every frame ----
  step(real: number): void {
    if (this.t < 0) return;
    this.run += (this.pace - this.run) * Math.min(1, real * L.hurry.ease);
    const dt = real * this.run;
    this.was = this.t;
    this.t += dt;
    const { t } = this, b = t - U.s;
    if (this.waits && this.t >= this.stood) {
      this.waits();
      this.waits = null;
    }
    if (b < 0) this.gather(t, dt);
    else if (!this.blown) this.blow();
    const on = b >= 0;
    for (let i = 0; i < TAGS; i++) this.tags[i].s.visible = !on && i < this.n;
    this.fan.visible = this.shade.visible = this.row.visible = on;
    this.light(t, b);
    if (!on) return;
    this.sum(b);
    this.spread(b, dt);
    this.gleams(b, dt);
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
  private light(t: number, b: number): void {
    const { glow, burst: star, rays, core, spark, flash, x, y } = this, C = U.core, on = clamp01(b / B.burst.inS), w = b < 0 ? (t / U.s) ** 2 * lerp(1, C.least, smooth(-C.breath[0], -C.breath[1], b)) : 0, beat = 1 + 0.2 * Math.sin(t * C.hz) * w; // not-look: it trembles a fifth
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
    dusk.alpha = V.a * smooth(-U.s, V.inS, b);
    dusk.scale.set(V.kx, V.ky);
    dusk.position.set(x, y);
    glow.visible = star.visible = rays.visible = b >= 0;
    if (glow.visible) {
      for (const s of this.back.children) s.position.set(x, y - S.y / 2);
      glow.scale.set(B.glow.k * (1 + B.burst.breath * Math.sin(t * B.burst.hz)));
      glow.alpha = B.glow.a * on;
      star.scale.set(B.burst.k * (1 + B.burst.pop * Math.exp(-b * B.burst.popOut)) * lerp(B.burst.from, 1, outBack(on)) * (1 + B.burst.breath * Math.sin(t * B.burst.hz)));
      star.rotation = t * B.burst.turn;
      star.alpha = B.burst.a;
      rays.scale.set(B.rays.k * lerp(B.rays.from, 1, outCubic(b / B.rays.s)));
      rays.rotation = t * B.rays.turn;
      rays.alpha = B.rays.a * on;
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
  }
  /** the fan under the sum: it leaps out of the blow shut and half turned, opens, and stands behind the sum */
  private spread(b: number, dt: number): void {
    const { fan, shade, row } = this, N = F.born, Q = F.shade, { body } = fan, q = clamp01(b / N.s), k = F.k * lerp(N.from, 1, outBack(q, N.over));
    body.position.set(this.x, this.y + S.y + F.y);
    body.scale.set(k);
    body.rotation = N.turn * (1 - outCubic(q));
    fan.step(b, dt);
    const on = smooth(S.at - S.s, S.at + this.used * S.lag, b);
    shade.alpha = Q.a * on;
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
  private sum(b: number): void {
    const { row, h, x } = this, k = S.k * (1 + S.breath * Math.sin(b * S.breathHz)) * (1 + S.near * smooth(0, S.nearS, b - S.at - this.used * S.lag));
    row.position.set(x, this.y + S.y);
    row.scale.set(k);
    for (let i = 0; i < MOST; i++) {
      const s = this.signs[i], v = b - S.at - i * S.lag, q = clamp01(v / S.s), after = Math.max(0, v - S.s);
      s.visible = i < this.used && v > 0;
      if (!s.visible) continue;
      s.position.set(this.at[i] * lerp(S.side, 1, q * q), 0);
      s.scale.set(lerp(S.from, 1, q * q) * (1 - S.over * Math.sin(Math.PI * clamp01(after / S.overS)) * (1 - clamp01(after / S.overS))));
      s.alpha = smooth(0, S.inU, q);
      if (q < 1 || v - S.s >= this.t - this.was) continue;
      const last = i === this.used - 1;
      accent(last ? "settle" : "tally");
      haptic(last ? "land" : "tick");
      this.fan.strike(Math.atan2(this.at[i], F.tip), F.strike.turn, F.strike.long, F.strike.wide); // the blades over it bend away and spring back
      fly(h.sparks, winLook.streak, x + this.at[i] * k, row.y, last ? S.last : S.streaks);
      if (last) h.lamps(0.6); // not-look: a weaker blow
    }
  }
  /** the light of each strike on its sign; then a light that runs over all of them; the gold glitters */
  private gleams(b: number, dt: number): void {
    const { row, h } = this, G = S.gleam, all = S.at + this.used * S.lag + S.s, run = b > all ? (((b - all) % G.every) / G.s) * 2 - 1 : 2, half = (this.at[this.used - 1] - this.at[0]) / 2 + S.w.pct;
    for (let i = 0; i < MOST; i++) {
      const s = this.signs[i], g = this.hot[i], v = b - S.at - i * S.lag - S.s, hot = v < 0 ? 0 : 1 - clamp01(v / S.hot), d = (this.at[i] / half - run * G.wide) / 0.4; // not-look: how wide the light is
      g.visible = s.visible;
      if (!g.visible) continue;
      g.alpha = Math.min(1, hot + G.a * Math.exp(-d * d));
      g.position.set(row.x + s.x * row.scale.x, row.y);
      g.scale.set(s.scale.x * row.scale.x, s.scale.y * row.scale.y);
    }
    this.glint -= dt;
    if (this.glint > 0 || b < all) return;
    const W = B.twinkle, Q = winLook.glint;
    this.glint = W.every;
    h.sparks.add({ art: "fx_glint", x: this.x + between(-W.x, W.x), y: this.y + S.y + between(-W.y, W.y), vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow * between(0.4, 1), life: Q.life, fade: Q.fade, vr: Q.turn }); // not-look: they differ
    // and a stone of the fan
    const a = this.fan.at(Math.floor(Math.random() * F.n)), r = F.tip * F.k;
    h.sparks.add({ art: "fx_glint", x: this.x + Math.sin(a) * r, y: this.y + S.y + F.y - Math.cos(a) * r, vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow, life: Q.life, fade: Q.fade, vr: Q.turn });
  }
}
/** the eye is let go in the frame after its move */
const dtMost = 0.1; // not-look: the longest frame
