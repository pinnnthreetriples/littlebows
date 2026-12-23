// The caught gears of «Лови шестерёнки» over their sum: one after another they fly out of the counter, fall into a low arch and catch each other's teeth.
// They are a true train: one angle turns them all, every second one the other way, tooth in gap. A new one gives the whole train a kick. At the end they
// run faster and dive one by one into the emerald. Built once; nothing is made while it runs.
import { Container, type Sprite } from "pixi.js";
import { gearsLook } from "../../../design/parts/reelsGears";
import { bell, clamp01, inCubic, lerp, outBack, ring, TAU } from "../../../fx/curves";
import { spr } from "../parts";

const T = gearsLook.last.train, PITCH = TAU / T.teeth;
interface Tooth { s: Sprite; hot: Sprite; shade: Sprite; x: number; y: number; /** its own angle when the train's is nothing */ base: number; landed: number; at: number }

export class Train {
  readonly body = new Container({ label: "train" });
  readonly shine = new Container({ label: "trainShine" });
  private readonly gears: Tooth[] = [];
  private n = 0;
  private k = 1;
  private angle = 0;
  private speed = 0;
  /** s since something sat down on it */
  private dipped = -1;
  constructor(most: number, /** the gear `i` has caught the teeth of the others, there */ private readonly bite: (i: number, x: number, y: number) => void) {
    const shades = this.body.addChild(new Container());
    for (let i = 0; i < most; i++) {
      const s = spr("rl_wd_gear"), hot = spr("rl_wd_gear"), shade = spr("rl_wd_gear");
      hot.blendMode = "add";
      shade.tint = T.shade.tint;
      shades.addChild(shade);
      this.body.addChild(s);
      this.shine.addChild(hot);
      this.gears.push({ s, hot, shade, x: 0, y: 0, base: 0, landed: -1, at: 0 });
    }
  }
  /** s from the first one's start to the last one's bite */
  get whole(): number {
    return this.gears[this.n - 1].at + T.s;
  }
  /** `n` gears are to come: how big they are, where each stands (from the middle of the sum), how its teeth meet its neighbour's */
  start(n: number): void {
    this.n = n;
    // every second one stands higher, as in a clock, the same on both sides; two neighbours are always as far apart as their teeth need
    const wide = Math.sqrt(T.mesh ** 2 - 4 * T.zig ** 2), d = Math.min(T.d, T.room / (n * wide + 1 - wide)), high = (i: number): number => (n === 2 ? i : Math.min(i, n - 1 - i) % 2);
    const step = (i: number): number => 2 * Math.asin((d * (high(i) === high(i - 1) ? T.mesh : wide)) / (2 * T.r));
    let a = 0;
    for (let i = 1; i < n; i++) a -= step(i) / 2;
    const low = T.foot - d / 2 + T.r * Math.cos(a);
    this.k = d / this.gears[0].s.texture.orig.width;
    this.angle = 0;
    this.speed = T.spin;
    this.dipped = -1;
    for (const q of this.gears) {
      q.s.visible = q.hot.visible = q.shade.visible = false;
      q.landed = -1;
    }
    for (let i = 0; i < n; i++) {
      const q = this.gears[i], far = T.r + 2 * d * T.zig * high(i);
      if (i) a += step(i);
      q.x = far * Math.sin(a);
      q.y = low - far * Math.cos(a);
      q.at = q.base = 0;
      if (!i) continue;
      const p = this.gears[i - 1];
      q.at = p.at + lerp(T.lag[0], T.lag[1], (i - 1) / Math.max(1, n - 2)) + (i === n - 1 ? T.wait : 0);
      // where they touch, a tooth of the one stands in a gap of the other (a tooth is on top when it is not turned)
      q.base = 2 * Math.atan2(q.y - p.y, q.x - p.x) - p.base - PITCH / 2;
    }
  }
  /** something sits down on the middle of the arch */
  dip(): void {
    this.dipped = 0;
  }
  /** `t`: s since the first one set off; `fromY`: where the counter is; `race` 0 to 1: how it races; `out`: how far it is on its way to `x`, `y` */
  step(t: number, dt: number, fromY: number, race: number, out: number, x: number, y: number): void {
    this.speed = lerp(T.spin, this.speed, Math.exp(-dt * T.calm)) + (out * T.rush + race * T.race) * dt;
    if (this.dipped >= 0) this.dipped += dt;
    this.angle += this.speed * dt;
    for (let i = 0; i < this.n; i++) {
      const q = this.gears[i], { s, hot, shade } = q, v = t - q.at, u = clamp01(v / T.s), left = 1 - u;
      s.visible = v > 0;
      if (!s.visible) continue;
      if (u >= 1 && q.landed < 0) {
        q.landed = 0;
        this.speed += T.kick;
        this.bite(i, q.x, q.y);
      }
      if (q.landed >= 0) q.landed += dt;
      const w = inCubic(out * (1 + T.late) - (T.late * i) / Math.max(1, this.n - 1)), side = q.x < 0 ? -1 : 1, go = inCubic(u), near = 1 + T.over * ring(q.landed, T.hz, T.damp);
      // down out of the counter, aside, and up into its place from under it
      const px = lerp(0, q.x, outBack(u, T.wide)), py = lerp(fromY, q.y, go) + T.sag * bell(u) * left;
      const dip = this.dipped < 0 ? 0 : T.dip * bell((this.dipped - Math.abs(i - (this.n - 1) / 2) * T.dipLag) / T.dipS);
      s.position.set(lerp(px, x, w) + side * T.bow * bell(w), lerp(py, y, w) + dip);
      const k = this.k * lerp(T.from, 1, u) * (1 + T.near * bell(u)) * (q.landed < 0 ? 1 : near) * lerp(1, T.end, w);
      s.scale.set(k);
      s.rotation = (i % 2 ? -1 : 1) * this.angle + q.base + side * T.turns * left * left;
      const h = q.landed < 0 ? left * 0.5 : Math.exp(-q.landed * T.hotOut); // not-look: half lit as it flies
      hot.visible = h > gearsLook.few;
      hot.alpha = h;
      hot.position.copyFrom(s.position);
      hot.scale.copyFrom(s.scale);
      hot.rotation = s.rotation;
      shade.visible = true;
      shade.position.set(s.x + T.shade.x, s.y + T.shade.y);
      shade.scale.copyFrom(s.scale);
      shade.rotation = s.rotation;
      shade.alpha = T.shade.a * u * (1 - w);
    }
  }
}
