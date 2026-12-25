// The one switch of the game: green with the knob at the end when on (the profile, the owner's editor). Its origin is its middle.
import gsap from "gsap";
import { Container, type Sprite } from "pixi.js";
import { uiLook } from "../../design/parts/ui";
import { ease } from "../../design/tokens";
import { plate, type PlateLook } from "./frames";

const T = uiLook.toggle;

export class Toggle extends Container {
  private lit: Sprite[];
  private dark: Sprite[];
  private k = { v: 0 };
  constructor(on: boolean) {
    super({ label: "toggle" });
    const part = (w: number, h: number, look: PlateLook): Sprite => {
      const p = plate(w, h, look);
      p.anchor.set(0.5);
      return this.addChild(p);
    };
    const off = part(T.w, T.h, T.off), green = part(T.w, T.h, T.on);
    this.dark = [off, part(T.knob, T.knob, T.knobOff)];
    this.lit = [green, part(T.knob, T.knob, T.knobOn)];
    this.k.v = on ? 1 : 0;
    this.draw();
  }
  private draw(): void {
    const k = this.k.v, x = (2 * k - 1) * ((T.w - T.h) / 2);
    this.lit[1].x = this.dark[1].x = x;
    for (const s of this.lit) s.alpha = k;
    for (const s of this.dark) s.alpha = 1 - k;
  }
  turn(on: boolean): void {
    gsap.to(this.k, { v: on ? 1 : 0, duration: T.slide, ease: ease.out, overwrite: true, onUpdate: () => void (this.destroyed || this.draw()) });
  }
}
