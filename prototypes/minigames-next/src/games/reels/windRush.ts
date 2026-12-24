// The rush of «Тапай, заводи», under the watch: thin streaks of light that curl into it while it is wound, more and quicker with every tap; in the storm they burst out of
// it over the whole field. A set number of sprites made ahead; one that has come to its end starts again somewhere else.
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { gearsLook } from "../../design/parts/reelsGears";
import { windLook } from "../../design/parts/reelsWind";
import { scaled } from "../../fx/particles";
import { clamp01, lerp, smooth, TAU } from "../../fx/curves";
import { spr } from "./parts";

const G = windLook.gale, O = G.out, WIDE = reelsLook.stage.w;
interface Gust { s: Sprite; /** 0..1 of its way, over it: it waits */ u: number; a: number; far: number; pace: number; out: boolean; long: number; wide: number }

export class Rush extends Container {
  private readonly all: Gust[] = [];
  private midX = 0;
  private midY = 0;
  private k = 1;
  private top = 0;
  private foot = 0;
  constructor() {
    super({ label: "windRush" });
    for (let i = 0, n = scaled(G.n); i < n; i++) {
      const s = spr("rl_fm_streak");
      s.anchor.x = gearsLook.gear.tail.ax;
      s.tint = G.tints[i % G.tints.length];
      s.blendMode = "add";
      s.visible = false;
      this.all.push({ s, u: 1, a: 0, far: 0, pace: 1, out: false, long: 1, wide: 1 });
      this.addChild(s);
    }
  }
  place(x: number, y: number, k: number, top: number, foot: number): void {
    this.midX = x;
    this.midY = y;
    this.k = k;
    this.top = top;
    this.foot = foot;
  }
  /** those on their way in are blown away */
  turn(): void {
    for (let i = 0; i < this.all.length; i++) this.all[i].u = 1;
  }
  private born(g: Gust, heat: number, storm: boolean): void {
    const v = Math.random(), S = storm ? O.s : G.s;
    g.u = 0;
    g.out = storm;
    g.a = Math.random() * TAU;
    g.far = lerp(G.far[0], G.far[1], v);
    g.pace = 1 / (lerp(S[0], S[1], storm ? v : heat) * (0.8 + 0.4 * Math.random())); // not-look: not one like another
    const long = storm ? O.long : G.long, wide = storm ? O.wide : G.wide;
    g.long = lerp(long[0], long[1], storm ? Math.random() : heat);
    g.wide = lerp(wide[0], wide[1], storm ? Math.random() : heat);
  }
  /** `heat`: how hard it blows, 0: no new ones; `storm`: outwards */
  step(dt: number, heat: number, storm: boolean): void {
    const n = heat > 0 ? Math.ceil(this.all.length * (storm ? 1 : clamp01(0.2 + heat))) : 0; // not-look: a few from the first tap
    for (let i = 0; i < this.all.length; i++) {
      const g = this.all[i], { s } = g;
      if (g.u >= 1) {
        // they do not start all at once
        if (i >= n || Math.random() > dt * (storm ? 60 : 16)) {
          s.visible = false;
          continue;
        }
        this.born(g, Math.min(1, heat), storm);
      }
      g.u += dt * g.pace;
      const u = Math.min(1, g.u), q = g.out ? u * (1.4 - 0.4 * u) : u * u, r = this.k * (g.out ? lerp(O.from, O.to, q) : lerp(g.far, G.near, q)), a = g.a + (g.out ? 0 : G.curl * q); // not-look: thrown fast, drawn in faster and faster
      const x = this.midX + Math.cos(a) * r, y = this.midY + Math.sin(a) * r;
      s.visible = true;
      s.position.set(x, y);
      s.rotation = g.out ? a : a + Math.PI - (G.curl * r) / g.far / 2;
      s.scale.set(g.long * this.k * Math.min(1, u * 4) * (g.out ? 1 : 1 - q / 2), g.wide * this.k);
      s.alpha = lerp(G.a[0], G.a[1], Math.min(1, heat)) * Math.min(1, u * 4) * (1 - smooth(0.75, 1, u)) * smooth(this.top, this.top + G.edge, y) * (1 - smooth(this.foot - G.edge, this.foot, y)) * smooth(0, G.side, x) * (1 - smooth(WIDE - G.side, WIDE, x)); // not-look: the last quarter of the way
    }
  }
}
