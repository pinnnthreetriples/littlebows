// The lamp button (old ds/fx.js layerBtn): gold frame, green (or violet) glass, a light band sweeping over the glass,
// a ring of lamps with a running light, the label in sticker text. Origin at its centre.
import { CanvasSource, Container, Sprite, Texture } from "pixi.js";
import { tex } from "../../core/assets";
import { Sticker, type StickerOpts } from "./sticker";
import { pressable } from "./kit";
import { palette } from "../../design/tokens";
import { uiLook } from "../../design/parts/ui";

const L = uiLook.lampButton;
const N = L.lamps;

/** The violet glass: the green glass picture with its hues turned, baked once (a tint only darkens green). */
let violetTex: Texture | null = null;
function violetGlass(): Texture {
  if (violetTex) return violetTex;
  const g = tex("bt_glass"), r = g.source.resolution;
  const w = Math.round(g.frame.width * r), h = Math.round(g.frame.height * r);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  c.drawImage(g.source.resource as CanvasImageSource, g.frame.x * r, g.frame.y * r, w, h, 0, 0, w, h);
  const img = c.getImageData(0, 0, w, h), d = img.data;
  const a = (L.violet.deg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), s = L.violet.saturate, b = L.violet.brightness;
  const V = L.violet;
  for (let i = 0; i < d.length; i += 4) {
    const rgb = [d[i], d[i + 1], d[i + 2]];
    const out = [0, 1, 2].map((k) => [0, 1, 2].reduce((sum, j) => sum + (V.base[k][j] + cs * V.byCos[k][j] + sn * V.bySin[k][j]) * rgb[j], 0));
    const grey = out[0] * V.luma[0] + out[1] * V.luma[1] + out[2] * V.luma[2];
    for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, (grey + (out[k] - grey) * s) * b));
  }
  c.putImageData(img, 0, 0);
  violetTex = new Texture({ source: new CanvasSource({ resource: cv }) });
  return violetTex;
}
export class LampButton extends Container {
  readonly w: number;
  readonly h: number;
  /** the glass (other layers go just above it) */
  readonly glass: Sprite;
  private band: Sprite;
  private lampsOff: Sprite[] = [];
  private lampsOn: Sprite[] = [];
  private star: Sprite;
  word: Sticker;
  /** how its word is drawn (to draw its other words ahead with warmStickers) */
  readonly wordOpts: Omit<StickerOpts, "text">;
  private t0 = Math.random() * L.phaseSpan;
  constructor(text: string, w: number, opts: { violet?: boolean; onTap?: () => void; fit?: number; tone?: { size: number; sw: number; depth: number }; kind?: keyof typeof L.kinds } = {}) {
    super({ label: "lampButton" });
    this.w = w;
    this.h = (w * L.ratio.h) / L.ratio.w;
    const fr = new Sprite(tex("bt_frame"));
    fr.anchor.set(0.5);
    fr.width = w;
    fr.height = this.h;
    this.glass = new Sprite(tex("bt_glass"));
    this.glass.anchor.set(0.5);
    this.glass.width = w * L.glass.w;
    this.glass.height = this.h * L.glass.h;
    this.glass.y = this.h * (L.glass.top + L.glass.h / 2) - this.h / 2;
    if (opts.violet) this.glass.texture = violetGlass();
    const kind = opts.kind ? L.kinds[opts.kind] : null;
    if (kind) this.glass.texture = tex(kind.glass);
    this.band = new Sprite(tex("bt_glass"));
    this.band.anchor.set(0.5);
    this.band.blendMode = "add";
    this.band.tint = palette.white;
    this.band.alpha = 0;
    this.band.width = this.glass.width;
    this.band.height = this.glass.height;
    this.band.y = this.glass.y;
    const bs = L.lampSize * w;
    // lamp ring: a stadium around the glass
    const R = L.ring.r * w, X0 = L.ring.x0 * w, LL = w - 2 * X0, YC = L.ring.yc * w;
    const per = 2 * LL + 2 * Math.PI * R;
    for (let n = 0; n < N; n++) {
      const s = ((n + 0.5) / N) * per;
      let x: number, y: number;
      if (s < LL) [x, y] = [X0 + s, YC - R];
      else if (s < LL + Math.PI * R) {
        const a = (s - LL) / R - Math.PI / 2;
        [x, y] = [X0 + LL + R * Math.cos(a), YC + R * Math.sin(a)];
      } else if (s < 2 * LL + Math.PI * R) [x, y] = [X0 + LL - (s - LL - Math.PI * R), YC + R];
      else {
        const a = (s - 2 * LL - Math.PI * R) / R + Math.PI / 2;
        [x, y] = [X0 + R * Math.cos(a), YC + R * Math.sin(a)];
      }
      const off = new Sprite(tex("bt_off"));
      off.anchor.set(0.5);
      off.width = off.height = bs;
      off.position.set(x - w / 2, y - this.h / 2 + (this.h - 2 * YC) / 2 * 0);
      off.y = y - this.h / 2;
      const on = new Sprite(tex("bt_on"));
      on.anchor.set(0.5);
      on.width = on.height = bs * L.onK;
      on.position.copyFrom(off.position);
      on.blendMode = "add";
      this.lampsOff.push(off);
      this.lampsOn.push(on);
    }
    this.star = new Sprite(tex("bt_star"));
    this.star.anchor.set(0.5);
    this.star.blendMode = "add";
    this.star.position.set(w * (0.5 - L.star.dx) - this.h * L.star.dxK * 0, -this.h * 0.5 + this.h * L.star.top + this.h * L.star.drop);
    this.wordOpts = { style: kind?.style ?? "btnGreen", ...(opts.tone ? { tone: { ...opts.tone } } : {}), fit: opts.fit ?? w * L.fitK, letters: true, hot: true, own: kind?.own } as const;
    this.word = new Sticker({ text, ...this.wordOpts });
    this.word.y = this.glass.y - 1;
    this.addChild(fr, this.glass, ...this.lampsOff, this.band, ...this.lampsOn, this.star, this.word);
    if (opts.onTap) pressable(this, opts.onTap, { scale: L.pressScale, hit: { x: -w / 2, y: -this.h / 2, w, h: this.h } });
  }

