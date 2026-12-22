// What the parts of «Сапёр» share: the layers of small lights, smoke and ribbons (pools, fx/particles.ts), the scale the stage is
// drawn at, whether the player asked for less motion, and the timelines (the scene counts them: while none runs nothing is
// drawn anew).
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { palette } from "../../design/tokens";
import { settings } from "../../core/quality";
import { Emitter, fly } from "../../fx/particles";

const F = sapperLook.fx;

export interface Field {
  /** lights over everything (added), and smoke, dust and ribbons under them */
  lights: Emitter;
  mist: Emitter;
  /** less motion: no flashes, no flights, the hats change over instead of turning */
  still: boolean;
  /** the scale of the stage on the screen (letters under 12 px grow back) */
  shown(): number;
  timeline(): gsap.core.Timeline;
}

const jitter = (v: number): number => (Math.random() * 2 - 1) * v;

export const stars = (f: Field, x: number, y: number, n: number, kind: "stars" | "up" | "big" | "hot" | "show" = "stars"): void => {
  if (!f.still) fly(f.lights, F[kind], x, y, n);
};
/** one light of a trail (a trail keeps its number on every quality level) */
export const mote = (f: Field, x: number, y: number): void => fly(f.lights, F.trail, x, y, 1, { exact: true });

/** Dust from under a landed hat, to both sides. */
export function dust(f: Field, x: number, y: number, n: number, k: number): void {
  const D = F.dust;
  for (let i = 0, m = Math.ceil(n * settings().particles); i < m; i++) {
    const side = i % 2 ? 1 : -1;
    f.mist.add({ art: "bg_glow", x: x + side * D.x + jitter(D.jitter), y, vx: side * D.v * k * (0.5 + Math.random()), vy: D.vy, g: 0, drag: 2, size: D.w * k, life: D.life, fade: 3, grow: D.grow, alpha: D.alpha, tint: palette[D.tint], vr: 0 });
  }
}

/** One puff of smoke: size, rise and drift over its life (px), how much it grows. */
export interface Puff { size?: number; rise?: number; drift?: number; life?: number; delay?: number; grow?: number; i?: number }
export function puff(f: Field, x: number, y: number, o: Puff = {}): void {
  const P = F.puff, life = o.life ?? P.life, arts = sapperArt.smoke;
  // it slows down as it rises: with this drag it covers its way by the end of its life
  const drag = 2 / life, k = drag / (1 - Math.exp(-2));
  f.mist.add({
    art: arts[(o.i ?? Math.floor(Math.random() * arts.length)) % arts.length], x, y, vx: (o.drift ?? jitter(P.drift)) * k, vy: (o.rise ?? P.rise) * k, g: 0, drag,
    size: o.size ?? P.size, life, fade: 2 / life, grow: o.grow ?? P.grow, alpha: P.alpha, delay: o.delay ?? 0, vr: jitter(0.5),
  });
}
/** Ribbons of paper thrown about by the blast. */
export function ribbons(f: Field, x: number, y: number): void {
  const B = sapperLook.bomb.blast.ribbons;
  for (let i = 0, m = Math.ceil(B.n * settings().particles); i < m; i++) {
    const a = Math.random() * Math.PI * 2, v = B.vMin + Math.random() * (B.vMax - B.vMin);
    f.mist.add({ art: F.ribbons[i % F.ribbons.length], x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + B.lift, g: B.g, drag: 1, size: B.sizeMin + Math.random() * (B.sizeMax - B.sizeMin), life: B.life, fade: 3, vf: 10, flipY: true });
  }
}
