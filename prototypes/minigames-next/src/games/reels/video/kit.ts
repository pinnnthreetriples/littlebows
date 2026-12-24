// What stands round the window: the dark over the reels, the light behind it, a blow (a flash, a flare, two rings, the reels give a little),
// gold dust, the red at the edges in the last seconds, the two medals of the choice; and the symbols, which leave the stage to it and come back row by row. The dark, the light and the red are only told where to
// go: they come to it softly by themselves, so nothing jumps where one part of the show gives way to the next.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../../core/telegram";
import type { ArtName } from "../../../design/art";
import { reelsLook } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { bell, clamp01, inQuad, lerp, mixTint, outBack, outCubic, TAU } from "../../../fx/curves";
import { type Emitter, fly, scaled } from "../../../fx/particles";
import { rays } from "../../../fx/textures";
import { words } from "../../../i18n/reels/ru";
import { Lettering } from "../lettering";
import { bake, burst, middle, part, spr, tapRing, whiteLight } from "../parts";
import type { Cell } from "../reel";

const V = videoLook, W = reelsLook.stage.w, B = V.blow, N = V.colors, S = V.sign, E = V.edge, LIT = V.back, A = V.wave, M = V.camera, P = V.place, Y = V.stage;
export type Fate = "keep" | "sell" | "gone";
export type Side = -1 | 1;
const SIDES = [-1, 1] as const;

export interface KitHost { sparks: Emitter; flakes: Emitter; shake: (y: number, s: number) => void; /** a blow the whole theatre feels, units */ quake: (a: number) => void; landed: (f: "keep" | "sell") => void; /** the video is smoke */ gone: () => void; choose: (f: Fate) => void; camera: (k: number, x: number, y: number) => void }

/** a red light that comes in from the edges */
const redEdge = (): Texture => bake("rl:fmEdge", 160, 160, (c) => { // not-look: a small picture to be stretched
  const g = c.createRadialGradient(80, 80, 80 * E.from, 80, 80, 80 * E.to); // not-look: its middle
  for (const [o, color] of E.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, 160, 160); // not-look: all of it
}, 1); // not-look: a unit left off the picture's clear edge