  private dimmed = false;
  /** «off» (old .spin.off, the «УДАЧИ!» state): a dim glass, no sweep, the lamps glow low */
  setOff(on: boolean): void {
    this.dimmed = on;
    this.glass.tint = on ? palette[uiLook.lampButton.off.tint] : palette.white;
  }

  /** switches the glass between green and violet (the quantity chips of the discount window) */
  setViolet(on: boolean): void {
    this.glass.texture = on ? violetGlass() : tex("bt_glass");
  }

  update(t: number): void {
    const tt = t + this.t0;
    // running light: each lamp bright then dims over one cycle, phase by index
    for (let n = 0; n < N; n++) {
      const u = (((tt + ((n % L.phaseMod) / L.phaseMod) * L.phaseSpread) % L.lampPeriod) + L.lampPeriod) % L.lampPeriod / L.lampPeriod;
      const a = u < L.peak ? 1 - u : u < L.dimEnd ? L.dimFrom - ((u - L.peak) / L.dimSpan) * L.dimDrop : L.lampFloor;
      this.lampsOn[n].alpha = this.dimmed ? a * uiLook.lampButton.off.lampK : a;
    }
    // sweep band: a slow period, crosses in part of it
    const B = L.sweep;
    const p = ((tt - B.delay) % B.period + B.period) % B.period / B.period;
    const k = p < B.from ? 0 : p > B.to ? 0 : (p - B.from) / B.span;
    this.band.alpha = k > 0 && !this.dimmed ? Math.sin(Math.PI * k) * B.alpha : 0;
    this.band.visible = this.band.alpha > L.minAlpha;
    // twinkle star: most of the period nothing, then pops and turns
    const S = L.twinkle;
    const q = (tt % S.period) / S.period;
    const sk = q < S.from ? 0 : q < S.peak ? (q - S.from) / S.growSpan : 1 - (q - S.peak) / S.fadeSpan;
    this.star.visible = sk > L.minAlpha && !this.dimmed;
    this.star.scale.set((sk * this.h * S.size) / this.star.texture.height);
    this.star.rotation = q * 2;
  }
}
