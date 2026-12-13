// Particles (old ds/particles.js): one pool of sprites per emitter layer, stepped by the frame clock. Recipes: sparks,
// fountain of coins, confetti paper, firework, dust puff, cannon. The quality level scales how many are made.
import { Container, Sprite, type Texture } from "pixi.js";
import type { ArtName } from "../design/art";
import { tex } from "../core/assets";
import { settings } from "../core/quality";

interface P {
  s: Sprite; x: number; y: number; vx: number; vy: number; g: number; drag: number; rot: number; vr: number;
  flip: number; vf: number; flipY: boolean; life: number; max: number; delay: number; sway: number; phase: number; fade: number; size: number;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Emitter extends Container {
  private live: P[] = [];
  private free: Sprite[] = [];
  private t = 0;
  constructor(public additive = false) {
    super({ label: "particles" });
  }
  get count(): number {
    return this.live.length;
  }
  private take(t: Texture): Sprite {
    const s = this.free.pop() ?? new Sprite();
    s.texture = t;
    s.anchor.set(0.5);
    if (this.additive) s.blendMode = "add";
    s.visible = true;
    if (!s.parent) this.addChild(s);
    return s;
  }
  add(o: Partial<P> & { art: ArtName; x: number; y: number; size: number }): void {
    const s = this.take(tex(o.art));
    this.live.push({
      s, x: o.x, y: o.y, vx: o.vx ?? 0, vy: o.vy ?? 0, g: o.g ?? 900, drag: o.drag ?? 0, rot: o.rot ?? Math.random() * 6.28, vr: o.vr ?? rnd(-6, 6),
      flip: o.flip ?? 0, vf: o.vf ?? 0, flipY: o.flipY ?? false, life: o.life ?? 1, max: o.life ?? 1, delay: o.delay ?? 0, sway: o.sway ?? 0,
      phase: o.phase ?? Math.random() * 6.28, fade: o.fade ?? 4, size: o.size,
    });
    s.visible = false;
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
        this.free.push(p.s);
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
      p.x += (p.vx + p.sway * Math.sin(3 * this.t + p.phase)) * d;
      p.y += p.vy * d;
      p.rot += p.vr * d;
      p.flip += p.vf * d;
      const s = p.s;
      s.visible = true;
      s.position.set(p.x, p.y);
      s.rotation = p.rot;
      const k = p.size / s.texture.width;
      const f = p.vf ? Math.cos(p.flip) : 1;
      s.scale.set(p.flipY ? k : k * f, p.flipY ? k * f : k);
      s.alpha = Math.min(1, p.life * p.fade);
    }
  }
  clear(): void {
    for (const p of this.live) {
      p.s.visible = false;
      this.free.push(p.s);
    }
    this.live.length = 0;
  }
}

let boost = 1;
/** The effects lab's "how many coins" knob: multiplies every recipe's count (1 in the game). */
export const setParticleBoost = (k: number): void => void (boost = k);
const many = (n: number) => Math.max(1, Math.round(n * settings().particles * boost));

/** Sparks from a point: glints and stars thrown in all directions. */
export function sparks(e: Emitter, x: number, y: number, n = 10, power = 1): void {
  for (let i = 0, m = many(n); i < m; i++) {
    const a = Math.random() * Math.PI * 2, v = rnd(120, 340) * power;
    e.add({ art: i % 2 ? "fx_star" : "fx_glint", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, size: rnd(12, 30), life: rnd(0.45, 0.75), fade: 3, g: 600 });
  }
}
/** Coins (and some stars) shooting up and falling. */
export function fountain(e: Emitter, x: number, y: number, n = 22, power = 1): void {
  for (let i = 0, m = many(n); i < m; i++) {
    const a = -Math.PI / 2 + rnd(-1.25, 1.25), v = rnd(260, 740) * power;
    const coin = i % 3 !== 2;
    e.add({
      art: coin ? "fx_coin" : i % 2 ? "fx_star" : "fx_glint", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 900,
      size: coin ? rnd(26, 42) : rnd(18, 36), life: rnd(1.5, 2.5), vf: coin ? rnd(6, 12) : 0, delay: Math.random() * 0.12,
    });
  }
}
/** Paper confetti from both sides. */
export function confetti(e: Emitter, w: number, y: number, n = 30): void {
  const arts: ArtName[] = ["c0", "c1", "c2", "c3", "c4", "c5"] as ArtName[];
  for (let i = 0, m = many(n); i < m; i++) {
    const left = i % 2 === 0;
    const a = left ? rnd(-1.3, -0.6) : Math.PI - rnd(-1.3, -0.6);
    const v = rnd(500, 900);
    e.add({
      art: arts[i % 6], x: left ? -10 : w + 10, y: y + rnd(0, 80), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 260, drag: 1.6,
      size: rnd(40, 62) * 0.5, life: 4.5, fade: 2, vf: rnd(8, 14), flipY: true, sway: rnd(30, 70), delay: Math.random() * 0.2,
    });
  }
}
/** A firework: a ring of stars and glints that slows and fades. */
export function firework(e: Emitter, x: number, y: number, n = 18): void {
  for (let i = 0, m = many(n); i < m; i++) {
    const a = (i / m) * Math.PI * 2 + Math.random() * 0.3, v = rnd(130, 340);
    e.add({ art: i % 2 ? "fx_star" : "fx_glint", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 170, drag: 2.3, size: rnd(14, 26), life: 1.15, fade: 2.5 });
  }
}
/** A soft puff of dust (misses). */
export function puff(e: Emitter, x: number, y: number, n = 10): void {
  for (let i = 0, m = many(n); i < m; i++) {
    const a = Math.random() * Math.PI * 2, v = rnd(40, 160);
    e.add({ art: "fx_glint", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: -30, drag: 2.5, size: rnd(10, 22), life: 0.9, fade: 2 });
  }
}
