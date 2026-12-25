// The light of a big win: the fans the three shows stand in, and the lights that move on them: a glow, rays that turn against each other, the lights of the hall
// that sweep; the flash and the hoops of a blow; what the show throws on the arch and on the console; the white of its greatest moment, one frame of it, then the show's own colour. The ground is
// opaque and the lights lie in one run over it: two draw calls in all.
import { Container, Sprite, Texture } from "pixi.js";
import { settings } from "../../../core/quality";
import { reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { clamp01, lerp, mixTint, outCubic } from "../../../fx/curves";
import { beam, type Cut, disc } from "../cut";
import { bake, middle, part, spr, whiteLight } from "../parts";
import { Fan } from "./fan";

const L = bigLook.light, B = bigLook.blow, F = bigLook.fan, Q = bigLook.shade, N = bigLook.pulse.ring, S = bigLook.beams, V = bigLook.white, W = reelsLook.stage.w;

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

/** the same, clear in the middle and white: each show gives it its own dark */
const night = (): Texture => bake("rl:bigEdge", Q.size, Q.size, (c) => {
  const h = Q.size / 2, g = c.createRadialGradient(h, h, 0, h, h, h);
  for (const [o, color] of bigLook.edge.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, Q.size, Q.size);
}, 1); // not-look: as above

export class Light {
  /** the ground with the night at its edges; the lights on it; what lies over everything */
  readonly ground = new Container({ label: "bigGround" });
  readonly rays = new Container({ label: "bigRays" });
  readonly over = new Container({ label: "bigFlash" });
  readonly fans: Fan[] = bigLook.fans.map((f) => new Fan(f));
  private readonly edge = middle(night());
  private readonly glow = middle(whiteLight());
  private readonly turning = L.rays.map(() => spr("rl_bw_rays"));
  private readonly sweep: Cut[] = S.at.map(() => beam());
  private readonly flash = middle(whiteLight());
  private readonly burst = spr("rl_vd_burst");
  private readonly hoops: Cut[] = Array.from({ length: B.hoop.n }, () => disc(part("rl_bw_hoop"), reelsLook.cut.hoop));
  /** the rings of the pulse; s since each set off, how strong it is */
  private readonly rings: Cut[] = Array.from({ length: N.n }, () => disc(part("rl_bw_hoop"), reelsLook.cut.hoop));
  private readonly ages: number[] = [];
  private readonly heats: number[] = [];
  private next = 0;
  /** what the show throws on the arch's two shoulders and on the console */
  private readonly rims = [middle(whiteLight()), middle(whiteLight()), middle(whiteLight())] as const;
  /** the light the last show stands on */
  private readonly floor = middle(whiteLight());
  /** the white of a great moment behind the title and the hat; what of it falls on the arch, the console and the title */
  private readonly sheet = middle(whiteLight());
  private readonly veil = new Sprite(Texture.WHITE);
  /** how many turning lights this phone draws */
  private many: number = L.rays.length;
  private tier = 0;
  /** s since the ground of this show came, since the last blow, since it went white (how white) */
  private opened = Infinity;
  private blow = Infinity;
  private white = Infinity;
  private whites = 0;
  private hue = 0;
  /** how long this one is white, how long its colour takes to go out */
  private hold: number = V.hold;
  private fade: number = V.s;
  private power = 1;
  /** how much of its flash and of the heart's swell a blow has: a word's own has less */
  private soft = 1;
  /** what a blow has added; what is left of the lights when the lamps go out */
  private kick = 0;
  private left = 1;
  private clock = 0;
  /** how near the count is to its end, 0..1; what the light has taken of that */
  heat = 0;
  private warm = 0;
  /** how much of the light is the ribbon's, 0..1 */
  magic = 0;
  private half = 1;
  /** how the show's heights stand in this field, how big it is */
  private stretch = 1;
  private fit = 1;
  constructor() {
    this.veil.anchor.set(0.5);
    for (const b of this.sweep) b.scale.set(S.k[0], S.k[1]);
    this.sweep.forEach((b, i) => {
      b.tint = S.tints[i % S.tints.length];
    });
    for (const s of [this.glow, ...this.turning, ...this.sweep, this.flash, this.burst, ...this.hoops, ...this.rings, ...this.rims, this.floor, this.sheet, this.veil]) s.blendMode = "add";
    this.ground.addChild(...this.fans, this.edge);
    this.rays.addChild(this.glow, this.floor, ...this.turning, ...this.sweep, this.flash, this.burst, ...this.hoops, ...this.rings, this.sheet);
    this.over.addChild(...this.rims, this.veil);
    this.hide();
  }
  /** `half`: half the field's height; `wide`: half its width; `room`: half the screen's, the flash falls on all of it */
  place(half: number, wide: number, room: number): void {
    this.half = half;
    this.wide = wide;
    this.edge.setSize(Math.max(W, wide * 2) * Q.wide, 2 * half * Q.tall);
    const [left, right, desk] = this.rims, A = L.rim.arch;
    for (const s of [left, right]) {
      s.setSize(A.w, A.h);
      s.position.set(s === left ? -A.x : A.x, A.y - half);
    }
    desk.setSize(L.rim.w, L.rim.desk);
    desk.y = half + L.rim.deskY;
    this.floor.setSize(L.floor.w, L.floor.h);
    this.floor.y = half + L.floor.y;
    this.sheet.setSize(2 * wide * V.size[0], 2 * half * V.size[1]);
    this.veil.setSize(2 * room, 4 * half); // not-look: over the arch and the console too
  }
  private wide = W / 2;
  size(fit: number, stretch: number): void {
    this.fit = fit;
    this.stretch = stretch;
  }
  hide(): void {
    this.opened = this.blow = this.white = Infinity;
    this.kick = 0;
    this.left = 1;
    this.magic = this.heat = this.warm = 0;
    for (let i = 0; i < N.n; i++) this.ages[i] = N.s;
    for (const s of [...this.fans, ...this.rays.children, ...this.over.children]) s.visible = false;
    this.ground.visible = this.rays.visible = this.over.visible = false;
  }
  open(): void {
    this.hide();
    this.many = Math.min(L.rays.length, settings().rays);
    this.over.visible = this.rays.visible = true;
  }
  /** where the heart of a show is, in the field's units */
  heart(tier: number): number {
    return L.y[tier] * this.stretch * this.fit;
  }
  /** the light of the show `tier` takes the ground, at once: a white frame or the curtain hides how it comes */
  begin(tier: number): void {
    this.tier = tier;
    this.opened = this.warm = 0;
    this.ground.visible = this.rays.visible = true;
    this.fans.forEach((f, i) => (f.visible = i === tier));
    for (const s of [this.glow, ...this.turning]) s.visible = true;
  }
  /** the light bursts out at `x`, `y`; `k`: how hard; `soft`: how much of it is light, the rest is only its hoops and the room's */
  bang(x: number, y: number, k: number, soft = 1): void {
    this.blow = 0;
    this.power = k;
    this.soft = soft;
    this.kick = Math.max(this.kick, k);
    const tint = B.tint[this.tier];
    for (const s of [this.burst, this.flash, ...this.hoops]) {
      s.position.set(x, y);
      s.tint = tint;
    }
    this.flash.tint = V.tint[this.tier];
  }
  /** a lesser swell: a beat, a hundred */
  swell(k: number): void {
    this.kick = Math.max(this.kick, k);
  }
  /** everything is white for a frame, then in the colour of the show `tier` for a moment */
  blind(k: number, tier = this.tier, hold: number = V.hold, fade: number = V.s): void {
    this.white = 0;
    this.whites = k;
    this.hue = V.tint[tier];
    this.hold = hold;
    this.fade = fade;
  }
  /** the colour alone, without the white */
  flood(k: number, fade: number = V.s): void {
    this.blind(k, this.tier, V.hold, fade);
    this.white = V.hold;
  }
  /** a beat: a ring runs out from `y`; `heat`: how strong, 0..1 */
  ring(y: number, heat: number): void {
    const i = this.next++ % N.n;
    this.ages[i] = 0;
    this.heats[i] = heat;
    this.rings[i].y = y;
    this.rings[i].tint = N.tint[this.tier];
  }
  /** `hush`: how much of the light is out, 0..1; `gone`: how far it has all gone into the hat's mouth at `mouth`, 0..1; `beat`: what is left of a beat */
  step(dt: number, hush: number, gone: number, mouth: number, beat: number): void {
    const H = L.hush;
    this.clock += dt;
    this.opened += dt;
    this.kick *= Math.exp(-dt * L.damp);
    this.warm = lerp(this.warm, this.heat, 1 - Math.exp(-dt * L.climb.damp));
    this.left = hush ? lerp(this.left, lerp(1, H.left, hush), 1 - Math.exp(-dt * H.rate)) : 1;
    if (this.ground.visible) this.shine(dt, gone, mouth, beat);
    this.widen(dt, 1 - gone);
    this.bow(dt);
    const { sheet, veil, rims } = this, first = this.white < this.hold, plain = first && this.hold === V.hold, a = Math.min(1, this.whites * (first ? V.a[0] : V.a[1] * (1 - clamp01((this.white - this.hold) / this.fade)) ** 2)); // not-look: quick at first
    this.white += dt;
    sheet.visible = veil.visible = a > bigLook.few;
    sheet.alpha = a;
    sheet.y = this.heart(this.tier);
    veil.alpha = a * V.veil;
    sheet.tint = first ? 0xffffff : this.hue; // not-look: no tint
    veil.tint = plain ? 0xffffff : first ? V.warm : this.hue; // not-look: as above
    const D = L.rim, lit = this.ground.visible ? (L.rim.a + L.rim.kick * this.kick) * this.left * (1 - gone) : 0;
    for (let i = 0; i < rims.length; i++) {
      rims[i].visible = lit > bigLook.few;
      const low = i === rims.length - 1; // not-look: the console's
      rims[i].alpha = Math.min(1, lit * (low ? D.deskA[this.tier] : 1));
      rims[i].tint = low ? D.deskTint[this.tier] : L.glow.tint[this.tier];
    }
  }
  private shine(dt: number, gone: number, mouth: number, beat: number): void {
    const { tier, clock, left, kick } = this, fan = this.fans[tier], look = fan.look, y = this.heart(tier), G = L.glow, swell = 1 + L.kick * kick * this.soft + L.climb.a * this.warm, spin = 1 + F.kick * kick + L.climb.turn * this.warm, stay = left * Math.max(0, 1 - 2 * gone);
    // it covers the farthest corner of the screen from its heart
    const reach = (Math.hypot(this.wide, this.half * 1.12 + Math.abs(y)) * F.reach) / F.r; // not-look: the console's edge is lower than the field
    fan.position.set(0, lerp(y, mouth, Math.min(1, gone * 1.2))); // not-look: it is at the hat a little before it is gone
    fan.rotation += dt * look.turn * spin + dt * gone * 9; // not-look: it whirls as it goes
    fan.scale.set(reach * (1 + F.swell * kick + F.pulse * beat) * (1 - gone));
    fan.tint = mixTint(F.dark, mixTint(0xffffff, L.magic.silk, this.magic), left); // not-look: no tint
    this.edge.visible = gone < 1;
    this.edge.tint = bigLook.edge.tint[tier];
    this.edge.alpha = bigLook.edge.a[tier] * (1 - gone) * (1 - L.climb.edge * this.warm);
    this.glow.position.set(0, y);
    this.glow.tint = mixTint(G.tint[tier], L.magic.glow, this.magic);
    this.glow.alpha = Math.min(1, G.a[tier] * swell * (1 + G.breath * Math.sin(clock * G.hz)) * stay);
    this.glow.scale.set(G.k * (1 + G.breath * kick));
    this.floor.alpha = Math.min(1, L.floor.a[tier] * (1 + L.floor.kick * kick) * stay);
    this.floor.tint = mixTint(L.floor.tint, L.magic.floor, this.magic);
    this.floor.visible = this.floor.alpha > bigLook.few;
    for (let i = 0; i < this.turning.length; i++) {
      const r = L.rays[i], s = this.turning[i];
      s.position.set(0, y);
      s.tint = mixTint(L.rayTint[tier], L.magic.rays, this.magic);
      s.rotation += dt * r.turn * spin;
      s.scale.set(r.k * lerp(1, swell, 0.5)); // not-look: half of the swell
      s.alpha = Math.min(1, r.a[tier] * swell * stay);
      s.visible = i < this.many && s.alpha > bigLook.thin;
    }
    const on = tier === 1 ? clamp01(this.opened / S.inS) * stay : 0;
    for (let i = 0; i < this.sweep.length; i++) {
      const b = this.sweep[i], [x, foot, lean] = S.at[i];
      b.visible = on > bigLook.few;
      if (!b.visible) continue;
      b.position.set(x, foot * this.stretch * this.fit);
      b.rotation = Math.PI + lean + S.swing * Math.sin(clock * S.hz + i * 1.7); // not-look: each at its own time
      b.alpha = Math.min(1, S.a * on * (1 + kick + L.climb.beams * this.warm));
    }
  }
  private widen(dt: number, left: number): void {
    for (let i = 0; i < N.n; i++) {
      const r = this.rings[i], u = clamp01((this.ages[i] += dt) / N.s), h = this.heats[i];
      r.alpha = lerp(N.a[0], N.a[1], h) * (1 - u) * (1 - u) * left;
      r.visible = u < 1 && r.alpha > bigLook.faint;
      if (r.visible) r.scale.set(lerp(N.from, lerp(N.to[0], N.to[1], h), outCubic(u)));
    }
  }
  /** the blow's own light */
  private bow(dt: number): void {
    const { tier, flash, burst, power } = this, G = B.flash, H = B.hoop, t = this.blow += dt, f = clamp01(t / G.s), b = clamp01(t / B.burst.s);
    flash.visible = f < 1;
    flash.alpha = Math.min(1, G.a[tier] * power) * this.soft * (1 - f) * (1 - f);
    flash.scale.set(G.k[tier]);
    burst.visible = b < 1;
    burst.alpha = B.burst.a * this.soft * Math.min(1, power) * (1 - b) * (1 - b);
    burst.scale.set(lerp(B.burst.from, B.burst.to[tier], outCubic(b)) * lerp(0.6, 1, Math.min(1, power))); // not-look: a weak one is not much smaller
    burst.rotation = b * B.burst.turn;
    for (let i = 0; i < this.hoops.length; i++) {
      const h = this.hoops[i], r = clamp01((t - i * H.lag) / H.s);
      h.alpha = H.a * Math.min(1, power) * (1 - r) * (1 - r);
      h.visible = r > 0 && r < 1 && h.alpha > bigLook.faint && i < (power >= 1 ? this.many : 1);
      h.scale.set(lerp(H.from, H.to[tier], outCubic(r)));
    }
  }
}
