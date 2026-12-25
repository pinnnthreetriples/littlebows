// A row of lamps on the discount's stage: each is painted dark on its band, over it lies the same glass lit, over that its light. How bright a light is
// is written by the machine with the other lamps (Machine.lamps); the glass follows it. A blow flares them all.
import type { Container, Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { clamp01 } from "../../fx/curves";
import { spr } from "../reels/parts";

export interface Row { readonly at: readonly (readonly [number, number, number])[]; readonly size: number; readonly glow: number; readonly base: number; readonly more: number; readonly flareS: number }

export class Bulbs {
  readonly glows: Sprite[] = [];
  private readonly lit: Sprite[] = [];
  private since = Infinity;
  private how = 0;
  /** 1: they burn, 0: they are out */
  power = 1;
  /** `glass`: where the lit ones lie; `lights`: where their light does */
  constructor(private readonly L: Row, glass: Container, lights: Container, private readonly bright: number) {
    const k = L.size / reelsLook.size.rl_dk_bulb![0];
    for (const [x, y, w] of L.at) {
      const b = spr("rl_dk_bulb", x, y, k), g = spr("rl_glow", x, y, L.glow);
      b.scale.x *= w;
      g.scale.x *= w;
      g.blendMode = "add";
      this.lit.push(b);
      this.glows.push(g);
      glass.addChild(b);
      lights.addChild(g);
    }
  }
  flare(how = 1): void {
    this.since = 0;
    this.how = how;
  }
  step(dt: number): void {
    const { L, lit, glows, power, bright } = this, u = clamp01((this.since += dt) / L.flareS), more = this.how * (1 - u) ** 2;
    for (let i = 0; i < lit.length; i++) {
      const a = Math.min(1, glows[i].alpha / bright + more);
      glows[i].alpha = a * bright * power;
      lit[i].alpha = Math.min(1, L.base + L.more * a) * power;
    }
  }
}
