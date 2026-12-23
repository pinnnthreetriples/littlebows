// The painted plate of «Лови шестерёнки»: jewelled wheels turn behind it, it is thrown at the glass from above, squashes and rings out. The
// first one says the rule and flies away into the arch; the last one carries the sum (last.ts). Every move is a function of its time.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { gearsLook } from "../../../design/parts/reelsGears";
import { bigLook } from "../../../design/parts/reelsBig";
import { clamp01, flash, inCubic, lerp, ring } from "../../../fx/curves";
import { middle, spr, whiteLight } from "../parts";

const P = gearsLook.plate, M = P.lamps, G = gearsLook.gear;

export class Plate extends Container {
  private readonly wheels: Sprite[] = [];
  /** the lamps on its rim, for the layer of the lights */
  readonly lights = new Container({ label: "plateLights" });
  private readonly lamps: Sprite[] = [];
  private clock = 0;
  /** its size now, without the squash */
  k = 1;
  constructor(label: string) {
    super({ label });
    for (const side of [-1, 1]) {
      const w = spr(G.art[0], side * P.cogs.x, P.cogs.y, P.cogs.k);
      this.wheels.push(w);
      this.addChild(w);
    }
    const face = spr(P.art as ArtName);
    face.anchor.y = P.ay;
    this.addChild(face);
    for (const [x, y] of bigLook.plate.lamps.at)
      for (const k of [M.halo, M.k]) {
        const s = middle(whiteLight(), x, y, k);
        s.tint = k === M.k ? gearsLook.colors.warm : gearsLook.colors.gold;
        s.blendMode = "add";
        this.lamps.push(s);
        this.lights.addChild(s);
      }
    this.visible = this.lights.visible = false;
  }
  /** its lamps run round it and follow it wherever it goes; called when it stands where it is to stand */
  glow(dt: number, bright: number): void {
    const { lights } = this;
    this.clock += dt * M.hz;
    lights.visible = this.visible;
    lights.position.copyFrom(this.position);
    lights.scale.copyFrom(this.scale);
    lights.rotation = this.rotation;
    lights.alpha = this.alpha;
    for (let i = 0; i < this.lamps.length; i += 2) {
      const a = Math.max(bright, lerp(M.dim, 1, flash(this.clock - (i / 2) * M.step, M.pow)));
      this.lamps[i].alpha = a * M.haloA;
      this.lamps[i + 1].alpha = a;
    }
  }
  /** `t`: s since it was thrown; it strikes at `fallS` */
  slam(t: number, from: number, fallS: number, dt: number): void {
    const u = clamp01(t / fallS), q = P.squash * ring(t - fallS, P.hz, P.damp) * (t < fallS ? 0 : 1);
    this.visible = t > 0;
    this.k = P.k * lerp(from, 1, inCubic(u));
    this.scale.set(this.k * (1 + q), this.k * (1 - q));
    this.alpha = clamp01(u * 2);
    this.rotation = P.turn * (1 - u) + (P.turn / 4) * ring(t - fallS, P.hz, P.damp);
    for (let i = 0; i < 2; i++) this.wheels[i].rotation += (i ? 1 : -1) * dt * P.cogs.spin;
  }
}

/** a wave that runs through the symbols from a blow: each is thrown away from it and swings back */
export interface Waved { x: number; y: number; pivot: { set(x: number, y?: number): void }; rotation: number }
export class Wave {
  private x = 0;
  private y = 0;
  private k = 0;
  private t = -1;
  /** it still runs */
  get on(): boolean {
    return this.t >= 0;
  }
  private cells: readonly Waved[] = [];
  hit(cells: readonly Waved[], x: number, y: number, k: number): void {
    this.cells = cells;
    this.x = x;
    this.y = y;
    this.k = k;
    this.t = 0;
  }
  step(dt: number): void {
    const V = gearsLook.wave;
    if (this.t < 0) return;
    this.t += dt;
    const over = this.t >= V.s, left = 1 - this.t / V.s;
    for (let i = 0; i < this.cells.length; i++) {
      const c = this.cells[i], dx = c.x - this.x, dy = c.y - this.y, r = Math.hypot(dx, dy) || 1, t = this.t - r / V.speed, d = t > 0 && !over ? this.k * Math.sin(t * V.hz) * Math.exp(-t * V.damp) * left : 0;
      c.pivot.set((-dx / r) * d * V.push, (-dy / r) * d * V.push);
      c.rotation = d * V.push * V.turn * (dx < 0 ? -1 : 1);
    }
    if (over) this.t = -1;
  }
}