export class Kit {
  /** under the window; the medals; the light of a blow, which the show puts over or under its things. What shines lies together, so that it is one draw call */
  readonly back = new Container({ label: "filmBack" });
  readonly front = new Container({ label: "filmFront" });
  readonly over = new Container({ label: "filmOver" });
  private readonly veil = middle(Texture.WHITE);
  private readonly fan: Sprite;
  /** a finer burst of light that turns the other way in front of the rays */
  private readonly beams = spr("rl_vd_burst");
  private readonly bloom = middle(whiteLight());
  private readonly flash = middle(whiteLight());
  private readonly flare = spr("rl_vs_flare");
  private readonly hoops = [middle(tapRing()), middle(tapRing())];
  /** the red of the last seconds: it lies with the line of the time too */
  readonly edge = middle(redEdge());
  /** what the finger can lead it to: the clapper on the left, the key on the right */
  readonly signs: Record<Side, Container>;
  /** the light behind each medal: it lies with the window's line of light */
  readonly halos: Record<Side, Sprite>;
  top = 0;
  floor = 0;
  /** the window's middle; how much of its drawn size it has; how big all of it stands on this field */
  readonly mid = { x: W / 2, y: 0 };
  k: number = P.from;
  fit = 1;
  /** where the clappers meet, where the window is to stand */
  private readonly from = { x: 0, y: 0 };
  private readonly goal = { x: W / 2, y: 0 };
  /** s since the symbols began to leave, from where; since they began to come back */
  private leaves = -1;
  private readonly out = { x: 0, y: 0 };
  private comes = -1;
  private clock = 0;
  private blow = -1;
  /** what the dark, the red, the light and its rays go to */
  private readonly to = { dark: 0, red: 0, light: 0, fan: 0, color: 0 };
  /** they are half way there: what is eased twice starts as softly as it stops */
  private readonly half = { dark: 0, red: 0, light: 0, fan: 0 };
  private lit = 0;
  private fanned = 0;
  private color = 0;
  private power = 1;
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
    this.signs = { [-1]: this.medal(-1), 1: this.medal(1) } as Record<Side, Container>;
    for (const s of [this.fan, this.beams, this.bloom, this.flash, this.flare, ...this.hoops, this.edge]) s.blendMode = "add";
    this.back.addChild(this.veil, this.fan, this.beams, this.bloom);
    this.front.addChild(this.signs[-1], this.signs[1]);
    this.over.addChild(this.flare, ...this.hoops, this.flash);
    this.back.eventMode = this.over.eventMode = "none";
    for (const c of this.front.children) if (c !== this.signs[-1] && c !== this.signs[1]) c.eventMode = "none";
    this.hide();
  }
  private medal(side: Side): Container {
    const c = new Container({ label: side < 0 ? "keep" : "sell" });
    this.halos[side].tint = N.gold;
    this.halos[side].blendMode = "add";
    this.halos[side].visible = false;
    const say = side < 0 ? words.keep : words.sell, label = new Lettering(say.length, true);
    label.text(say);
    label.position.set(0, S.label.y);
    label.scale.set(S.label.k);
    c.addChild(spr(side < 0 ? "rl_fm_keep" : "rl_fm_sell"), label);
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(-S.hit, -S.hit, 2 * S.hit, 2 * S.hit);
    c.on("pointerdown", () => this.sink(side));
    c.on("pointerup", () => this.sink(0));
    c.on("pointerupoutside", () => this.sink(0));
    c.on("pointertap", () => this.h.choose(side < 0 ? "keep" : "sell"));
    return c;
  }
  /** the medal under the finger, how far it is pressed in; how long the medals have been seen, s */
  private under: -1 | 0 | 1 = 0;
  private readonly deep: Record<-1 | 1, number> = { [-1]: 0, 1: 0 };
  private seen = 0;
  /** long enough for a tap on one to be meant for it: until then it is one that hurries the show and has met a medal by chance */
  get stand(): boolean {
    return this.seen > S.press.seen;
  }
  sink(side: -1 | 0 | 1): void {
    this.under = side;
  }
  private give(dt: number): void {
    this.seen = this.signs[-1].visible ? this.seen + dt : 0;
    for (const d of SIDES) this.deep[d] = clamp01(this.deep[d] + (d === this.under ? dt : -dt) / S.press.s);
  }
  hide(): void {
    for (const all of [this.back, this.front, this.over]) {
      all.visible = false;
      for (const c of all.children) c.visible = false;
    }
    this.halos[-1].visible = this.halos[1].visible = this.edge.visible = false;
    for (const c of this.around) {
      c.pivot.set(0);
      c.rotation = 0;
    }
    this.around = [];
    this.h.camera(0, 0, 0);
  }
  /** `x`, `y`: the place on the reels where the clappers meet */
  begin(top: number, floor: number, x: number, y: number, around: readonly Cell[]): void {
    const { mid, from, goal } = this, h = floor - top;
    this.hide();
    this.under = 0;
    this.seen = this.deep[-1] = this.deep[1] = 0;
    this.around = around;
    this.hit.t = -1;
    this.cam = this.lens = this.lens2 = this.starT = 0;
    this.top = top;
    this.floor = floor;
    this.fit = Math.max(P.least, Math.min(1, h / P.tall));
    mid.x = from.x = x;
    mid.y = from.y = Math.max(top + P.edge, Math.min(floor - P.edge, y));
    goal.y = (top + floor + (P.up - P.down) * this.fit) / 2;
    this.k = P.from;
    this.leaves = this.comes = -1;
    this.back.visible = this.front.visible = this.over.visible = this.veil.visible = true;
    for (const s of [this.veil, this.edge]) {
      s.position.set(W / 2, (top + floor) / 2);
      s.setSize(W, h + 2 * reelsLook.paper.above);
    }
    this.veil.alpha = this.edge.alpha = this.lit = this.fanned = 0;
    for (const all of [this.to, this.half]) all.dark = all.red = all.light = all.fan = 0;
    this.color = this.to.color = N.gold;
    this.blow = -1;
  }

  /** the window's place in the middle of the reels: its words stand round it */
  get goalX(): number {
    return this.goal.x;
  }
  get goalY(): number {
    return this.goal.y;
  }
  /** the window goes from where the clappers met to the middle of the reels and grows, `t` s after it has set off */
  carry(t: number): void {
    const { mid, from, goal } = this, u = outBack(clamp01(t / P.s), P.over);
    mid.x = lerp(from.x, goal.x, u);
    mid.y = lerp(from.y, goal.y, u);
    this.k = lerp(P.from, P.k * this.fit, u);
  }
  // ---- the symbols ----
  /** they leave the stage: a wave from here takes them */
  sweep(x: number, y: number): void {
    this.out.x = x;
    this.out.y = y;
    this.leaves = 0;
  }
  /** they come back, the upper row first */
  recall(): void {
    if (this.comes >= 0) return;
    this.comes = 0;
    this.leaves = -1;
    for (const c of this.around) c.seen();
  }
  private crowd(dt: number): void {
    const { out, top } = this;
    if (this.leaves >= 0) {
      this.leaves += dt;
      for (const c of this.around) {
        const u = inQuad((this.leaves - Math.hypot(c.x - out.x, c.y - out.y) / Y.speed) / Y.s);
        c.alpha = 1 - u;
        c.scale.set(lerp(1, Y.small, u));
      }
    }
    if (this.comes < 0) return;
    this.comes += dt;
    for (const c of this.around) {
      const u = clamp01((this.comes - ((Math.max(0, c.y - top) / (this.floor - top)) * 4 * Y.row + (c.x / W) * 4 * Y.col)) / Y.backS); // not-look: four rows, four reels
      c.alpha = clamp01(u * 3); // not-look: it is whole in a third of its way
      c.scale.set(lerp(Y.from, 1, outBack(u, Y.over)));
    }
  }

  // ---- light ----
  dark(k: number): void {
    this.to.dark = k;
  }
  /** the light behind a thing, `k` 0..1; `fan`: its rays */
  light(k: number, color: number, x: number, y: number, fan = 0): void {
    this.to.light = k;
    this.to.fan = k * fan;
    this.to.color = color;
    this.fan.position.set(x, y);
    this.bloom.position.set(x, y);
    this.beams.position.set(x, y);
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
    this.beams.scale.set(LIT.beams.k * (1 + LIT.beams.breath * Math.sin(this.clock * LIT.beams.hz)));
    this.bloom.scale.set(LIT.k * this.k);
  }
  /** how much nearer the eye is to go */
  near(k: number): void {
    this.cam = k;
  }
  private eye(dt: number): void {
    const u = 1 - Math.exp(-dt * V.ease), p = this.blow < 0 ? 1 : clamp01(this.blow / M.s);
    this.lens2 = lerp(this.lens2, this.cam, u);
    this.lens = lerp(this.lens, this.lens2, u);
    this.h.camera(this.lens + M.punch * this.power * bell(Math.sqrt(p)), this.mid.x, this.mid.y);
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
  bang(x: number, y: number, power: number, color: number): void {
    this.blow = 0;
    this.wave(x, y, power);
    fly(this.h.sparks, V.streak, x, y, Math.round(B.streaks * power));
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
    haptic("big");
    // it is seen in this very frame
    this.step(0);
  }
  step(dt: number): void {
    this.clock += dt;
    this.give(dt);
    this.ease(dt);
    this.eye(dt);
    this.swing(dt);
    this.crowd(dt);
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

  // ---- the medals ----
  /** `come`: how far they have come up; `side`, `near`: where the finger leads it, how far; `beat` 0..1: on every second */
  signsAt(come: number, side: -1 | 0 | 1, near: number, ding: number, beat: number): void {
    const { mid } = this;
    for (const d of SIDES) {
      const c = this.signs[d], on = d === side ? near : 0, off = d === side || !side ? 0 : near;
      const halo = this.halos[d];
      c.visible = halo.visible = come > 0;
      if (!c.visible) continue;
      // out from behind the window to the place under it
      const go = lerp(S.from, 1, outBack(come, S.over));
      c.position.set(mid.x + d * (S.x * this.fit * go + S.sway * (1 - Math.cos(this.clock * S.hz)) * (1 - near) * come), mid.y + S.y * this.fit * go);
      c.scale.set(S.k * this.fit * outBack(come, S.over) * (1 + S.near * on + S.ding * (d === side ? ding : 0) + S.beat * beat) * (1 - S.shrink * off) * (1 - S.press.k * this.deep[d]));
      c.alpha = 1 - S.away * off;
      halo.position.copyFrom(c.position);
      halo.scale.set(S.glow * c.scale.x);
      halo.alpha = lerp(S.low, 1, on) * c.alpha;
    }
  }
  /** it has flown into the counter */
  land(f: "keep" | "sell"): void {
    const L = V.counter;
    const { sparks } = this.h;
    burst(sparks, L.x, L.y, L.sparks);
    fly(sparks, V.streak, L.x, L.y, L.streaks);
    sparks.add({ art: "rl_glow", x: L.x, y: L.y, g: 0, vr: 0, size: L.glow.size, grow: L.glow.grow, life: L.glow.life, fade: L.glow.fade, alpha: L.glow.a, tint: N.gold });
    sparks.add({ art: "rl_vd_burst", x: L.x, y: L.y, g: 0, vr: L.star.turn, size: L.star.size, grow: L.star.grow, life: L.star.life, fade: L.star.fade, alpha: L.star.a });
    this.wave(L.x, L.y, L.wave);
    this.h.quake(L.quake);
    this.recall();
    haptic("win");
    this.h.landed(f);
  }
}
