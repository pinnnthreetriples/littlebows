// The white frame the sum of «Лови шестерёнки» stands on: gold wheels turn behind it, a light runs round its lamps, it is thrown at the glass from above,
// squashes and rings out (last.ts). Every move is a function of its time.
import { Container, type Sprite } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { gearsLook } from "../../../design/parts/reelsGears";
import { clamp01, flash, inCubic, lerp, ring } from "../../../fx/curves";
import { middle, spr, whiteLight } from "../parts";

const P = gearsLook.plate, M = P.lamps, G = gearsLook.gear;

export class Plate extends Container {
  private readonly wheels: Sprite[] = [];
  /** the light on its rim, for the layer of the lights */
  readonly lights = new Container({ label: "plateLights" });
  private readonly lamps: Sprite[] = [];
  private clock = 0;
  /** its size now, without the squash */
  k = 1;
  constructor(label: string) {
    super({ label });
    for (const side of [-1, 1]) {
      const w = spr(G.art[0], side * P.cogs.x, P.cogs.y);
      w.scale.set((P.cogs.k * G.d) / w.texture.orig.width);
      this.wheels.push(w);
      this.addChild(w);
    }
    const face = spr(P.art);
    face.anchor.set(P.ax, P.ay);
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
  /** its light runs round it and follows it wherever it goes; called when it stands where it is to stand */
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
