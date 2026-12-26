// The podium of the chests' screens with the light on it and the bulbs round its rim. `s`: its scale. Look: design/parts/deck.ts `stage`.
import { Container, Sprite } from "pixi.js";
import { deckLook } from "../../design/parts/deck";
import { palette } from "../../design/tokens";
import { TAU } from "../../fx/curves";
import { glow } from "../../fx/textures";
import { pic } from "../../ui/pixi/kit";
import { Bulbs } from "./bulbs";

const S = deckLook.stage, P = S.podGlow;

export class Podium extends Container {
  private readonly glow = new Sprite(glow());
  private readonly bulbs = new Bulbs(S.bulbs.podium.period);
  /** what shines on it */
  readonly shine: Container[] = [this.glow, this.bulbs.on];
  /** `art`: its picture (the discount's has a wine top) */
  constructor(x: number, y: number, s: number, art: "sc_podium" | "sale_podium" = "sc_podium") {
    super({ label: "podium" });
    const { glow: g, bulbs } = this, pod = pic(art, S.podium.w * s), pw = pod.width, ph = pod.height, x0 = x - pw / 2, y0 = y - ph / 2;
    pod.position.set(x, y);
    g.anchor.set(0.5);
    g.blendMode = "add";
    g.tint = palette.gold3;
    g.width = P.w * s;
    g.height = P.h * s;
    g.position.set(x, y + (P.dy - S.podium.dy) * s);
    for (const [sx, sy, d] of S.sockets.podium) bulbs.add(x0 + sx * pw, y0 + sy * ph, d * pw, sx);
    bulbs.order(S.bulbs.podium.step);
    this.addChild(g, pod, bulbs.off, bulbs.on);
  }
  update(t: number): void {
    this.glow.alpha = P.alpha * (P.low + (1 - P.low) * (0.5 + 0.5 * Math.cos((t / P.period) * TAU * 0.5)));
    this.bulbs.update(t);
  }
}
