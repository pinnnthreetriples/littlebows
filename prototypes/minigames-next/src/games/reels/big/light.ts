// What lies behind a big win and over it: dark velvet, rays that turn against each other, the glow, a great cog wheel; the flash and the
// hoops of a blow. The light only is told which step it is and comes there softly; a blow starts at once and fades.
import { Container, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { clamp01, lerp, mixTint, outCubic } from "../../../fx/curves";
import { bake, middle, spr, whiteLight } from "../parts";

const L = bigLook.light, B = bigLook.blow, V = bigLook.velvet, Q = bigLook.shade, C = bigLook.wheel, W = reelsLook.stage.w;

/** the dark that closes in from the edges */
const shade = (): Texture => bake("rl:bigShade", Q.size, Q.size, (c) => {
  const h = Q.size / 2, g = c.createRadialGradient(h, h, 0, h, h, h);
  for (const [o, color] of Q.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, Q.size, Q.size);
}, 1); // not-look: a unit left off the picture's clear edge

export class Light {
  /** the dark; the light on it; the wheel; what flashes over everything */
  readonly dark = new Container({ label: "bigDark" });
  readonly rays = new Container({ label: "bigRays" });
  readonly wheel: Sprite;
  readonly over = new Container({ label: "bigFlash" });
  private readonly folds = [spr("rl_velvet"), spr("rl_velvet")];
  private readonly edge = middle(shade());
  private readonly fans: Sprite[];
  private readonly heart = spr("rl_vd_burst");
  private readonly glow = middle(whiteLight());
  /** the light all goes into before the blow */
  private readonly point = middle(whiteLight());
  private readonly flash = middle(whiteLight(), 0, 0, B.flash.k);
  /** what turns in the point as it gathers light */
  private readonly spark = spr("rl_vd_burst");
  private readonly burst = spr("rl_vd_burst");
  private readonly hoops: Sprite[];
  private readonly a = L.rays.map(() => 0);
  private hot = 0;
  private lit = 0;
  /** what a blow has added */
  private kick = 0;
  private spin = 0;
  private seen = 0;
  private hue: number = V.tints[0];
  private steel: number = C.tints[0];
  private tier = 0;
  private blow = -1;
  private clock = 0;
  constructor() {
    this.fans = L.rays.map((r) => {
      const s = spr("rl_bw_rays", 0, L.y, r.k);
      s.tint = r.tint;
      return s;
    });
    this.hoops = Array.from({ length: B.hoop.n }, () => spr("rl_bw_hoop"));
    this.wheel = spr("rl_sc_wheel", 0, C.y);
    this.heart.y = this.glow.y = this.point.y = this.spark.y = this.burst.y = L.y;
    this.heart.tint = L.heart.tint;
    this.glow.tint = L.glow.tint;
    this.point.tint = L.heart.tint;
    this.flash.tint = B.flash.tint;
    for (const h of this.hoops) h.tint = B.hoop.tint;
    for (const s of [...this.fans, this.heart, this.glow, this.point, this.spark, this.flash, this.burst, ...this.hoops]) s.blendMode = "add";
    this.dark.addChild(...this.folds, this.edge);
    this.rays.addChild(this.glow, ...this.fans, this.heart);
    this.over.addChild(this.point, this.spark, this.burst, ...this.hoops, this.flash);
    this.hide();
  }
  place(tall: number): void {
    const h = tall + 2 * V.over;
    this.edge.setSize(W * Q.wide, h * Q.tall);
    this.folds.forEach((s, i) => {
      s.setSize(V.w, h);
      s.scale.x *= i ? 1 : -1;
      s.x = (i ? 1 : -1) * (V.w / 2 + V.x);
    });
  }
  hide(): void {
    this.blow = -1;
    this.kick = this.seen = this.hot = this.lit = 0;
    this.a.fill(0);
    this.dark.visible = this.rays.visible = this.wheel.visible = this.over.visible = false;
    for (const s of this.over.children) s.visible = false;
  }
  open(): void {
    this.hide();
    this.tier = 0;
    this.hue = V.tints[0];
    this.steel = C.tints[0];
    this.dark.visible = this.over.visible = true;
  }
  /** the light of the step `tier` bursts out at `y` */
  bang(tier: number, y: number): void {
    this.tier = tier;
    this.blow = 0;
    this.kick = 1;
    this.spin = C.kick;
    this.rays.visible = true;
    this.burst.y = this.flash.y = y;
    for (const h of this.hoops) h.y = y;
  }
  /** a lesser swell: a hundred, the sum that stands */
  swell(k: number): void {
    this.kick = Math.max(this.kick, k);
  }
  /** `dark`: how dark it is, 0..1; `charge`: how much light the point has drawn in before the blow; `out`: how far it all has gathered into a point */
  step(dt: number, dark: number, charge: number, out: number): void {
    this.clock += dt;
    const { clock, tier } = this, u = 1 - Math.exp(-dt * L.rate), on = this.rays.visible;
    this.dark.alpha = dark;
    this.kick *= Math.exp(-dt * L.damp);
    this.hue = mixTint(this.hue, V.tints[tier], u);
    const beat = Math.sin(clock * L.glow.hz), swell = 1 + L.kick * this.kick;
    for (let i = 0; i < 2; i++) this.folds[i].tint = this.hue;
    if (on) {
      const left = 1 - out;
      for (let i = 0; i < this.fans.length; i++) {
        const r = L.rays[i], s = this.fans[i];
        this.a[i] = lerp(this.a[i], r.a[tier], u);
        s.alpha = Math.min(1, this.a[i] * swell) * left;
        s.visible = s.alpha > bigLook.few;
        s.rotation += dt * r.turn * (1 + this.spin);
        s.scale.set(r.k * lerp(1, swell, 0.5) * lerp(1, 0.3, out)); // not-look: half of the swell; what is left of it when it has gathered
      }
      this.hot = lerp(this.hot, L.heart.a[tier], u);
      this.lit = lerp(this.lit, L.glow.a[tier], u);
      this.heart.alpha = Math.min(1, this.hot * swell) * left;
      this.heart.rotation -= dt * L.heart.turn;
      this.heart.scale.set(L.heart.k * swell);
      this.glow.alpha = Math.min(1, this.lit * swell * (1 + L.glow.breath * beat)) * left;
      this.glow.scale.set(L.glow.k * (1 + L.glow.breath * beat));
      this.rays.visible = left > 0;
    }
    this.cog(dt, u, out);
    this.point.visible = this.spark.visible = charge > 0;
    if (this.point.visible) {
      this.point.alpha = charge * charge;
const P = bigLook.suck;
      this.point.scale.set(P.point * charge * charge * (1 + L.glow.breath * Math.sin(clock * P.flicker)));
      this.spark.alpha = charge;
      this.spark.scale.set(P.star * charge * charge);
      this.spark.rotation = clock * P.starTurn;
    }
    this.bow(dt);
  }
  /** the wheel comes with the second step and shines with the third */
  private cog(dt: number, u: number, out: number): void {
    const { wheel, tier } = this;
    this.spin *= Math.exp(-dt * L.damp);
    this.seen = lerp(this.seen, tier > 0 ? 1 : 0, u);
    this.steel = mixTint(this.steel, C.tints[tier], u);
    wheel.visible = this.seen > bigLook.few && out < 1;
    if (!wheel.visible) return;
    wheel.alpha = this.seen * C.a[tier] * (1 - out);
    wheel.tint = this.steel;
    wheel.rotation += dt * C.turn * (1 + this.spin);
    wheel.scale.set(C.k * lerp(C.from, 1, this.seen) * (1 - out / 2));
  }
  /** the blow's own light */
  private bow(dt: number): void {
    if (this.blow < 0) return;
    this.blow += dt;
    const { tier, blow, flash, burst } = this, F = B.flash, f = clamp01(blow / F.s), b = clamp01(blow / B.burst.s), H = B.hoop;
    flash.visible = f < 1;
    flash.alpha = F.a[tier] * (1 - f) * (1 - f);
    burst.visible = b < 1;
    burst.alpha = (1 - b) * (1 - b);
    burst.scale.set(lerp(B.burst.from, B.burst.to[tier], outCubic(b)));
    burst.rotation = b * B.burst.turn;
    let live = f < 1 || b < 1;
    for (let i = 0; i < this.hoops.length; i++) {
      const h = this.hoops[i], r = clamp01((blow - i * H.lag) / H.s);
      h.visible = r > 0 && r < 1;
      h.alpha = H.a * (1 - r) * (1 - r);
      h.scale.set(lerp(H.from, H.to[tier], outCubic(r)));
      if (r < 1) live = true;
    }
    if (!live) this.blow = -1;
  }
}
