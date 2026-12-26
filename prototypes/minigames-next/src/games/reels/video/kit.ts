// What stands round the window: the dark over the reels, the theatre's velvet that shuts behind the window, the arch's rays that cross on it, the light on it, a blow (a flash,
// a flare, two rings, the reels give a little), gold dust, the feast of the prize, the red at the edges in the last seconds, the two medals of the choice. The dark, the light and the
// red are only told where to go: they come to it softly by themselves, so nothing jumps where one part of the show gives way to the next.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { accent } from "../sound";
import { haptic } from "../../../core/telegram";
import type { ArtName } from "../../../design/art";
import { reelsLook } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { approach, bell, clamp01, inQuad, lerp, mixTint, outBack, outCubic, sprung, TAU } from "../../../fx/curves";
import { type Emitter, type Flight, fly, scaled } from "../../../fx/particles";
import { rays } from "../../../fx/textures";
import { words } from "../../../i18n/reels/ru";
import { Curtain } from "../curtain";
import { Lettering } from "../lettering";
import { bake, burst, middle, part, spr, tapRing, whiteLight } from "../parts";
import type { Cell } from "../reel";

const V = videoLook, W = reelsLook.stage.w, B = V.blow, N = V.colors, S = V.sign, E = V.edge, LIT = V.back, A = V.wave, M = V.camera, P = V.place, I = V.pick, Y = V.velvet, Z = V.spots, X = V.trade.feast, WHEEL = LIT.wheel;
export type Fate = "keep" | "sell" | "gone";
export type Side = -1 | 1;
const SIDES = [-1, 1] as const;

export interface KitHost { sparks: Emitter; flakes: Emitter; shake: (y: number, s: number) => void; /** a blow the whole theatre feels, units */ quake: (a: number) => void; /** the lamps blaze, how much; one run of light through them; how far they are out */ lamps: (k: number) => void; run: () => void; landed: (f: "keep" | "sell") => void; /** the video is smoke */ gone: () => void; choose: (f: Fate) => void; camera: (k: number, x: number, y: number) => void }

/** a ray of the arch: narrow at its source, soft at its sides, gone at its end */
const cone = (): Texture => bake("rl:fmCone", Z.art.w, Z.art.h, (c) => {
  const { w, h, top, soft, stops } = Z.art, g = c.createLinearGradient(0, 0, 0, h);
  c.fillStyle = `rgba(255,255,255,${1 / soft})`; // not-look: all its layers together are whole
  for (let i = 1; i <= soft; i++) {
    const far = ((w / 2) * i) / soft, near = far * top;
    c.beginPath();
    c.moveTo(w / 2 - near, 0);
    c.lineTo(w / 2 + near, 0);
    c.lineTo(w / 2 + far, h);
    c.lineTo(w / 2 - far, h);
    c.fill();
  }
  for (const [o, color] of stops) g.addColorStop(o, color);
  c.globalCompositeOperation = "destination-in";
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}, 1); // not-look: a unit left off the picture's clear edge

/** a red light that comes in from the edges */
const redEdge = (): Texture => bake("rl:fmEdge", 160, 160, (c) => { // not-look: a small picture to be stretched
  const g = c.createRadialGradient(80, 80, 80 * E.from, 80, 80, 80 * E.to); // not-look: its middle
  for (const [o, color] of E.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, 160, 160); // not-look: all of it
}, 1); // not-look: a unit left off the picture's clear edge

