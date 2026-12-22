// What stands round the film: the dark over the reels, the light behind the window, a blow (a flash, a flare, two rings, the reels jump),
// gold dust, the red at the edges in the last seconds, the two medals of the choice with the arrows to them.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { haptic } from "../../../core/telegram";
import type { ArtName } from "../../../design/art";
import { reelsLook } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, outBack, outCubic, TAU } from "../../../fx/curves";
import { type Emitter, scaled } from "../../../fx/particles";
import { rays } from "../../../fx/textures";
import { bake, burst, middle, part, spr, tapRing, whiteLight } from "../parts";

const V = videoLook, W = reelsLook.stage.w, B = V.blow, N = V.colors, S = V.sign, A = V.arrows, E = V.edge, LIT = V.back;
export type Fate = "keep" | "sell" | "gone";
export type Side = -1 | 1;
const SIDES = [-1, 1] as const;

export interface KitHost { sparks: Emitter; flakes: Emitter; shake: (y: number, s: number) => void; landed: (f: "keep" | "sell") => void; choose: (f: Fate) => void }

/** a red light that comes in from the edges */
const redEdge = (): Texture => bake("rl:fmEdge", 160, 160, (c) => { // not-look: a small picture to be stretched
  const g = c.createRadialGradient(80, 80, 80 * E.from, 80, 80, 80 * E.to); // not-look: its middle
  for (const [o, color] of E.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, 160, 160); // not-look: all of it
}, 1); // not-look: a unit left off the picture's clear edge
/** the dark into which the film goes above and below the window */
const dusk = (): Texture => bake("rl:fmDusk", 8, 160, (c) => { // not-look: a strip to be stretched
  const g = c.createLinearGradient(0, 0, 0, 160); // not-look: its height
  for (const [o, color] of V.dusk.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, 8, 160); // not-look: all of it
}, 1); // not-look: as above
const arrow = (): Texture => bake("rl:fmArrow", A.w, A.h, (c) => {
  const l = A.line, x0 = l, x1 = A.w - l, m = A.h / 2;
  c.lineCap = c.lineJoin = "round";
  for (const [w, color] of A.lines) {
    c.beginPath();
    c.moveTo(x0, l);
    c.lineTo(x1, m);
    c.lineTo(x0, A.h - l);
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke();
  }
});

