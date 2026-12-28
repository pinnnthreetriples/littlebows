// Particles (old ds/particles.js): one pool of sprites and their motion per emitter layer, stepped by the frame clock. Recipes: sparks,
// fountain of coins, confetti paper, firework, dust puff, cannon. The quality level scales how many are made.
import { Container, Sprite, type Texture } from "pixi.js";
import type { ArtName } from "../design/art";
import { tex } from "../core/assets";
import { settings } from "../core/quality";
import { fxLook } from "../design/parts/fx";
import { palette } from "../design/tokens";
import { Flicker } from "./flicker";

const F = fxLook.particles;

interface P {
  s: Sprite; x: number; y: number; vx: number; vy: number; g: number; drag: number; rot: number; vr: number;
  flip: number; vf: number; flipY: boolean; life: number; max: number; delay: number; sway: number; phase: number; fade: number; size: number;
  /** the sprite's colour (white = as drawn); `align`: the sprite points where it flies */
  tint: number; align: boolean;
  /** how opaque it is at most; how much it has grown by its end (smoke: shares of its size) */
  alpha: number; grow: number;
  /** it goes out as it slows down, all of it at so many units a second (0: it does not) */
  least: number;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Emitter extends Container {
  private live: P[] = [];
  private free: P[] = [];
  private t = 0;
  /** `steady`: a scene that draws much else in the same group: its sparks come and go without the group being made anew, all of them are hidden only while none is in the air */
  constructor(public additive = false, private readonly steady = false) {
    super({ label: "particles" });
    this.eventMode = "none";
    this.renderable = !steady;
  }
  get count(): number {
    return this.live.length;
  }
  private make(t: Texture): P {
    const s = this.steady ? new Flicker() : new Sprite();
    s.texture = t;
    s.anchor.set(0.5);
    if (this.additive) s.blendMode = "add";
    s.visible = false;
    this.addChild(s);
    return {
      s, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, rot: 0, vr: 0, flip: 0, vf: 0, flipY: false,
      life: 0, max: 0, delay: 0, sway: 0, phase: 0, fade: 0, size: 0, tint: 0, align: false, alpha: 0, grow: 0, least: 0,
    };
  }
  /** Prepare a burst while the scene is built, without starting particles or consuming random draws. */
  reserve(art: ArtName, count: number): void {
    const t = tex(art), target = Math.min(F.max, count);
    while (this.free.length + this.live.length < target) this.free.push(this.make(t));
  }
  /** Copy all fields, including defaults. Callers may reuse a single recipe for the whole burst. */
  add(o: Partial<P> & { art: ArtName; x: number; y: number; size: number }): void {
    if (this.live.length >= F.max) return;
    const t = tex(o.art), p = this.free.pop() ?? this.make(t);
    p.s.texture = t;
    p.x = o.x; p.y = o.y; p.vx = o.vx ?? 0; p.vy = o.vy ?? 0;
    p.g = o.g ?? F.base.g; p.drag = o.drag ?? 0;
    p.rot = o.rot ?? Math.random() * F.base.turn; p.vr = o.vr ?? rnd(F.base.spinMin, F.base.spinMax);
    p.flip = o.flip ?? 0; p.vf = o.vf ?? 0; p.flipY = o.flipY ?? false;
    p.life = p.max = o.life ?? 1; p.delay = o.delay ?? 0; p.sway = o.sway ?? 0;
    p.phase = o.phase ?? Math.random() * F.base.turn; p.fade = o.fade ?? F.base.fade;
    p.size = o.size; p.tint = o.tint ?? palette.white; p.align = o.align ?? false;
    p.alpha = o.alpha ?? 1; p.grow = o.grow ?? 0; p.least = o.least ?? 0;
    p.s.tint = p.tint;
    this.live.push(p);
    this.renderable = true;
  }
  step(dt: number): void {
    const d = dt / 1000;
    this.t += d;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      if (p.delay > 0) {
        p.delay -= d;
        continue;
      }
      p.life -= d;
      if (p.life <= 0) {
        p.s.visible = false;
        this.free.push(p);
        this.live[i] = this.live[this.live.length - 1];
        this.live.pop();
        continue;
      }
      if (p.drag) {
        const k = Math.exp(-p.drag * d);
        p.vx *= k;
        p.vy *= k;
      }
      p.vy += p.g * d;
      p.x += (p.vx + p.sway * Math.sin(F.base.swayHz * this.t + p.phase)) * d;
      p.y += p.vy * d;
      p.rot += p.vr * d;
      p.flip += p.vf * d;
      const s = p.s;
      s.visible = true;
      s.position.set(p.x, p.y);
      s.rotation = p.align ? Math.atan2(p.vy, p.vx) : p.rot;
      const k = ((p.grow ? 1 + p.grow * (1 - p.life / p.max) : 1) * p.size) / s.texture.width;
      const f = p.vf ? Math.cos(p.flip) : 1;
      s.scale.set(p.flipY ? k : k * f, p.flipY ? k * f : k);
      s.alpha = Math.min(1, p.life * p.fade) * p.alpha;
      if (p.least) s.alpha *= Math.min(1, Math.max(0, Math.hypot(p.vx, p.vy) / p.least - 1));
    }
    if (this.steady && !this.live.length) this.renderable = false;
  }
  /** what is in the air has no more than `s` s left, and goes out from as bright and as big as it is now */
  hurry(s: number): void {
    for (let i = 0; i < this.live.length; i++) {
      const p = this.live[i];
      if (p.life <= s) continue;
      p.fade = Math.max(p.fade, Math.min(1, p.life * p.fade) / s);
      p.max *= s / p.life;
      p.life = s;
    }
  }
  clear(): void {
    for (const p of this.live) {
      p.s.visible = false;
      this.free.push(p);
    }
    this.live.length = 0;
  }
}