export class Kit {
  /** the velvet behind it all; the eye comes nearer to it as to the reels */
  readonly cloth = new Container({ label: "filmCloth" });
  private readonly curtain = new Curtain();
  /** s since it was let go, since it began to part (under 0: it has not); its halves have met; its hem has come to rest */
  private falls = -1;
  private parts = -1;
  private met = false;
  private sealed = false;
  /** how much quicker the show goes than the clock: the velvet keeps up with it */
  pace = 1;
  /** under the window; the medals; the light of a blow, which the show puts over or under its things. What shines lies together, so that it is one draw call */
  readonly back = new Container({ label: "filmBack" });
  readonly front = new Container({ label: "filmFront" });
  readonly over = new Container({ label: "filmOver" });
  private readonly veil = middle(Texture.WHITE);
  private readonly fan: Sprite;
  /** a finer burst of light that turns the other way in front of the rays */
  private readonly beams = spr("rl_vd_burst");
  private readonly bloom = middle(whiteLight());
  /** the arch's rays, the wheel of light behind the prize */
  private readonly rays: Sprite[];
  private readonly wheel: Sprite[];
  private readonly flash = middle(whiteLight());
  private readonly flare = spr("rl_vs_flare");
  private readonly hoops = [middle(tapRing()), middle(tapRing())];
  /** the red of the last seconds: it lies with the line of the time too */
  readonly edge = middle(redEdge());
  /** what the finger can lead it to: the clapper on the left, the key on the right */
  readonly signs: Record<Side, Container>;
  /** the light behind each medal: it lies with the window's line of light */
  readonly halos: Record<Side, Sprite>;
  private readonly labels: Record<Side, Lettering>;
  /** the blow of light that answers a choice, its ring; which medal it was, where each of them stood */
  private readonly answered = middle(whiteLight());
  private readonly loop = spr("rl_bw_hoop");
  private picked: Side = -1;
  private readonly stood = { [-1]: { x: 0, y: 0, k: 1 }, 1: { x: 0, y: 0, k: 1 } } as Record<Side, { x: number; y: number; k: number }>;
  /** how far the medals stand from the middle, across and down, units */
  private apart = 0;
  private below = 0;
  top = 0;
  floor = 0;
  /** the window's middle; how much of its drawn size it has; how big all of it stands on this field */
  readonly mid = { x: W / 2, y: 0 };
  k: number = P.from;
  fit = 1;
  /** where the clappers meet, where the window is to stand */
  private readonly from = { x: 0, y: 0 };
  private readonly goal = { x: W / 2, y: 0 };
  /** how far it is on its way there: 0 where the clappers met, 1 there (and past it) */
  private gone = 0;
  private clock = 0;
  /** the medal under the finger; how far each has given in */
  pressed: Side | 0 = 0;
  private readonly dip = { [-1]: 0, 1: 0 } as Record<Side, number>;
  private blow = -1;
  /** what the dark, the red, the light and its rays go to */
  private readonly to = { dark: 0, red: 0, light: 0, fan: 0, color: 0 };
  /** they are half way there: what is eased twice starts as softly as it stops */
  private readonly half = { dark: 0, red: 0, light: 0, fan: 0 };
  private lit = 0;
  private fanned = 0;
  private color = 0;
  private power = 1;
  /** how wide the light is to be, how wide it is */
  private wide = 1;
  private width = 1;
  /** the symbols that stand round it all; the wave that runs through them: from where, how strong, s since then */
  private around: readonly Cell[] = [];
  private readonly hit = { x: 0, y: 0, k: 0, t: -1 };
  /** how near the eye is to come, how near it is (eased twice, as the light) */
  private cam = 0;
  private lens = 0;
  private lens2 = 0;
  private starT = 0;
  constructor(readonly h: KitHost) {
    this.veil.tint = V.veil.color;
    this.fan = middle(rays("reelsBlue", "cream1", 1));
    this.fan.setSize(LIT.rays.r * 2);
    this.halos = { [-1]: middle(whiteLight(), 0, 0, S.glow), 1: middle(whiteLight(), 0, 0, S.glow) } as Record<Side, Sprite>;
    this.labels = { [-1]: new Lettering(words.keep.length), 1: new Lettering(words.sell.length) } as Record<Side, Lettering>;
    this.signs = { [-1]: this.medal(-1), 1: this.medal(1) } as Record<Side, Container>;
    this.rays = Array.from({ length: Z.n }, () => {
      const s = middle(cone());
      s.anchor.set(0.5, 0); // not-look: it hangs from its source
      return s;
    });
    this.wheel = WHEEL.k.map((_, i) => {
      const s = spr("rl_bw_rays");
      s.tint = i ? WHEEL.heart : WHEEL.color;
      return s;
    });
    for (const s of [this.fan, this.beams, this.bloom, ...this.rays, ...this.wheel, this.flash, this.flare, ...this.hoops, this.answered, this.loop, this.edge]) s.blendMode = "add";
    this.curtain.tint = Y.tint;
    this.cloth.addChild(this.curtain);
    this.cloth.eventMode = "none";
    this.back.addChild(this.veil, ...this.rays, this.fan, this.wheel[0], this.beams, this.bloom, this.wheel[1]);
    this.front.addChild(this.signs[-1], this.signs[1]);
    this.over.addChild(this.answered, this.loop, this.flare, ...this.hoops, this.flash);
    this.back.eventMode = this.over.eventMode = "none";
    for (const c of this.front.children) if (c !== this.signs[-1] && c !== this.signs[1]) c.eventMode = "none";
    this.hide();
  }
  private medal(side: Side): Container {
    const c = new Container({ label: side < 0 ? "keep" : "sell" });
    this.halos[side].tint = S.halo[side < 0 ? 0 : 1];
    this.halos[side].blendMode = "add";
    this.halos[side].visible = false;
    const label = this.labels[side];
    label.text(side < 0 ? words.keep : words.sell);
    c.addChild(spr(side < 0 ? "rl_fm_keep" : "rl_fm_sell"), label);
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(-S.hit, -S.hit, 2 * S.hit, 2 * S.hit);
    // it gives in the very frame the finger comes down
    c.on("pointerdown", () => void (this.dip[(this.pressed = side)] = 1));
    c.on("pointertap", () => this.h.choose(side < 0 ? "keep" : "sell"));
    return c;
  }
  hide(): void {
    for (const all of [this.back, this.front, this.over]) {
      all.visible = false;
      for (const c of all.children) c.visible = false;
    }
    this.halos[-1].visible = this.halos[1].visible = this.edge.visible = this.curtain.visible = false;
    this.falls = this.parts = -1;
    this.met = this.sealed = false;
    this.calm();
    this.around = [];
    this.h.camera(0, 0, 0);
  }
  /** the symbols stand as if nothing had shaken them */
  private calm(): void {
    for (const c of this.around) {
      c.pivot.set(0);
      c.rotation = 0;
    }
  }
  /** `x`, `y`: the place on the reels where the clappers meet */
  begin(top: number, floor: number, x: number, y: number, around: readonly Cell[]): void {
    this.hide();
    this.around = around;
    this.hit.t = -1;
    this.cam = this.lens = this.lens2 = this.starT = this.pressed = this.dip[-1] = this.dip[1] = 0;
    this.gone = 0;
    this.curtain.shut = 0;
    this.seat(top, floor, x, y);
    this.curtain.settle();
    this.curtain.visible = false;
    this.back.visible = this.front.visible = this.over.visible = this.veil.visible = true;
    this.veil.alpha = this.edge.alpha = this.lit = this.fanned = 0;
    for (const all of [this.to, this.half]) all.dark = all.red = all.light = all.fan = 0;
    this.wide = this.width = 1; // not-look: a factor back at rest, the light at its own size
    this.color = this.to.color = N.gold;
    this.blow = -1;
  }

