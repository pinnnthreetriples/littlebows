// What a tap that winds throws out of the watch of «Тапай, заводи»: four shots, one after another, so that no two taps in a row look alike: jets off its rim the way it turns, a ring of rubies, a
// fountain of gears out of its crown, a spiral of stars and moons. The more it is wound the more flies; a change of gear fires two of them at once.
import { windLook } from "../../design/parts/reelsWind";
import { lerp, TAU } from "../../fx/curves";
import { type Emitter, scaled } from "../../fx/particles";
import type { Watch } from "./windWatch";

const L = windLook.salvo, J = L.jets, O = L.ring, G = L.fountain, S = L.spiral;
type Pair = readonly [number, number];
const between = (p: Pair): number => lerp(p[0], p[1], Math.random());

export class Salvo {
  private turn = 0;
  constructor(private readonly things: Emitter, private readonly sparks: Emitter, private readonly watch: Watch) {}
  /** a new spin begins with the first of them */
  fresh(): void {
    this.turn = 0;
  }
  /** `level`: how far it is wound, 0..1; `stage`: a change of gear */
  fire(level: number, stage: boolean): void {
    this.shot(this.turn, level);
    if (stage) this.shot(this.turn + 1, level);
    this.turn++;
  }
  private shot(i: number, level: number): void {
    [this.jets, this.ring, this.fountain, this.spiral][i % L.kinds].call(this, level);
  }
  /** one thing from the angle `a` of the rim: `out` units a s away from the middle, `on` along the rim */
  private throw(o: typeof J | typeof O | typeof S, i: number, a: number, out: number, on: number, delay: number): void {
    const { body, size } = this.watch, c = Math.cos(a), s = Math.sin(a), r = L.r * size;
    this.things.add({ art: o.arts[i % o.arts.length], x: body.x + c * r, y: body.y + s * r, vx: c * out - s * on, vy: s * out + c * on - o.up, g: o.g, drag: o.drag, size: between(o.size), life: between(o.life), fade: L.fade, vr: (Math.random() - 0.5) * 2 * L.spin, delay }); // not-look: either way round
  }
  private streak(a: number, out: number, on: number): void {
    const { body, size } = this.watch, T = L.streak, c = Math.cos(a), s = Math.sin(a), r = L.r * size;
    this.sparks.add({ art: "rl_fm_streak", x: body.x + c * r, y: body.y + s * r, vx: c * out - s * on, vy: s * out + c * on, g: 0, drag: T.drag, size: between(T.size), life: between(T.life), fade: T.fade, align: true, tint: T.tint, least: T.least });
  }
  private jets(level: number): void {
    const n = scaled(lerp(J.n[0], J.n[1], level)), v = lerp(J.v[0], J.v[1], level), from = this.watch.turned;
    for (let i = 0; i < n; i++) {
      // three of a jet leave one after another
      const a = from + (Math.floor(i / J.one) * TAU * J.one) / n, k = 1 - (i % J.one) * J.slower;
      this.throw(J, i, a, v * k * J.out, v * k, (i % J.one) * J.lag);
      if (i % J.one === 0) this.streak(a, v * J.out, v);
    }
  }
  private ring(level: number): void {
    const n = scaled(lerp(O.n[0], O.n[1], level)), v = lerp(O.v[0], O.v[1], level), from = this.watch.turned;
    for (let i = 0; i < n; i++) {
      const a = from + (i / n) * TAU;
      this.throw(O, i, a, v, 0, 0);
      if (i % 2) this.streak(a, v, 0);
    }
  }
  private fountain(level: number): void {
    const { body, size } = this.watch, n = scaled(lerp(G.n[0], G.n[1], level));
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? (i / (n - 1)) * 2 - 1 : 0, a = -TAU / 4 + u * G.spread, v = between(G.v) * lerp(1, G.more, level);
      this.things.add({ art: G.arts[i % G.arts.length], x: body.x, y: body.y + G.y * size, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: G.g, drag: G.drag, size: between(G.size), life: between(G.life), fade: L.fade, vr: u * L.spin, delay: Math.abs(u) * G.lag });
    }
  }
  private spiral(level: number): void {
    const n = scaled(lerp(S.n[0], S.n[1], level)), v = lerp(S.v[0], S.v[1], level), from = this.watch.turned;
    for (let i = 0; i < n; i++) {
      const u = i / n, a = from + (i % S.arms) * (TAU / S.arms) + u * S.wind;
      this.throw(S, i, a, v * lerp(S.least, 1, u), v * S.on, u * S.lag);
      if (i % 2) this.streak(a, v, v * S.on);
    }
  }
}