export class Kit {
  /** under the film; the medals and the arrows; the light over all of it. What shines lies together, so that it is one draw call */
  readonly back = new Container({ label: "filmBack" });
  readonly front = new Container({ label: "filmFront" });
  readonly over = new Container({ label: "filmOver" });
  private readonly veil = middle(Texture.WHITE);
  private readonly dusks = [middle(dusk()), middle(dusk())];
  private readonly fan: Sprite;
  private readonly bloom = middle(whiteLight());
  private readonly flash = middle(Texture.WHITE);
  private readonly flare = spr("rl_vs_flare");
  private readonly hoops = [middle(tapRing()), middle(tapRing())];
  private readonly edge = middle(redEdge());
  private readonly arrows: Sprite[] = [];
  /** what the finger can lead it to: the clapper on the left, the key on the right */
  readonly signs: Record<Side, Container>;
  /** the light behind each medal: it lies with the lamps of the window */
  readonly halos: Record<Side, Sprite>;
  top = 0;
  floor = 0;
  /** the window's middle, how much of its full size it has here */
  readonly mid = { x: W / 2, y: 0 };
  k = 1;
  /** where a medal stands, from the window's middle; there is room under the window for them and the arrows */
  readonly sign = { x: 0, y: 0 };
  private roomy = true;
  private clock = 0;
  private blow = -1;
  private power = 1;
  constructor(readonly h: KitHost) {
    this.veil.tint = V.veil.color;
    this.fan = middle(rays("reelsBlue", "cream1", 1));
    this.fan.setSize(LIT.rays.r * 2);
    this.halos = { [-1]: middle(whiteLight(), 0, 0, S.glow), 1: middle(whiteLight(), 0, 0, S.glow) } as Record<Side, Sprite>;
    this.signs = { [-1]: this.medal(-1), 1: this.medal(1) } as Record<Side, Container>;
    for (const side of SIDES) for (let i = 0; i < A.n; i++) {
      const s = middle(arrow());
      s.scale.x = side;
      this.arrows.push(s);
    }
    this.dusks[0].anchor.set(0.5, 0);
    this.dusks[1].anchor.set(0.5, 0);
    for (const s of [this.fan, this.bloom, this.flash, this.flare, ...this.hoops, this.edge]) s.blendMode = "add";
    this.back.addChild(this.veil, this.fan, this.bloom);
    this.front.addChild(...this.arrows, this.signs[-1], this.signs[1]);
    this.over.addChild(this.edge, this.flare, ...this.hoops, this.flash);
    this.back.eventMode = this.over.eventMode = "none";
    for (const c of this.front.children) if (c !== this.signs[-1] && c !== this.signs[1]) c.eventMode = "none";
    this.hide();
  }
  /** what hides the film's far ends: over the film, under the window */
  get ends(): readonly Sprite[] {
    return this.dusks;
  }
  private medal(side: Side): Container {
    const c = new Container({ label: side < 0 ? "keep" : "sell" });
    this.halos[side].tint = side < 0 ? N.keep : N.sell;
    this.halos[side].blendMode = "add";
    this.halos[side].visible = false;
    c.addChild(spr(side < 0 ? "rl_fm_keep" : "rl_fm_sell"));
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(-S.hit, -S.hit, 2 * S.hit, 2 * S.hit);
    c.on("pointertap", () => this.h.choose(side < 0 ? "keep" : "sell"));
    return c;
  }
  hide(): void {
    for (const all of [this.back, this.front, this.over]) {
      all.visible = false;
      for (const c of all.children) c.visible = false;
    }
    this.halos[-1].visible = this.halos[1].visible = false;
  }
  begin(top: number, floor: number): void {
    const P = V.place, h = floor - top, g = V.gate.w;
    this.hide();
    this.top = top;
    this.floor = floor;
    this.roomy = h >= P.dial + g + P.signs;
    this.k = this.roomy ? Math.min(P.big, h / (P.dial + g + P.signs)) : Math.min(1, (h - P.edge) / (P.dial + g));
    const block = (P.dial + g + (this.roomy ? P.signs : 0)) * this.k;
    this.mid.y = top + (h - block) / 2 + (P.dial + g / 2) * this.k;
    this.sign.x = this.roomy ? P.signX * this.k : W / 2 - P.signSide;
    this.sign.y = this.roomy ? (g / 2 + P.signY) * this.k : g * this.k * P.signLow;
    this.back.visible = this.front.visible = this.over.visible = this.veil.visible = true;
    for (const s of [this.veil, this.flash, this.edge]) {
      s.position.set(W / 2, (top + floor) / 2);
      s.setSize(W, h + 2 * reelsLook.paper.above);
    }
    this.veil.alpha = 0;
    this.blow = -1;
    // from the window's rims out to the field's ends; the upper one turned over
    const half = (g / 2) * this.k, [up, down] = this.dusks;
    up.position.set(W / 2, this.mid.y - half);
    up.setSize(W, Math.max(1, up.y - top + V.dusk.over));
    up.scale.y *= -1; // not-look: turned over
    down.position.set(W / 2, this.mid.y + half);
    down.setSize(W, Math.max(1, floor - down.y + V.dusk.over));
    up.alpha = down.alpha = 0;
  }