  /** The field from `top` to `floor`, the clappers meet at `x`, `y`: how big all of it stands on it and where. The field may change under it at any moment: the window goes on from as far on its way as it was. */
  seat(top: number, floor: number, x: number, y: number): void {
    const { from, goal } = this, h = floor - top, over = reelsLook.paper.above;
    this.top = top;
    this.floor = floor;
    this.fit = Math.max(P.least, Math.min(1, h / P.tall));
    from.x = x;
    from.y = Math.max(top + P.edge, Math.min(floor - P.edge, y));
    goal.y = (top + floor + (P.up - P.down) * this.fit) / 2;
    this.curtain.fit(top - over, floor + Y.under);
    for (const s of [this.veil, this.edge]) {
      s.position.set(W / 2, (top - over + floor + Y.under) / 2);
      s.setSize(W, h + over + Y.under);
    }
    this.write();
    this.settle();
  }
  /** The medals' words: the lower the field, the smaller the medals, but not what is read under them; both stand on one line. */
  private write(): void {
    const big = 1 / this.fit;
    this.apart = S.x * this.fit ** S.apart;
    this.below = S.y * this.fit - S.rise * (big - 1);
    for (const d of SIDES) {
      this.labels[d].position.y = ((S.label.y + S.label.drop * (big - 1)) * S.lead[0]) / S.lead[d < 0 ? 0 : 1];
      this.labels[d].scale.set(S.label.k * big);
    }
  }
  /** the window is as far on its way as it has come */
  private settle(): void {
    const { mid, from, goal, gone: u } = this;
    mid.x = lerp(from.x, goal.x, u);
    mid.y = lerp(from.y, goal.y, u);
    this.k = lerp(P.from, P.k * this.fit ** P.low, u);
  }

