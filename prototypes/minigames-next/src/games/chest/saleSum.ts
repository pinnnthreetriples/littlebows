// The great «−25%» of the discount: on the page under the arch, and in the window that asks whether to give it up. It can catch fire (fx/burn.ts): the tongues rise behind it, its
// letters char from their feet up and are gone, sparks fly off. Look: design/parts/sale.ts.
import { Container, Sprite } from "pixi.js";
import { saleLook } from "../../design/parts/sale";
import { palette } from "../../design/tokens";
import { Burn, Flames } from "../../fx/burn";
import type { Emitter } from "../../fx/particles";
import { glow } from "../../fx/textures";
import { Sticker } from "../../ui/pixi/sticker";
import { rnd } from "./common";

const E = saleLook.burn.embers;

export class SaleSum extends Container {
  readonly word: Sticker;
  private readonly letters: Burn;
  private readonly flames: Flames;
  private readonly light = new Sprite(glow());
  private owed = 0;
  /** sparks a second */
  sparks = 0;
  constructor(text: string, zoom: number, fit: number, fire: { w: number; h: number; foot: number }, private readonly fx: Emitter) {
    super({ label: "saleSum" });
    this.word = new Sticker({ text, role: "win", zoom, fit, letters: true });
    this.letters = new Burn(this.word);
    this.flames = new Flames(fire.w, fire.h);
    this.flames.y = fire.foot;
    const G = saleLook.ask.light;
    this.light.anchor.set(0.5);
    this.light.blendMode = "add";
    this.light.tint = palette[G.tint];
    this.light.setSize(fire.w * G.w, fire.h * G.h);
    this.addChild(this.light, this.flames, this.word, this.letters);
    this.eventMode = "none";
    this.burnt = this.heat = 0;
  }
  /** how much of it is gone, 0..1 */
  get burnt(): number {
    return this.letters.k;
  }
  set burnt(k: number) {
    this.letters.k = k;
    this.letters.visible = k > 0 && k < 1 && Burn.able;
    this.word.visible = k < 1 && !this.letters.visible;
    // no shader to burn it with: it fades
    if (!Burn.able) this.word.alpha = 1 - k;
  }
  /** how high the tongues stand, 0..1 */
  get heat(): number {
    return this.flames.k;
  }
  set heat(k: number) {
    this.flames.k = k;
    this.flames.visible = k > 0 && Burn.able;
    this.light.alpha = k * saleLook.ask.light.alpha;
    this.light.visible = k > 0;
  }
  update(t: number, dt: number): void {
    if (this.letters.visible) this.letters.tick(t);
    if (this.flames.visible) this.flames.tick(t);
    this.owed += (this.sparks * dt) / 1000; // not-look: ms
    for (; this.owed >= 1; this.owed--) this.ember();
  }
  private ember(): void {
    const p = this.fx.toLocal({ x: rnd(-0.5, 0.5) * this.word.textWidth, y: rnd(0, 0.5) * this.word.textHeight }, this), pick = Math.floor(Math.random() * E.tints.length); // not-look: from its lower half
    this.fx.add({ art: E.art, x: p.x, y: p.y, vx: rnd(-E.side, E.side), vy: -rnd(E.up[0], E.up[1]), g: 0, sway: E.sway, size: rnd(E.size[0], E.size[1]), life: rnd(E.life[0], E.life[1]), tint: palette[E.tints[pick]] });
  }
}