  // ---- light ----
  dark(k: number): void {
    this.veil.alpha = k;
  }
  duskAt(k: number): void {
    for (const d of this.dusks) d.alpha = k;
  }
  /** the light behind a thing, `k` 0..1; `fan`: with rays */
  light(k: number, color: number, x: number, y: number, fan = 0): void {
    this.bloom.visible = k > 0;
    this.fan.visible = k * fan > 0;
    if (k <= 0) return;
    this.fan.position.set(x, y);
    this.bloom.position.set(x, y);
    this.fan.tint = this.bloom.tint = color;
    this.fan.alpha = LIT.rays.a * k * fan;
    this.bloom.alpha = LIT.a * k;
    this.bloom.scale.set(LIT.k * this.k);
  }
  bang(x: number, y: number, power: number, color: number): void {
    this.blow = 0;
    this.power = power;
    this.flare.position.set(x, y);
    this.flash.tint = color;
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
    this.fan.rotation = this.clock * LIT.rays.turn;
    if (this.blow < 0) return;
    this.blow += dt;
    const u = clamp01(this.blow / B.flash.s), f = clamp01(this.blow / B.flare.s);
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
  /** the red of the last seconds */
  danger(a: number): void {
    this.edge.visible = a > 0;
    this.edge.alpha = a;
  }

  // ---- bits ----
  dust(x: number, y: number, n: number, fast = 1): void {
    const M = V.dust, e = this.h.flakes;
    for (let i = 0, all = scaled(n); i < all; i++) {
      const a = Math.random() * TAU, v = M.v * fast * (0.3 + Math.random()), j = i % M.arts.length; // not-look: a share of the look's speed
      e.add({
        art: M.arts[j] as ArtName, tint: M.tints[j], x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - M.up, g: M.g, drag: M.drag, vf: lerp(M.flip, M.flipMax, Math.random()), sway: M.sway * Math.random(),
        size: lerp(M.size, M.sizeMax, Math.random()), life: M.life * (0.5 + Math.random() / 2), fade: M.fade,
      });
    }
  }

  // ---- the medals and the arrows ----
  /** `come`: how far they have come up; `side`, `near`: where the finger leads it, how far; `beat` 0..1: on every second */
  signsAt(come: number, side: -1 | 0 | 1, near: number, ding: number, beat: number): void {
    const { mid, sign } = this;
    for (const d of SIDES) {
      const c = this.signs[d], on = d === side ? near : 0, off = d === side || !side ? 0 : near;
      const halo = this.halos[d];
      c.visible = halo.visible = come > 0;
      if (!c.visible) continue;
      c.position.set(mid.x + d * (sign.x + S.sway * Math.max(0, Math.sin(this.clock * S.hz)) * (1 - near) + S.out * (1 - outBack(come))), mid.y + sign.y);
      c.scale.set((this.roomy ? 1 : S.small) * outBack(come) * (1 + S.near * on + S.ding * (d === side ? ding : 0) + S.beat * beat) * (1 - S.shrink * off));
      c.alpha = 1 - S.away * off;
      halo.position.copyFrom(c.position);
      halo.scale.set(S.glow * c.scale.x);
      halo.alpha = lerp(S.low, 1, on) * c.alpha;
    }
    for (let i = 0; i < this.arrows.length; i++) {
      const a = this.arrows[i], d = SIDES[Math.floor(i / A.n)], j = i % A.n;
      a.visible = this.roomy && come >= 1;
      if (!a.visible) continue;
      const u = (this.clock * A.hz - j * A.lag) % 1, on = d === side ? near : 0, off = d === side || !side ? 0 : near;
      a.position.set(mid.x + d * (A.x + j * A.gap), mid.y + sign.y);
      a.alpha = clamp01(lerp(A.low, 1, Math.max(0, Math.sin(u * TAU))) + on) * (1 - off);
    }
  }
  /** it has flown into the counter */
  land(f: "keep" | "sell"): void {
    const L = V.counter;
    burst(this.h.sparks, L.x, L.y, L.sparks);
    this.h.shake(L.shake.y, L.shake.s);
    haptic("win");
    this.h.landed(f);
  }
}