  /** the window's place in the middle of the reels: its words stand round it */
  get goalX(): number {
    return this.goal.x;
  }
  get goalY(): number {
    return this.goal.y;
  }
  /** the window leaps from its place on the reels to the middle of the stage and grows, `t` s after it has set off: it draws back first, goes past and comes to rest */
  carry(t: number): void {
    this.gone = sprung(P.leap, t);
    this.settle();
  }
  // ---- the velvet ----
  /** it runs together behind what stands here */
  drape(): void {
    if (this.falls < 0) this.falls = 0;
  }
  /** it opens: the reels stand behind it as they did */
  part(): void {
    if (this.parts < 0) this.parts = 0;
  }
  /** nothing of the reels is seen */
  get shut(): boolean {
    return this.sealed && this.parts < 0;
  }
  /** how far the velvet has gone, 0..1 */
  get open(): number {
    return clamp01(this.parts / Y.outS);
  }
  /** something of the velvet is still on the stage */
  get hangs(): boolean {
    return this.curtain.visible;
  }
  private hang(dt: number): void {
    const { curtain } = this;
    if (this.falls < 0) return;
    this.falls += dt;
    if (this.parts >= 0) this.parts += dt;
    curtain.shut = this.parts < 0 ? inQuad(this.falls / Y.inS) : 1 - outCubic(this.parts / Y.outS);
    curtain.step(dt);
    if (!this.sealed && this.falls > Y.sealS) {
      this.sealed = true;
      // the symbols are not seen now: they stand in their places again, the winning ones too
      this.calm();
      for (const c of this.around) {
        c.seen();
        c.alpha = 1;
      }
    }
    if (this.met || this.parts >= 0 || curtain.gap > 0) return;
    this.met = true;
    this.h.quake(Y.quake);
    this.h.lamps(Y.lamps);
    accent("film");
    haptic("land");
    for (let i = 0; i < Y.rows; i++) {
      const y = lerp(this.top, this.floor, (i + 0.5) / Y.rows); // not-look: the middle of each part
      // the window hangs before the seam: no dust on its glass
      if (Math.abs(y - this.mid.y) > (V.gate.size / 2) * this.k) burst(this.h.sparks, W / 2, y, Y.dust);
    }
  }

