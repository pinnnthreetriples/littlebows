// The stars over the welcome window, made only of the game's own pictures (the faceted and the puffy stars, the glints and
// sparkles): each star sways and breathes on its own beat, the glints twinkle between them, a glow swells behind the big
// one and a burst of sparks flies off it now and then. Origin: the middle of the bottom edge.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { introLook } from "../../design/parts/intro";
import { ease } from "../../design/tokens";
import { D2R, TAU } from "../../fx/curves";
import { halo } from "../../fx/textures";
import { Emitter, sparks } from "../../fx/particles";
import { pic } from "../pixi/kit";

const S = introLook.stars;

interface Star { sp: Sprite; base: number; i: (typeof S.items)[number] }
interface Glint { sp: Sprite; base: number; i: (typeof S.glints)[number] }

export class Stars extends Container {
  private stars: Star[] = [];
  private glints: Glint[] = [];
  private glow = new Sprite();
  private burst = new Emitter(true);
  private next: number = S.burst.every;
  /** 0..1: how far the stars are in (the entrance) */
  private k = 0;

  constructor() {
    super({ label: "stars" });
    this.glow.texture = halo();
    this.glow.anchor.set(0.5);
    this.glow.blendMode = "add";
    this.glow.position.set(S.items[0].x, S.items[0].y);
    this.addChild(this.glow);
    for (const i of S.items) {
      const sp = pic(i.art, i.size);
      sp.position.set(i.x, i.y);
      this.stars.push({ sp, base: sp.scale.x, i });
      this.addChild(sp);
    }
    for (const i of S.glints) {
      const sp = pic(i.art, i.size);
      sp.blendMode = "add";
      sp.position.set(i.x, i.y);
      this.glints.push({ sp, base: sp.scale.x, i });
      this.addChild(sp);
    }
    this.addChild(this.burst);
    this.update(0, 0);
  }

  /** the stars pop in one after another */
  enter(): void {
    gsap.to(this, { k: 1, duration: S.in.duration + S.in.step * this.stars.length, ease: ease.linear });
  }

  update(dt: number, t: number): void {
    const dk = this.k;
    this.stars.forEach(({ sp, base, i }, n) => {
      // each star's own share of the entrance
      const u = Math.max(0, Math.min(1, (dk * (S.in.duration + S.in.step * this.stars.length) - n * S.in.step) / S.in.duration));
      const grow = S.in.from + (1 - S.in.from) * u;
      const w = TAU / i.period;
      sp.rotation = (i.turn + i.sway * Math.sin(w * t + i.phase)) * D2R;
      sp.scale.set(base * grow * (1 + i.breathe * Math.sin(w * t * 2 + i.phase)));
      sp.alpha = u;
    });
    for (const { sp, base, i } of this.glints) {
      // lit for `lit` of its period: grows to full and back, turning slowly
      const p = (((t + i.phase) / i.period) % 1 + 1) % 1;
      const lit = p < i.lit ? Math.sin((p / i.lit) * Math.PI) : 0;
      sp.visible = lit > 0 && dk > 0;
      sp.scale.set(base * lit * dk);
      sp.rotation = p * TAU * S.glintTurn;
      sp.alpha = lit;
    }
    this.glow.width = this.glow.height = S.glow.size * (1 + S.glow.swell * Math.sin((TAU / S.items[0].period) * t));
    this.glow.alpha = S.glow.alpha * dk;
    if (dk > 0 && t >= this.next) {
      this.next = t + S.burst.every;
      sparks(this.burst, S.items[0].x, S.burst.y, S.burst.n, S.burst.power);
    }
    this.burst.step(dt);
  }
}