let boost = 1;
/** The effects lab's "how many coins" knob: multiplies every recipe's count (1 in the game). */
export const setParticleBoost = (k: number): void => void (boost = k);
const many = (n: number) => Math.max(1, Math.round(n * settings().particles * boost));
/** A number of particles for this phone: fewer on the weak ones (as every shot here). */
export const scaled = many;

/** A handful of small lights by a recipe of the scene's own look: which pictures, how fast, how long, where (the whole circle
 *  without `aMin`, `aMax`). `exact`: this many whatever the quality level (a trail of four must not become one). */
export interface Flight {
  readonly arts: readonly ArtName[]; readonly vMin: number; readonly vMax: number; readonly sizeMin: number; readonly sizeMax: number; readonly lifeMin: number; readonly lifeMax: number;
  readonly fade: number; readonly g: number; readonly drag: number; readonly aMin?: number; readonly aMax?: number; readonly align?: boolean; readonly least?: number;
}
export function fly(e: Emitter, C: Flight, x: number, y: number, n: number, o: { exact?: boolean; delay?: number } = {}): void {
  for (let i = 0, m = o.exact ? n : many(n); i < m; i++) {
    const a = rnd(C.aMin ?? 0, C.aMax ?? Math.PI * 2), v = rnd(C.vMin, C.vMax);
    e.add({ art: C.arts[i % C.arts.length], x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: C.g, drag: C.drag, size: rnd(C.sizeMin, C.sizeMax), life: rnd(C.lifeMin, C.lifeMax), fade: C.fade, delay: o.delay ?? 0, align: C.align, least: C.least });
  }
}
/** Sparks from a point: glints and stars thrown in all directions. */
export function sparks(e: Emitter, x: number, y: number, n = 10, power = 1): void {
  const C = F.sparks;
  for (let i = 0, m = many(n); i < m; i++) {
    const a = Math.random() * Math.PI * 2, v = rnd(C.vMin, C.vMax) * power;
    e.add({ art: i % 2 ? "fx_star" : "fx_glint", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + C.lift, size: rnd(C.sizeMin, C.sizeMax), life: rnd(C.lifeMin, C.lifeMax), fade: C.fade, g: C.g });
  }
}
/** Coins (and some stars) shooting up and falling. */
export function fountain(e: Emitter, x: number, y: number, n: number = F.fountain.n, power = 1): void {
  const C = F.fountain;
  for (let i = 0, m = many(n); i < m; i++) {
    const a = -Math.PI / 2 + rnd(-C.spread, C.spread), v = rnd(C.vMin, C.vMax) * power;
    const coin = i % 3 !== 2;
    e.add({
      art: coin ? "fx_coin" : i % 2 ? "fx_star" : "fx_glint", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: C.g,
      size: coin ? rnd(C.coinSizeMin, C.coinSizeMax) : rnd(C.starSizeMin, C.starSizeMax), life: rnd(C.lifeMin, C.lifeMax), vf: coin ? rnd(C.flipMin, C.flipMax) : 0, delay: Math.random() * C.delayMax,
    });
  }
}
/** Paper confetti from both sides. */
export function confetti(e: Emitter, w: number, y: number, n: number = F.confetti.n): void {
  const C = F.confetti;
  const arts: ArtName[] = ["c0", "c1", "c2", "c3", "c4", "c5"] as ArtName[];
  for (let i = 0, m = many(n); i < m; i++) {
    const left = i % 2 === 0;
    const a = left ? rnd(C.aMin, C.aMax) : Math.PI - rnd(C.aMin, C.aMax);
    const v = rnd(C.vMin, C.vMax);
    e.add({
      art: arts[i % arts.length], x: left ? -C.margin : w + C.margin, y: y + rnd(0, C.yJitter), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: C.g, drag: C.drag,
      size: rnd(C.sizeMin, C.sizeMax) * 0.5, life: C.life, fade: C.fade, vf: rnd(C.flipMin, C.flipMax), flipY: true, sway: rnd(C.swayMin, C.swayMax), delay: Math.random() * C.delayMax,
    });
  }
}
/** A firework: a ring of stars and glints that slows and fades. */
export function firework(e: Emitter, x: number, y: number, n: number = F.firework.n): void {
  const C = F.firework;
  for (let i = 0, m = many(n); i < m; i++) {
    const a = (i / m) * Math.PI * 2 + Math.random() * C.jitter, v = rnd(C.vMin, C.vMax);
    e.add({ art: i % 2 ? "fx_star" : "fx_glint", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: C.g, drag: C.drag, size: rnd(C.sizeMin, C.sizeMax), life: C.life, fade: C.fade });
  }
}
/** A soft puff of dust (misses). */
export function puff(e: Emitter, x: number, y: number, n = 10): void {
  const C = F.puff;
  for (let i = 0, m = many(n); i < m; i++) {
    const a = Math.random() * Math.PI * 2, v = rnd(C.vMin, C.vMax);
    e.add({ art: "fx_glint", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: C.g, drag: C.drag, size: rnd(C.sizeMin, C.sizeMax), life: C.life, fade: C.fade });
  }
}

