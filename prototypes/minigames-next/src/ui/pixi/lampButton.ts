// The lamp button (old ds/fx.js layerBtn): gold frame, green (or violet) glass, a light band sweeping over the glass,
// a ring of 22 lamps with a running light, the label in sticker text. 700:261 proportions, origin at its centre.
import { Container, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { Sticker } from "./sticker";
import { pressable } from "./kit";
import { palette } from "../../design/tokens";

const N = 22;
export class LampButton extends Container {
  readonly w: number;
  readonly h: number;
  private glass: Sprite;
  private band: Sprite;
  private lampsOff: Sprite[] = [];
  private lampsOn: Sprite[] = [];
  private star: Sprite;
  word: Sticker;
  private t0 = Math.random() * 10;
  constructor(text: string, w: number, opts: { violet?: boolean; onTap?: () => void; fit?: number } = {}) {
    super({ label: "lampButton" });
    this.w = w;
    this.h = (w * 261) / 700;
    const fr = new Sprite(tex("bt_frame"));
    fr.anchor.set(0.5);
    fr.width = w;
    fr.height = this.h;
    this.glass = new Sprite(tex("bt_glass"));
    this.glass.anchor.set(0.5);
    this.glass.width = w * 0.8786;
    this.glass.height = this.h * 0.6973;
    this.glass.y = this.h * (0.1456 + 0.6973 / 2) - this.h / 2;
    if (opts.violet) this.glass.tint = palette.violet3;
    this.band = new Sprite(tex("bt_glass"));
    this.band.anchor.set(0.5);
    this.band.blendMode = "add";
    this.band.tint = palette.white;
    this.band.alpha = 0;
    this.band.width = this.glass.width;
    this.band.height = this.glass.height;
    this.band.y = this.glass.y;
    const bs = 0.055 * w;
    // lamp ring: a stadium around the glass
    const R = 0.154 * w, X0 = 0.1864 * w, L = w - 2 * X0, YC = 0.1857 * w;
    const per = 2 * L + 2 * Math.PI * R;
    for (let n = 0; n < N; n++) {
      const s = ((n + 0.5) / N) * per;
      let x: number, y: number;
      if (s < L) [x, y] = [X0 + s, YC - R];
      else if (s < L + Math.PI * R) {
        const a = (s - L) / R - Math.PI / 2;
        [x, y] = [X0 + L + R * Math.cos(a), YC + R * Math.sin(a)];
      } else if (s < 2 * L + Math.PI * R) [x, y] = [X0 + L - (s - L - Math.PI * R), YC + R];
      else {
        const a = (s - 2 * L - Math.PI * R) / R + Math.PI / 2;
        [x, y] = [X0 + R * Math.cos(a), YC + R * Math.sin(a)];
      }
      const off = new Sprite(tex("bt_off"));
      off.anchor.set(0.5);
      off.width = off.height = bs;
      off.position.set(x - w / 2, y - this.h / 2 + (this.h - 2 * YC) / 2 * 0);
      off.y = y - this.h / 2;
      const on = new Sprite(tex("bt_on"));
      on.anchor.set(0.5);
      on.width = on.height = bs * 1.6;
      on.position.copyFrom(off.position);
      on.blendMode = "add";
      this.lampsOff.push(off);
      this.lampsOn.push(on);
    }
    this.star = new Sprite(tex("bt_star"));
    this.star.anchor.set(0.5);
    this.star.blendMode = "add";
    this.star.position.set(w * (0.5 - 0.09) - this.h * 0.2 * 0, -this.h * 0.5 + this.h * 0.06 + this.h * 0.2);
    this.word = new Sticker({ text, style: "btnGreen", fit: opts.fit ?? w * 0.72, letters: true, hot: true });
    this.word.y = this.glass.y - 1;
    this.addChild(fr, this.glass, ...this.lampsOff, this.band, ...this.lampsOn, this.star, this.word);
    if (opts.onTap) pressable(this, opts.onTap, { scale: 0.94, hit: { x: -w / 2, y: -this.h / 2, w, h: this.h } });
  }

  update(t: number): void {
    const tt = t + this.t0;
    // running light: each lamp bright then dims over 1.8 s, phase by index
    for (let n = 0; n < N; n++) {
      const u = (((tt + ((n % 11) / 11) * 1.7) % 1.8) + 1.8) % 1.8 / 1.8;
      const a = u < 0.1 ? 1 - u : u < 0.42 ? 0.9 - ((u - 0.1) / 0.32) * 0.78 : 0.12;
      this.lampsOn[n].alpha = a;
    }
    // sweep band: 3.6 s period, crosses between 55 % and 85 %
    const p = ((tt - 1.2) % 3.6 + 3.6) % 3.6 / 3.6;
    const k = p < 0.55 ? 0 : p > 0.85 ? 0 : (p - 0.55) / 0.3;
    this.band.alpha = k > 0 ? Math.sin(Math.PI * k) * 0.35 : 0;
    this.band.visible = this.band.alpha > 0.01;
    // twinkle star: 0–80 % nothing, then pops and turns
    const q = (tt % 3.6) / 3.6;
    const sk = q < 0.8 ? 0 : q < 0.86 ? (q - 0.8) / 0.06 : 1 - (q - 0.86) / 0.14;
    this.star.visible = sk > 0.01;
    this.star.scale.set((sk * this.h * 0.4) / this.star.texture.height);
    this.star.rotation = q * 2;
  }
}