  // ---- light ----
  dark(k: number): void {
    this.to.dark = k;
  }
  /** the light behind a thing, `k` 0..1; `fan`: its rays; `big`: how much wider it is */
  light(k: number, color: number, x: number, y: number, fan = 0, big = 1): void {
    this.wide = big;
    this.to.light = k;
    this.to.fan = k * fan;
    this.to.color = color;
    this.fan.position.set(x, y);
    this.bloom.position.set(x, y);
    this.beams.position.set(x, y);
  }
  /** The ray `i` from a place on the arch to what it finds: `wide` units at its end, `past` times as long as the way, `a` its strength. */
  ray(i: number, from: number, x: number, y: number, wide: number, past: number, a: number, tint: number): void {
    const s = this.rays[i], y0 = this.top - Z.up, dx = x - from, dy = y - y0;
    s.visible = a > V.few;
    if (!s.visible) return;
    s.position.set(from, y0);
    s.rotation = -Math.atan2(dx, dy);
    s.setSize(wide, Math.hypot(dx, dy) * past);
    s.alpha = a;
    s.tint = tint;
  }
  /** the wheel behind the prize, `t` s since it was lit, how far it is `open`, `a`: how much of it is left */
  turn(t: number, open: number, x: number, y: number, a: number): void {
    for (let i = 0; i < this.wheel.length; i++) {
      const s = this.wheel[i];
      s.alpha = WHEEL.a * a;
      s.visible = t > 0 && s.alpha > V.few;
      s.position.set(x, y);
      s.scale.set(WHEEL.k[i] * open * this.fit);
      s.rotation = t * WHEEL.turn[i];
    }
  }
  /** what is left of the light, too weak to be seen, goes at once: a draw call less under the blow */
  snuff(): void {
    this.lit = this.half.light = this.fanned = this.half.fan = 0;
    this.bloom.visible = this.fan.visible = this.beams.visible = false;
  }
  /** the red of the last seconds */
  danger(a: number): void {
    this.to.red = a;
  }
  private ease(dt: number): void {
    const { to, half: m } = this, u = 1 - Math.exp(-dt * V.ease), few = V.few;
    m.dark = lerp(m.dark, to.dark, u);
    m.red = lerp(m.red, to.red, u);
    m.light = lerp(m.light, to.light, u);
    m.fan = lerp(m.fan, to.fan, u);
    this.veil.alpha = lerp(this.veil.alpha, m.dark, u);
    this.veil.visible = this.veil.alpha > V.veil.few;
    this.edge.alpha = lerp(this.edge.alpha, m.red, u);
    this.edge.visible = this.edge.alpha > few;
    this.lit = lerp(this.lit, m.light, u);
    this.fanned = lerp(this.fanned, m.fan, u);
    this.color = mixTint(this.color, to.color, u);
    this.bloom.visible = this.lit > few;
    this.fan.visible = this.beams.visible = this.fanned > few;
    this.fan.tint = this.bloom.tint = this.color;
    this.bloom.alpha = LIT.a * this.lit;
    this.fan.alpha = LIT.rays.a * this.fanned;
    this.beams.alpha = LIT.beams.a * this.fanned;
    this.beams.tint = this.color;
    this.width = lerp(this.width, this.wide, u);
    this.beams.scale.set(LIT.beams.k * this.width * (1 + LIT.beams.breath * Math.sin(this.clock * LIT.beams.hz)));
    this.bloom.scale.set(LIT.k * this.k * this.width);
  }
  /** how much nearer the eye is to go */
  near(k: number): void {
    this.cam = k;
  }
  private eye(dt: number): void {
    const u = 1 - Math.exp(-dt * V.ease), p = this.blow < 0 ? 1 : clamp01(this.blow / M.s);
    this.lens2 = lerp(this.lens2, this.cam, u);
    this.lens = lerp(this.lens, this.lens2, u);
    const near = this.lens + M.punch * this.power * bell(Math.sqrt(p)), big = 1 + near, { x, y } = this.mid;
    this.h.camera(near, x, y);
    this.cloth.scale.set(big);
    this.cloth.pivot.set((x * near) / big, (y * near) / big);
  }
  /** a wave runs through the symbols from here */
  wave(x: number, y: number, k: number): void {
    const { hit } = this;
    hit.x = x;
    hit.y = y;
    hit.k = k;
    hit.t = 0;
  }
  private swing(dt: number): void {
    const { hit } = this;
    if (hit.t < 0) return;
    hit.t += dt;
    for (const c of this.around) {
      const dx = c.x - hit.x, dy = c.y - hit.y, r = Math.hypot(dx, dy) || 1, t = hit.t - r / A.speed, d = t > 0 ? hit.k * Math.sin(t * A.hz) * Math.exp(-t * A.damp) : 0;
      // the pivot moves the other way
      c.pivot.set((-dx / r) * d * A.push, (-dy / r) * d * A.push);
      c.rotation = d * A.push * A.turn * (dx < 0 ? -1 : 1);
    }
  }
  /** lights are drawn in to a place: something is about to happen there */
  gather(x: number, y: number, n: number): void {
    const G = V.gather;
    for (let i = 0, all = scaled(n); i < all; i++) {
      const a = Math.random() * TAU, r = G.r * lerp(G.near, 1, Math.random()), v = r / G.life;
      this.h.sparks.add({ art: "rl_fm_streak", x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: -Math.cos(a) * v, vy: -Math.sin(a) * v, g: 0, size: lerp(G.size, G.sizeMax, Math.random()), life: G.life, fade: G.fade, align: true });
    }
  }
  /** a glint on the gold at this place, when its turn has come */
  twinkle(dt: number, x: number, y: number): void {
    const Z = V.twinkle;
    this.starT += dt;
    if (this.starT < Z.every) return;
    this.starT = 0;
    this.h.sparks.add({ art: "fx_glint", x, y, g: 0, size: Z.size, grow: Z.grow, life: Z.life, fade: Z.fade, vr: Z.turn });
  }
  /** a blow of light at (x, y); `lights`: the streaks it throws, none where a word is to be read */
  bang(x: number, y: number, power: number, color: number, lights: Flight | null = V.streak): void {
    this.blow = 0;
    this.wave(x, y, power);
    if (lights) fly(this.h.sparks, lights, x, y, Math.round(B.streaks * power));
    this.power = power;
    this.flare.position.set(x, y);
    this.flash.tint = color;
    this.flash.position.set(x, y);
    this.flare.texture = part(color === N.gold ? "rl_vd_burst" : "rl_vs_flare");
    for (const s of this.hoops) {
      s.position.set(x, y);
      s.tint = color;
    }
    this.h.shake(B.shake.y * power, B.shake.s);
    accent("boom");
    haptic("big");
    // it is seen in this very frame
    this.step(0);
  }
  step(dt: number): void {
    this.clock += dt;
    this.ease(dt);
    this.eye(dt);
    this.swing(dt);
    this.hang(dt * this.pace);
    for (const d of SIDES) this.dip[d] = approach(this.dip[d], this.pressed === d ? 1 : 0, S.dipRate, dt);
    this.fan.rotation = this.clock * LIT.rays.turn;
    this.beams.rotation = -this.clock * LIT.beams.turn;
    if (this.blow < 0) return;
    this.blow += dt;
    const u = clamp01(this.blow / B.flash.s), f = clamp01(this.blow / B.flare.s);
    this.flash.scale.set(lerp(B.flash.from, B.flash.k * this.power, outCubic(u)));
    this.flash.alpha = B.flash.a * this.power * (1 - u) * (1 - u);
    this.flare.scale.set(lerp(B.flare.from, B.flare.to * this.power, outCubic(f)));
    this.flare.alpha = (1 - f) * (1 - f);
    this.flare.rotation = f * B.flare.turn;
    for (let i = 0; i < this.hoops.length; i++) {
      const h = this.hoops[i], r = clamp01((this.blow - i * B.hoop.lag) / B.hoop.s);
      h.scale.set(lerp(B.hoop.from, B.hoop.to * this.power, outCubic(r)));
      h.alpha = B.hoop.a * (1 - r) * (1 - r);
      h.visible = r > 0 && r < 1;
    }
    this.flash.visible = u < 1;
    this.flare.visible = f < 1;
    if (u >= 1 && f >= 1 && this.blow > B.hoop.s + B.hoop.lag) this.blow = -1;
  }
  // ---- bits ----
  dust(x: number, y: number, n: number, fast = 1): void {
    const M = V.dust, e = this.h.flakes;
    for (let i = 0, all = scaled(n); i < all; i++) {
      const a = Math.random() * TAU, v = M.v * fast * (0.3 + Math.random()), j = i % M.arts.length, r = M.from * this.k; // not-look: a share of the look's speed
      e.add({
        art: M.arts[j] as ArtName, tint: M.tints[j], x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: Math.cos(a) * v, vy: Math.sin(a) * v - M.up, g: M.g, drag: M.drag, vf: lerp(M.flip, M.flipMax, Math.random()), sway: M.sway * Math.random(),
        size: lerp(M.size, M.sizeMax, Math.random()), life: M.life * (0.5 + Math.random() / 2), fade: M.fade,
      });
    }
  }