/** A confetti cannon at (x, y) shooting along `angle` (rad): ribbons that flip and sway; `tints`: ribbons of these
 *  colours instead of the pictures' own (the night turbo). */
export function cannon(e: Emitter, x: number, y: number, angle: number, n: number, power = 1, tints?: number[]): void {
  const C = F.cannon;
  for (let i = 0, m = many(n); i < m; i++) {
    const a = angle + rnd(-C.spread, C.spread), v = rnd(C.vMin, C.vMax) * power;
    paper(e, C, i, x, y, a, v, tints);
  }
}
/** A popper: paper and gold stars thrown up in a wide fan from a line `w` wide with its middle at (x, y). */
export function popper(e: Emitter, x: number, y: number, w: number, n: number, tints?: number[]): void {
  const C = F.popper;
  for (let i = 0, m = many(n); i < m; i++) {
    const u = Math.random(), a = C.aMin + (C.aMax - C.aMin) * u;
    // a piece leaves the line where its direction points: the left ones from the left end
    paper(e, C, i, x + (u - 0.5) * w, y + rnd(-C.yJitter, C.yJitter), a, rnd(C.vMin, C.vMax), tints);
  }
}
type Paper = Readonly<{ g: number; drag: number; sizeMin: number; sizeMax: number; life: number; fade: number; flipMin: number; flipMax: number; swayMin: number; swayMax: number; delayMax: number; starEvery: number; starMin: number; starMax: number; starTint: keyof typeof palette }>;
const RIBBONS: ArtName[] = ["c0", "c1", "c2", "c3", "c4", "c5"] as ArtName[];
/** one piece of a paper shot: a ribbon that flips and sways, or (every `starEvery`-th) a gold star */
function paper(e: Emitter, C: Paper, i: number, x: number, y: number, a: number, v: number, tints?: number[]): void {
  const delay = Math.random() * C.delayMax, vx = Math.cos(a) * v, vy = Math.sin(a) * v;
  if (i % C.starEvery === C.starEvery - 1) e.add({ art: "fx_star", x, y, vx, vy, g: C.g, drag: C.drag, size: rnd(C.starMin, C.starMax), life: C.life * 0.5, fade: C.fade * 2, delay, tint: tints ? tints[i % tints.length] : palette[C.starTint] });
  else
    e.add({
      art: RIBBONS[i % RIBBONS.length], x, y, vx, vy, g: C.g, drag: C.drag, size: rnd(C.sizeMin, C.sizeMax) * 0.5, life: C.life, fade: C.fade,
      vf: rnd(C.flipMin, C.flipMax), flipY: true, sway: rnd(C.swayMin, C.swayMax), delay, ...(tints ? { tint: tints[i % tints.length] } : {}),
    });
}
/** A coloured firework at (x, y): streaks of `color` that point where they fly, white glints between them. */
export function salvo(e: Emitter, x: number, y: number, n: number, color: number, streak: ArtName = "fx_streak"): void {
  const C = F.salvo;
  for (let i = 0, m = many(n); i < m; i++) {
    const a = (i / m) * Math.PI * 2 + Math.random() * C.jitter, v = rnd(C.vMin, C.vMax);
    const glint = i % C.glintEvery === 0;
    e.add({
      art: glint ? "fx_glint" : streak, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: C.g, drag: C.drag,
      size: glint ? C.glintSize : rnd(C.sizeMin, C.sizeMax), life: C.life, fade: C.fade, tint: glint ? palette.white : color, align: !glint, vr: 0,
    });
  }
}
