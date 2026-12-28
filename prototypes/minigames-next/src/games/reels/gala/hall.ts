// The hall in which a gift comes out: the dark, a light behind the gift with two wheels of rays, four lights of the theatre that look for it and find it, the blow (a flash, a burst, rings),
// paper out of both lower corners, gold dust from the arch, rockets. The same for every gift, each in its own colour. All of it is made once; a frame only moves it.
import { Container, Texture } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { galaLook, type Gift, type Hue } from "../../../design/parts/reelsGala";
import { winLook } from "../../../design/parts/reelsWin";
import { approach, clamp01, lerp, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { type Emitter, fly, scaled } from "../../../fx/particles";
import { beam, disc } from "../cut";
import { middle, part, spr } from "../parts";

const G = galaLook, D = G.dusk, L = G.glow, Y = G.rays, B = G.beams, X = G.bang, P = G.paper, R = G.rain, W = G.wink, F = G.rockets, MID = reelsLook.stage.w / 2, NEVER = Infinity;
const between = (a: number, b: number): number => a + Math.random() * (b - a);

export interface HallHost {
  sparks: Emitter; coins: Emitter;
  quake: (k: number) => void; lamps: (k: number) => void;
}

export class Hall {
  /** the dark over the reels: it lies under the arch */
  readonly dark = middle(Texture.WHITE);
  /** what the gift stands before; the light of the blow, over it */
  readonly back = new Container({ label: "galaBack" });
  readonly lights = new Container({ label: "galaLights" });
  private readonly glow = spr("rl_glow");
  private readonly wheels = [spr("rl_bw_rays"), spr("rl_bw_rays")] as const;
  private readonly beams = B.at.map(() => beam());
  private readonly star = spr("rl_vd_burst");
  private readonly flash = spr("rl_glow");
  private readonly hoops = Array.from({ length: X.hoops.n }, () => disc(part("rl_bw_hoop"), reelsLook.cut.hoop));
  private hue: Hue = G.hues.stars;
  /** the field: its top, the console's edge */
  private top = 0;
  private low = 0;
  /** where the gift is */
  x: number = MID;
  y = 0;
  /** how strong all of it is, 0..1; a small win's: no dark, no lights of the hall */
  private power = 1;
  private small = false;
  /** the gift has a light and rays of its own: only the lights of the hall are lit */
  bare = false;
  /** how deep the dark is to be, how deep it is */
  deep = 0;
  private depth = 0;
  /** the lights go down with the gift's breath, 0..1 */
  hush = 0;
  /** s since: it opened; the lights have been told where it is; the blow; it goes */
  private t = NEVER;
  private found = NEVER;
  private blow = NEVER;
  private out = NEVER;
  private clock = 0;
  /** volleys of paper that are still to come, how strong; s of gold dust that is left; rockets */
  private shots = NEVER;
  private volley = 0;
  private rains = 0;
  private drop = 0;
  private salvo = 0;
  private wait = 0;
  constructor(private readonly h: HallHost) {
    this.dark.tint = D.tint;
    for (const s of [this.glow, ...this.wheels, ...this.beams, this.star, this.flash, ...this.hoops]) s.blendMode = "add";
    this.back.addChild(this.glow, ...this.wheels, ...this.beams, this.star);
    this.lights.addChild(...this.hoops, this.flash);
    this.back.eventMode = this.lights.eventMode = this.dark.eventMode = "none";
    this.show(false);
  }
  private show(on: boolean): void {
    this.back.visible = this.lights.visible = on;
    if (!on) this.dark.visible = false;
  }
  get on(): boolean {
    return this.t < NEVER;
  }
  place(top: number, low: number): void {
    this.y += (top + low - this.top - this.low) / 2;
    this.top = top;
    this.low = low;
    this.dark.position.set(MID, (top + low) / 2);
    this.dark.setSize(2 * MID, low - top + 2 * D.over);
  }
  private dress(gift: Gift): void {
    const H = (this.hue = G.hues[gift]);
    this.glow.tint = H.glow;
    this.wheels[0].tint = H.rays[0];
    this.wheels[1].tint = H.rays[1];
    this.beams.forEach((b, i) => (b.tint = H.beams[i % 2]));
    for (const h of this.hoops) h.tint = H.hoop;
    this.star.tint = H.hoop;
  }
  /** The hall opens for a gift that will stand at (x, y); `power`: how strong its light is, `deep`: how dark it gets at first. */
  open(gift: Gift, x: number, y: number, power = 1, deep: number = D.first): void {
    this.dress(gift);
    this.x = x;
    this.y = y;
    this.power = power;
    this.deep = deep;
    this.small = this.bare = false;
    this.t = this.hush = this.depth = this.rains = this.salvo = 0;
    this.found = this.blow = this.out = this.shots = NEVER;
    this.show(true);
    this.step(0);
  }
  /** a small win: a ring and a turning burst behind its number */
  wink(gift: Gift, x: number, y: number, power: number): void {
    this.open(gift, x, y, power, 0);
    this.small = true;
    this.blow = 0;
    this.step(0);
  }
  /** the lights of the hall know where the gift is: all of them swing to it */
  find(): void {
    if (this.found === NEVER) this.found = 0;
  }
  /** the gift is there; `k`: how hard; `paper`: how much of it flies */
  bang(k = 1, paper = 1): void {
    const { h } = this;
    if (this.t === NEVER) return;
    this.find();
    this.blow = this.hush = 0;
    h.quake(X.quake * k);
    h.lamps(X.lamps);
    fly(h.sparks, winLook.streak, this.x, this.y, X.streaks * k);
    if (paper > 0) this.shoot(paper);
  }
  /** the lights of the hall sweep once more: the gift has a blow of its own */
  kick(): void {
    if (this.on) this.blow = 0;
  }
  /** paper out of both corners, in volleys, and gold dust from the arch */
  shoot(k: number): void {
    this.shots = this.volley = 0;
    this.share = k;
    this.rains = R.s * k;
  }
  private share = 1;
  /** so many rockets go up one after another */
  fire(n: number): void {
    this.salvo += n;
    this.wait = 0;
  }
  /** The gift has a light of its own from now on: under the flash of the blow the lights of the hall go out, its dark stays (both together were nine draw calls of a frame). */
  dim(): void {
    this.back.visible = false;
  }
  /** the light comes back */
  close(): void {
    if (this.out === NEVER && this.on) this.out = 0;
    this.salvo = 0;
    this.shots = NEVER;
    this.rains = 0;
  }
  stop(): void {
    this.t = NEVER;
    this.show(false);
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.t === NEVER) return;
    this.t += dt;
    this.clock += dt;
    this.found += dt;
    this.blow += dt;
    this.out += dt;
    const left = this.out < NEVER ? 1 - smooth(0, D.outS, this.out) : 1;
    if (left <= 0 || (this.small && this.blow >= W.s)) return this.stop();
    if (this.small) return this.winks(left);
    this.depth = approach(this.depth, this.deep, D.rate, dt);
    this.behind(dt, left);
    if (this.back.visible) this.look(left);
    this.bow(left);
    this.air(dt);
  }
  private behind(dt: number, left: number): void {
    const { dark, glow, x, y, power, t, hush } = this, lit = this.blow < NEVER ? outCubic(this.blow / L.s) : 0, dim = left * (1 - hush), beat = 1 + L.breath * Math.sin(this.clock * L.hz);
    dark.alpha = this.depth * left;
    dark.visible = dark.alpha > G.few;
    glow.position.set(x, y);
    glow.scale.set(lerp(L.k[0], L.k[1], lit) * beat);
    glow.alpha = lerp(L.a[0], L.a[1], lit) * power * dim * clamp01(t / L.s);
    glow.visible = glow.alpha > G.few && !this.bare;
    const kick = this.blow < NEVER ? (1 - clamp01(this.blow / Y.kickS)) ** 2 : 0, open = this.blow < NEVER ? lerp(Y.from, 1, outBack(this.blow / Y.s, Y.over)) : Y.from + Y.before; // not-look: a little of them before the blow
    for (let i = 0; i < this.wheels.length; i++) {
      const s = this.wheels[i];
      s.position.set(x, y);
      s.scale.set(Y.k[i] * open);
      s.rotation += Y.turn[i] * (1 + Y.kick * kick) * dt;
      s.alpha = Y.a[i] * power * dim * (this.blow < NEVER ? 1 : Y.before * clamp01(t / L.s));
      s.visible = s.alpha > G.few && !this.bare;
    }
  }
  /** the lights of the hall: they swing over the field, find the gift, stay on it; after the blow they sweep once more */
  private look(left: number): void {
    const { x, y, power, clock } = this, u = outBack(clamp01(this.found / B.findS)), on = clamp01(this.t / B.inS) * left * (1 - this.hush), kick = this.blow < NEVER ? 1 - smooth(0, B.kickS, this.blow) : 0;
    for (let i = 0; i < this.beams.length; i++) {
      const s = this.beams[i], A = B.at[i], x0 = MID + A.x, y0 = A.up ? this.top - B.over : this.low + B.over, dx = x - x0, dy = y - y0, way = -Math.atan2(dx, dy), sweep = A.swing * Math.sin(clock * A.hz + A.late), own = B.sway * Math.sin(clock * B.swayHz + A.late);
      s.alpha = lerp(B.a, B.lit, u) * power * on * (1 + B.kick * kick);
      s.visible = s.alpha > G.few;
      if (!s.visible) continue;
      s.position.set(x0, y0);
      s.rotation = way + lerp(sweep, own * (1 + 4 * kick), u);
      s.scale.set((B.wide * lerp(0.7, 1, u)) / s.texture.width, (Math.hypot(dx, dy) * B.past) / s.texture.height); // not-look: they are narrower as they look for it
    }
  }
  private bow(left: number): void {
    const { star, flash, hoops, x, y, power, blow: t } = this, S = X.star, Q = X.flash, H = X.hoops, u = t / S.s, f = t / Q.s;
    star.visible = u < 1 && !this.bare;
    if (star.visible) {
      star.position.set(x, y);
      star.scale.set(lerp(S.from, S.to, outCubic(u)) * lerp(0.6, 1, power)); // not-look: a small one is not much smaller
      star.rotation = S.turn * u;
      star.alpha = S.a * (1 - u) ** 2 * left;
    }
    flash.visible = f < 1 && !this.bare;
    if (flash.visible) {
      flash.position.set(x, y);
      flash.scale.set(lerp(Q.from, Q.k, outCubic(f)) * power);
      flash.alpha = Q.a * (1 - f) ** 2 * left;
    }
    for (let i = 0; i < hoops.length; i++) this.ring(i, this.bare ? 1 : (t - i * H.lag) / H.s, H.from, H.to[i] * lerp(0.7, 1, power), H.a * left); // not-look: as above
  }
  private ring(i: number, u: number, from: number, to: number, a: number): void {
    const s = this.hoops[i];
    s.visible = u > 0 && u < 1;
    if (!s.visible) return;
    s.position.set(this.x, this.y);
    s.scale.set(lerp(from, to, outCubic(u)));
    s.alpha = a * (1 - u) ** 2;
  }
  private winks(left: number): void {
    const { star, power, x, y } = this, [wheel, other] = this.wheels, u = clamp01(this.blow / W.s), a = left * power, H = W.hoop;
    this.dark.visible = this.glow.visible = other.visible = this.flash.visible = false;
    for (let i = 0; i < this.beams.length; i++) this.beams[i].visible = false;
    wheel.visible = star.visible = true;
    wheel.position.set(x, y);
    wheel.scale.set(W.rays.k * outBack(u * 3)); // not-look: it is open in a third of the time
    wheel.rotation = u;
    wheel.alpha = W.rays.a * a * (1 - u);
    star.position.set(x, y);
    star.scale.set(lerp(W.star.from, W.star.to, outCubic(u)));
    star.rotation = -u;
    star.alpha = W.star.a * a * (1 - u) ** 2;
    this.ring(0, u, H.from, H.to, H.a * a);
    this.ring(1, u * 1.3 - 0.2, H.from, H.to / 1.5, H.a * a); // not-look: a little after it, smaller
    this.hoops[2].visible = false;
  }

  // ---- what flies ----
  private air(dt: number): void {
    if (this.shots < NEVER) {
      this.shots += dt;
      while (this.volley < P.volleys.length && this.shots >= P.volleys[this.volley]) this.cannon(this.volley++);
      if (this.volley === P.volleys.length) this.shots = NEVER;
    }
    if (this.rains > 0) {
      this.rains -= dt;
      for (this.drop -= dt; this.drop <= 0; this.drop += R.every / scaled(100) * 100) this.dust(); // not-look: as many as this phone draws of a hundred
    }
    if (this.salvo > 0 && (this.wait -= dt) <= 0) {
      this.salvo--;
      this.wait = F.lag;
      this.rocket();
    }
  }
  /** one volley, half of it from each corner */
  private cannon(nth: number): void {
    const { coins } = this.h, { paper } = this.hue, high = Math.min(1, Math.sqrt((this.low - this.top) / P.tall));
    for (let i = 0, m = scaled((P.n * this.share) / (1 + nth / 2)); i < m; i++) { // not-look: each volley is lighter
      const d = i % 2 ? 1 : -1, a = P.lean * d + between(-P.spread, P.spread), v = high * between(P.v, P.vMax), ribbon = i % P.ribbon === 0, star = !ribbon && i % P.star === 0, size = between(P.size, P.sizeMax);
      coins.add({
        art: ribbon ? P.ribbons[(i / P.ribbon) % P.ribbons.length | 0] : star ? "rl_star" : "rl_w_bit", x: MID - d * P.x, y: this.low + P.down, vx: Math.sin(a) * v, vy: -Math.cos(a) * v, g: P.g, drag: P.drag, size: ribbon ? size * P.ribbonK : size,
        life: P.life * between(0.7, 1), fade: P.fade, sway: P.sway, flipY: ribbon, vf: star ? 0 : between(P.flip, P.flipMax), tint: ribbon || star ? 0xffffff : paper[i % paper.length], // not-look: no tint for what is painted; they do not go out together
      });
    }
  }
  private dust(): void {
    this.h.sparks.add({ art: Math.random() < 0.5 ? "fx_glint" : "rl_star", x: MID + between(-1, 1) * MID, y: this.top - R.over, vx: 0, vy: between(R.v, R.vMax), g: R.g, size: between(R.size, R.sizeMax), life: R.life, fade: R.fade, sway: R.sway });
  }
  /** a rocket opens high at a side */
  private rocket(): void {
    const { sparks } = this.h, d = this.salvo % 2 ? 1 : -1, x = MID + d * between(F.x[0], F.x[1]), y = this.top + between(F.y[0], F.y[1]), tint = F.tints[this.salvo % F.tints.length], n = scaled(F.n0), turn = Math.random();
    sparks.add({ art: "rl_vd_burst", tint, x, y, g: 0, vr: 0, size: F.flash, grow: 0.6, life: 0.36, fade: 3 }); // not-look: a short flash
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + turn, v = F.v * (i % 2 ? 1 : 0.6); // not-look: two rings
      sparks.add({ art: "rl_fm_streak", tint: i % 3 ? tint : 0xffffff, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: F.g, drag: F.drag, size: between(F.size[0], F.size[1]), life: F.life * between(0.7, 1), fade: F.fade, align: true }); // not-look: every third is white
    }
  }
}
