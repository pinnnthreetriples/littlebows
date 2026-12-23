// What lies behind a big win and over it: honey cloth, rays that turn against each other, the glow, a great cog wheel; the flash and the
// hoops of a blow. The light only is told which step it is and comes there softly; a blow starts at once and fades.
import { Container, type Sprite, type Texture } from "pixi.js";
import { settings } from "../../../core/quality";
import { reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { clamp01, lerp, mixTint, outBack, outCubic } from "../../../fx/curves";
import { type Cut, disc } from "../cut";
import { bake, middle, part, spr, whiteLight } from "../parts";

const L = bigLook.light, B = bigLook.blow, V = bigLook.velvet, Q = bigLook.shade, C = bigLook.wheel, N = bigLook.pulse.ring, W = reelsLook.stage.w;

/** the dark that closes in from the edges */
export const shade = (): Texture => bake("rl:bigShade", Q.size, Q.size, (c) => {
  const h = Q.size / 2, g = c.createRadialGradient(h, h, 0, h, h, h);
  for (const [o, color] of Q.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, Q.size, Q.size);
  // its two sides go clear: on a wide screen the hall is seen beside it
  c.globalCompositeOperation = "destination-out";
  const m = c.createLinearGradient(0, 0, Q.size, 0);
  for (const [o, color] of Q.melt) m.addColorStop(o, color);
  c.fillStyle = m;
  c.fillRect(0, 0, Q.size, Q.size);
  c.globalCompositeOperation = "source-over";
}, 1); // not-look: a unit left off the picture's clear edge

export class Light {
  /** the dark; the light on it, a blow's too; the wheel; what lies over everything */
  readonly dark = new Container({ label: "bigDark" });
  readonly rays = new Container({ label: "bigRays" });
  readonly wheel: Sprite;
  readonly over = new Container({ label: "bigFlash" });
  private readonly folds = [spr("rl_bw_cloth"), spr("rl_bw_cloth")];
  private readonly edge = middle(shade());
  /** the warm dark under the light: gold on violet cloth would be pink */
  private readonly warm = middle(whiteLight(), 0, L.y);
  /** a breath of a blow over everything */
  private readonly veil = middle(whiteLight(), 0, L.y, B.flash.k[0]);
  private readonly fans: Sprite[];
  private readonly heart = spr("rl_vd_burst");
  private readonly glow = middle(whiteLight());
  /** the light all goes into before the blow */
  private readonly point = middle(whiteLight());
  private readonly flash = middle(whiteLight(), 0, L.y, B.flash.k[0]);
  /** what turns in the point as it gathers light */
  private readonly spark = spr("rl_vd_burst");
  /** the stone in it, that the first title comes out of */
  private readonly gem = spr("rl_gem", 0, L.y);
  private readonly burst = spr("rl_vd_burst");
  private readonly hoops: Cut[];
  /** the rings of the pulse; s since each set off, how strong it is */
  private readonly rings: Cut[];
  private readonly ages: number[] = [];
  private readonly heats: number[] = [];
  private next = 0;
  private readonly a = L.rays.map(() => 0);
  /** how many fans and hoops this phone draws one over another: without the last fan the one before it shines as it would */
  private many: number = L.rays.length;
  private hot = 0;
  private lit = 0;
  /** what a blow has added */
  private kick = 0;
  private spin = 0;
  private seen = 0;
  private wide: number = C.k[0];
  private hue: number = V.tints[0];
  private steel: number = C.tints[0];
  private tier = 0;
  private blow = -1;
  private power = 1;
  /** how much of the light there is: it goes out in the hush */
  private left = 1;
  private clock = 0;
  constructor() {
    this.fans = L.rays.map((r) => {
      const s = spr("rl_bw_rays", 0, L.y, r.k);
      s.tint = r.tint;
      return s;
    });
    this.hoops = Array.from({ length: B.hoop.n }, () => disc(part("rl_bw_hoop"), reelsLook.cut.hoop));
    this.rings = Array.from({ length: N.n }, () => disc(part("rl_bw_hoop"), reelsLook.cut.hoop));
    for (const r of this.rings) r.tint = N.tint;
    this.wheel = spr("rl_sc_wheel", 0, C.y);
    this.heart.y = this.glow.y = this.point.y = this.spark.y = this.burst.y = L.y;
    this.heart.tint = L.heart.tint;
    this.glow.tint = L.glow.tint;
    this.point.tint = L.heart.tint;
    this.flash.tint = this.veil.tint = B.flash.tint;
    this.warm.tint = L.warm.tint;
    this.burst.tint = B.burst.tint;
    for (const h of this.hoops) h.tint = B.hoop.tint;
    for (const s of [...this.fans, this.heart, this.glow, this.point, this.spark, this.flash, this.veil, this.burst, ...this.hoops, ...this.rings]) s.blendMode = "add";
    this.dark.addChild(...this.folds, this.warm, this.edge);
    this.rays.addChild(this.glow, ...this.fans, this.heart, this.flash, this.burst, ...this.hoops, ...this.rings, this.point, this.spark);
    this.over.addChild(this.veil);
    // the last of them: it is no light, so that it goes with the titles over it
    this.rays.addChild(this.gem);
    this.hide();
  }
  place(tall: number, wide: number): void {
    const h = tall + 2 * V.over, x = wide > V.wide ? V.side : V.x;
    this.edge.setSize(W * Q.wide, h * Q.tall);
    this.folds.forEach((s, i) => {
      s.setSize(V.w, h);
      s.scale.x *= i ? 1 : -1;
      s.x = (i ? 1 : -1) * (V.w / 2 + x);
    });
  }
  hide(): void {
    this.blow = -1;
    this.kick = this.seen = this.hot = this.lit = 0;
    this.left = 1;
    this.a.fill(0);
    for (let i = 0; i < N.n; i++) this.ages[i] = N.s;
    this.dark.visible = this.rays.visible = this.wheel.visible = this.over.visible = false;
    for (const s of [...this.rays.children, ...this.over.children]) s.visible = false;
  }
  open(): void {
    this.hide();
    this.tier = 0;
    this.many = settings().rays;
    this.hue = V.tints[0];
    this.steel = C.tints[0];
    this.warm.alpha = 0;
    this.dark.visible = this.rays.visible = this.over.visible = true;
  }
  /** the light of the step `tier` bursts out at `x`, `y`; `k`: how hard */
  bang(tier: number, x: number, y: number, k: number): void {
    this.tier = tier;
    this.blow = 0;
    this.power = k;
    this.kick = Math.max(this.kick, k);
    this.spin = C.kick * k;
    this.glow.visible = this.heart.visible = true;
    this.burst.position.set(x, y);
    this.flash.position.set(x, y);
    for (const h of this.hoops) h.position.set(x, y);
  }
  /** a lesser swell: a hundred, the sum that stands */
  swell(k: number): void {
    this.kick = Math.max(this.kick, k);
  }
  /** a beat: a ring runs out from `y`; `heat`: how strong, 0..1 */
  ring(y: number, heat: number): void {
    const i = this.next++ % N.n;
    this.ages[i] = 0;
    this.heats[i] = heat;
    this.rings[i].y = y;
  }
  private widen(dt: number): void {
    for (let i = 0; i < N.n; i++) {
      const r = this.rings[i], u = clamp01((this.ages[i] += dt) / N.s), h = this.heats[i];
      r.alpha = lerp(N.a[0], N.a[1], h) * (1 - u) * (1 - u);
      r.visible = r.alpha > bigLook.faint;
      if (!r.visible) continue;
      r.scale.set(lerp(N.from, lerp(N.to[0], N.to[1], h), outCubic(u)));
    }
  }
  /** `dark`: how dark it is, 0..1; `charge`: how much light the point has drawn in before a blow, at `py`; `hush`: whether the light is held back; `out`: how far it all has gathered into a point */
  step(dt: number, dark: number, charge: number, py: number, hush: boolean, out: number): void {
    this.clock += dt;
    const { tier } = this, u = 1 - Math.exp(-dt * L.rate);
    this.dark.alpha = dark;
    this.dark.visible = dark > 0;
    this.left = lerp(this.left, hush ? L.hush.left : 1, 1 - Math.exp(-dt * (hush ? L.hush.rate : L.hush.back)));
    this.kick *= Math.exp(-dt * L.damp);
    this.hue = mixTint(this.hue, V.tints[tier], u);
    for (let i = 0; i < 2; i++) this.folds[i].tint = this.hue;
    if (this.glow.visible) this.shine(dt, u, out);
    this.cog(dt, u, out);
    this.gathering(charge, py, hush ? L.hush.star : 1);
    this.bow(dt);
    this.widen(dt);
  }
  private shine(dt: number, u: number, out: number): void {
    const { tier, clock } = this, beat = Math.sin(clock * L.glow.hz), swell = 1 + L.kick * this.kick, left = Math.max(0, 1 - out) * this.left, K = L.warm;
    for (let i = 0; i < Math.min(this.many, this.fans.length); i++) {
      const r = L.rays[i], s = this.fans[i], full = i === this.many - 1 && i < this.fans.length - 1 ? Math.max(r.a[tier], L.rays[i + 1].a[tier]) : r.a[tier];
      this.a[i] = lerp(this.a[i], full, u);
      s.alpha = Math.min(1, this.a[i] * swell * left);
      s.visible = s.alpha > bigLook.few;
      s.rotation += dt * r.turn * (1 + this.spin);
      s.scale.set(r.k * lerp(1, swell, 0.5) * lerp(1, 0.3, out)); // not-look: half of the swell; what is left of it when it has gathered
    }
    this.hot = lerp(this.hot, L.heart.a[tier], u);
    this.lit = lerp(this.lit, L.glow.a[tier], u);
    this.heart.alpha = Math.min(1, this.hot * swell * left);
    this.heart.rotation -= dt * L.heart.turn;
    this.heart.scale.set(L.heart.k * swell);
    this.glow.alpha = Math.min(1, this.lit * swell * (1 + L.glow.breath * beat) * left);
    this.glow.scale.set(L.glow.k * (1 + L.glow.breath * beat));
    this.warm.alpha = lerp(this.warm.alpha, K.a[tier] * Math.max(0, 1 - out), Math.min(1, u * K.rate));
    this.warm.visible = this.warm.alpha > bigLook.few;
    this.heart.renderable = this.heart.alpha > bigLook.few; // `visible` says that the light burns at all
    this.glow.renderable = this.glow.alpha > bigLook.few;
    this.warm.scale.set(lerp(this.warm.scale.x, K.k[tier], u), lerp(this.warm.scale.y, K.k[tier] * K.tall, u));
  }
  /** the point that draws the light in */
  private gathering(charge: number, py: number, big: number): void {
    const { point, spark, clock } = this, P = bigLook.suck;
    point.visible = spark.visible = charge > 0;
    if (!point.visible) return;
    point.y = spark.y = py;
    point.alpha = charge * charge;
    point.scale.set(P.point * big * charge * charge * (1 + L.glow.breath * Math.sin(clock * P.flicker)));
    spark.alpha = charge;
    spark.scale.set(P.star * big * charge * charge);
    spark.rotation = clock * P.starTurn;
  }
  /** the first title's stone: it turns and grows with the light (`charge`), then opens (`birth`: how far the title has come out of it) */
  jewel(charge: number, birth: number): void {
    const { gem } = this, G = bigLook.gem;
    gem.visible = charge > 0 && birth < 1;
    if (!gem.visible) return;
    gem.alpha = 1 - birth * birth;
    gem.scale.set(G.k * outBack(charge, G.over) * lerp(1, G.open + 1, birth * birth));
    gem.rotation = G.turn * charge * charge;
  }
  /** the wheel comes with the last step */
  private cog(dt: number, u: number, out: number): void {
    const { wheel, tier } = this;
    this.spin *= Math.exp(-dt * L.damp);
    this.seen = lerp(this.seen, C.a[tier], u);
    this.steel = mixTint(this.steel, C.tints[tier], u);
    wheel.visible = this.seen > bigLook.few && out < 1;
    if (!wheel.visible) return;
    wheel.alpha = Math.min(1, this.seen * lerp(1, this.left, 0.5)) * Math.max(0, 1 - out); // not-look: the hush takes half of it
    wheel.tint = this.steel;
    wheel.rotation += dt * C.turn * (1 + this.spin);
    this.wide = lerp(this.wide, C.k[tier], u);
    wheel.scale.set(this.wide * lerp(C.from, 1, Math.min(1, this.seen * 1.2)) * (1 - out / 2)); // not-look: it has its size a little before its colour
  }
  /** the blow's own light */
  private bow(dt: number): void {
    if (this.blow < 0) return;
    this.blow += dt;
    const { tier, blow, flash, burst, veil, power } = this, F = B.flash, f = clamp01(blow / F.s), v = clamp01(blow / F.overS), b = clamp01(blow / B.burst.s[tier]), H = B.hoop;
    flash.visible = f < 1;
    flash.alpha = Math.min(1, F.a[tier] * power) * (1 - f) * (1 - f);
    flash.scale.set(F.k[tier]);
    veil.visible = v < 1;
    veil.alpha = F.over * power * (1 - v);
    burst.visible = b < 1;
    burst.alpha = B.burst.a * Math.min(1, power) * (1 - b) * (1 - b);
    burst.scale.set(lerp(B.burst.from, B.burst.to[tier], outCubic(b)) * lerp(0.6, 1, Math.min(1, power))); // not-look: a weak one is not much smaller
    burst.rotation = b * B.burst.turn;
    let live = f < 1 || b < 1;
    for (let i = 0; i < this.hoops.length; i++) {
      const h = this.hoops[i], r = clamp01((blow - i * H.lag) / H.s);
      h.alpha = H.a * Math.min(1, power) * (1 - r) * (1 - r);
      h.visible = r > 0 && h.alpha > bigLook.faint && i < (power >= 1 ? Math.min(H.n, this.many) : 1);
      h.scale.set(lerp(H.from, H.to[tier], outCubic(r)));
      if (r < 1) live = true;
    }
    if (!live) this.blow = -1;
  }
}