  /** The feast of the prize: coins, stars and cards from behind it (`side` false) or a handful out of each lower corner; `k`: how many of them. */
  feast(side: boolean, x: number, y: number, k: number): void {
    const F = side ? X.side : X.up, e = this.h.flakes;
    for (let i = 0, all = scaled(F.n * k) * (side ? 2 : 1); i < all; i++) {
      const d = i % 2 ? 1 : -1, a = -Math.PI / 2 + d * F.lean + F.a * (2 * Math.random() - 1), v = lerp(F.v, F.vMax, Math.random()), j = (i + (i >> 2)) % X.arts.length; // not-look: both sides get some of each
      e.add({
        art: X.arts[j] as ArtName, x: (side ? W / 2 + d * (W / 2 - X.side.x) : x) + F.wide * (2 * Math.random() - 1), y: side ? this.floor : y - X.up.y * this.fit, delay: F.lag * Math.random(), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: X.g, vf: lerp(X.flip, X.flipMax, Math.random()) * d, flipY: j === 2, // not-look: one kind turns over its other axis
        size: lerp(X.size, X.sizeMax, Math.random()), life: X.life * lerp(0.7, 1, Math.random()), fade: X.fade, // not-look: not all at once
      });
    }
  }

  // ---- the medals ----
  /** `come`: how far they have come up; `side`, `near`: where the finger leads it, how far; `beat` 0..1: on every second */
  signsAt(come: number, side: -1 | 0 | 1, near: number, ding: number, beat: number, asked: number): void {
    const { mid } = this;
    for (const d of SIDES) {
      const c = this.signs[d], i = d < 0 ? 0 : 1, on = d === side ? near : 0, off = d === side || !side ? 0 : near;
      // one after the other calls the finger
      const halo = this.halos[d], call = bell(((asked - S.call.at - i * S.call.lag) % S.call.every) / S.call.s) * (1 - near);
      c.visible = halo.visible = come > 0;
      if (!c.visible) continue;
      // out from behind the window to the place under it
      const go = lerp(S.from, 1, outBack(come, S.over));
      c.position.set(mid.x + d * (this.apart * go + S.sway * (1 - Math.cos(this.clock * S.hz)) * (1 - near) * come), mid.y + this.below * go);
      c.scale.set(S.k * S.lead[i] * (1 - S.dip * this.dip[d]) * this.fit * outBack(come, S.over) * (1 + S.near * on + S.ding * (d === side ? ding : 0) + S.beat * beat + S.call.k * call) * (1 - S.shrink * off));
      c.alpha = 1 - S.away * off;
      halo.position.copyFrom(c.position);
      halo.scale.set(S.glow * c.scale.x * (1 + S.call.glow * call));
      halo.alpha = lerp(S.haloA[i] * lerp(S.low, 1, Math.max(on, call)), 1, this.dip[d]) * c.alpha;
      this.labels[d].alpha = 1;
    }
  }
  /** a medal is chosen: it answers at once, with a blow of light of its own colour */
  pick(side: Side): void {
    const { x, y } = this.signs[side], tint = I.color[side < 0 ? 0 : 1];
    this.picked = side;
    this.pressed = 0;
    for (const d of SIDES) {
      const c = this.signs[d], at = this.stood[d];
      at.x = c.x;
      at.y = c.y;
      at.k = c.scale.x;
    }
    for (const s of [this.answered, this.loop]) {
      s.position.set(x, y);
      s.tint = tint;
    }
    fly(this.h.sparks, V.streak, x, y, I.streaks);
    const { flash: F } = I;
    this.h.sparks.add({ art: "rl_glow", x, y, g: 0, vr: 0, size: F.size * this.fit, grow: F.grow, life: F.life, fade: F.fade, alpha: F.a, tint });
    this.h.quake(I.quake);
    this.h.lamps(I.lamps);
  }
  /** `t` s since then: its light runs out, the medal leaps and flies to `x`, `y`, the window's middle; the other one drops */
  answer(t: number, x: number, y: number): void {
    const u = clamp01(t / I.glow.s), r = clamp01(t / I.hoop.s), { answered: glow, loop, picked } = this;
    glow.visible = u < 1;
    glow.setSize(I.glow.size * this.fit * lerp(I.glow.from, 1, outCubic(u)));
    glow.alpha = I.glow.a * (1 - u * u);
    loop.visible = r < 1;
    loop.scale.set(this.fit * lerp(I.hoop.from, I.hoop.to, outCubic(r)));
    loop.alpha = I.hoop.a * (1 - r);
    for (const d of SIDES) {
      const c = this.signs[d], halo = this.halos[d], at = this.stood[d], mine = d === picked, q = clamp01(t / (mine ? I.s : I.drop.s)), go = Math.pow(q, mine ? I.pow : 2); // not-look: it falls
      c.visible = halo.visible = q < 1;
      if (q >= 1) continue;
      if (mine) c.position.set(lerp(at.x, x, go), lerp(at.y, y, go));
      else c.position.set(at.x, at.y + I.drop.y * this.fit * go);
      c.scale.set(mine ? S.k * S.lead[d < 0 ? 0 : 1] * this.fit * lerp(I.pop, I.k, go) : at.k);
      c.alpha = mine ? 1 : 1 - q;
      this.labels[d].alpha = 1 - clamp01(t / I.wordS);
      halo.position.copyFrom(c.position);
      halo.scale.set(S.glow * c.scale.x);
      halo.alpha = mine ? 1 : 0;
    }
  }
  /** it has flown into the counter: the velvet opens on the blow */
  land(f: "keep" | "sell"): void {
    const L = V.counter;
    const { sparks } = this.h;
    burst(sparks, L.x, L.y, L.sparks);
    fly(sparks, V.streak, L.x, L.y, L.streaks);
    sparks.add({ art: "rl_glow", x: L.x, y: L.y, g: 0, vr: 0, size: L.glow.size, grow: L.glow.grow, life: L.glow.life, fade: L.glow.fade, alpha: L.glow.a, tint: N.gold });
    sparks.add({ art: "rl_vd_burst", x: L.x, y: L.y, g: 0, vr: L.star.turn, size: L.star.size, grow: L.star.grow, life: L.star.life, fade: L.star.fade, alpha: L.star.a });
    this.part();
    this.wave(L.x, L.y, L.wave);
    this.h.quake(L.quake);
    accent("reveal");
    haptic("win");
    this.h.landed(f);
  }
}
