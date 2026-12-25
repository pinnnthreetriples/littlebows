// The rush of «Тапай, заводи», behind the watch: gold that falls past with the streams, drifting motes at first, long threads at last, thickest along the bars and the sides, thin behind the
// watch; every tap throws a swell of light down the streams. All of it runs at the pace of the hands: when the time stops it hangs in the air. A set number of sprites made ahead.
import type { Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { gearsLook } from "../../design/parts/reelsGears";
import { rushLook } from "../../design/parts/reelsRush";
import { approach, clamp01, lerp, smooth } from "../../fx/curves";
import { Flickers } from "../../fx/flicker";
import { scaled } from "../../fx/particles";
import { blink } from "./parts";

const T = rushLook.thread, F = rushLook.swell, S = rushLook.shift, WIDE = reelsLook.stage.w, LANES = T.lanes.length;
interface Thread { s: Sprite; lane: readonly [number, number, number]; /** its head */ y: number; v: number; /** how thick it is */ k: number; /** how lit it is, 0..1: 0 while it waits */ on: number }
interface Swell { s: Sprite; /** 0..1 of its way */ u: number; long: number; a: number }

export class Rush extends Flickers {
  private readonly threads: Thread[] = [];
  private readonly swells: Swell[] = [];
  private swellAt = 0;
  private top = 0;
  private foot = 0;
  private shifted = 0;
  constructor() {
    super({ label: "windRush" });
    for (let i = 0; i < F.n; i++) {
      const s = blink("rl_glow", WIDE / 2);
      s.tint = F.tint;
      this.swells.push({ s, u: 1, long: 1, a: 0 });
      this.addChild(s);
    }
    for (let i = 0, n = scaled(T.n); i < n; i++) {
      const s = blink("rl_fm_streak");
      s.anchor.x = gearsLook.gear.tail.ax;
      s.rotation = Math.PI / 2;
      s.tint = T.tints[i % T.tints.length];
      this.threads.push({ s, lane: T.lanes[i % LANES], y: Infinity, v: 1, k: 1, on: 0 });
      this.addChild(s);
    }
    for (const s of this.children) {
      s.blendMode = "add";
      s.visible = false;
    }
  }
  place(top: number, foot: number): void {
    this.top = top;
    this.foot = foot;
    for (const f of this.swells) f.s.setSize(F.w, F.h);
  }
  /** a new spin */
  fresh(): void {
    this.shifted = 0;
    for (const t of this.threads) t.on = 0;
    for (const f of this.swells) f.u = 1;
    for (const s of this.children) s.visible = false;
  }
  /** a tap throws the streams on; `stage`: a change of gear */
  push(pace: number, stage: boolean): void {
    const f = this.swells[this.swellAt++ % this.swells.length];
    f.u = 0;
    f.long = lerp(F.s[0], F.s[1], pace);
    f.a = stage ? F.stage : lerp(F.a[0], F.a[1], pace);
    this.shifted = Math.max(this.shifted, stage ? S.stage : S.tap);
  }
  /** `pace`: how fast the hands run; `flow`: how much of the time still runs, 0: it stands; `on`: there is something to see */
  step(dt: number, pace: number, flow: number, on: boolean): void {
    this.shifted = approach(this.shifted, 0, S.rate, dt);
    const fast = pace + this.shifted, v = T.v[0] * (T.v[1] / T.v[0]) ** fast * flow, n = this.threads.length * lerp(T.few, 1, Math.min(1, fast * 1.15)), wide = lerp(T.wide[0], T.wide[1], fast), a = lerp(T.a[0], T.a[1], Math.min(1, fast)); // not-look: all of them are there before the top
    for (let i = 0; i < this.threads.length; i++) {
      const t = this.threads[i], { s } = t, live = on && i < n;
      t.on = clamp01(t.on + (live ? dt / T.inS : -dt / T.outS));
      if (s.visible !== t.on > 0) s.visible = t.on > 0;
      if (!s.visible) {
        t.y = Infinity;
        continue;
      }
      const own = v * t.v, long = Math.min(T.most, Math.max(T.least, own * T.open));
      if (t.y - long > this.foot) {
        // the first of them are all over the field already, the next ones come in from under the arch
        const first = t.y === Infinity;
        t.v = 1 + T.vary * (2 * Math.random() - 1);
        t.k = 1 + T.thick * (2 * Math.random() - 1);
        t.y = first ? lerp(this.top, this.foot, Math.random()) : this.top - own * T.up * Math.random();
        s.x = t.lane[0] + t.lane[1] * (2 * Math.random() - 1);
      }
      t.y += own * dt;
      s.y = t.y;
      s.scale.set(long / s.texture.width, Math.min(wide * t.k, long * T.round));
      s.alpha = a * t.lane[2] * t.on;
    }
    for (let i = 0; i < this.swells.length; i++) {
      const f = this.swells[i], { s } = f;
      if (f.u < 1) f.u += (dt * flow) / f.long;
      s.visible = f.u < 1;
      if (!s.visible) continue;
      s.y = lerp(this.top, this.foot, f.u);
      s.alpha = f.a * (1 - smooth(0.6, 1, f.u)); // not-look: the last part of its way
    }
  }
}
