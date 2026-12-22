// The dim of the tutorial with a lit window cut out of it, and the gold rim around the window. Both are drawn on a canvas
// of the screen's size (the window may be a circle and a rounded box that overlap: a canvas takes the union as it is, where
// a vector hole would break), redrawn while the tutorial is open (the lit object moves and the window follows it).
import { CanvasSource, Container, Sprite, Texture } from "pixi.js";
import { introLook } from "../../design/parts/intro";
import { hex, rgba } from "../../design/tokens";
import { lerp } from "../../fx/curves";

const W = introLook.window;

export type Shape = { kind: "circle"; x: number; y: number; r: number } | { kind: "box"; x: number; y: number; w: number; h: number; r: number; /** the upper corners' own radius (half the width: an arch) */ top?: number };
export type Spot = Shape[];

/** the smallest rectangle around a spot (screen px) */
export function around(spot: Spot): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of spot) {
    const [a, b, c, d] = s.kind === "circle" ? [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r] : [s.x, s.y, s.x + s.w, s.y + s.h];
    x0 = Math.min(x0, a);
    y0 = Math.min(y0, b);
    x1 = Math.max(x1, c);
    y1 = Math.max(y1, d);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** a circle of the spot's own measure: the wheel's rim and a pad */
export const ring = (x: number, y: number, r: number, pad: number): Shape => ({ kind: "circle", x, y, r: r + pad });
/** a rounded box from a rectangle on the screen and a pad */
export const box = (b: { x: number; y: number; w: number; h: number }, pad: number, r: number = W.radius): Shape => ({ kind: "box", x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2, r });

/** a box whose top is an arch: a doorway */
export const arch = (b: { x: number; y: number; w: number; h: number }, pad: number): Shape => ({ kind: "box", x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2, r: W.radius, top: b.w / 2 + pad });

class Layer {
  readonly cv = document.createElement("canvas");
  readonly cx = this.cv.getContext("2d")!;
  readonly sprite = new Sprite();
  private source: CanvasSource | null = null;
  res = 1;
  resize(w: number, h: number, res: number): void {
    this.res = res;
    this.cv.width = Math.max(1, Math.round(w * res));
    this.cv.height = Math.max(1, Math.round(h * res));
    this.source?.destroy();
    this.source = new CanvasSource({ resource: this.cv, resolution: res });
    this.sprite.texture = new Texture({ source: this.source });
    this.sprite.width = w;
    this.sprite.height = h;
  }
  begin(): CanvasRenderingContext2D {
    const c = this.cx;
    c.setTransform(this.res, 0, 0, this.res, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    return c;
  }
  end(): void {
    this.source?.update();
  }
  dispose(): void {
    this.source?.destroy();
  }
}

function trace(c: CanvasRenderingContext2D, spot: Spot, k: number): void {
  c.beginPath();
  // the window opens from a share of its size around its own middle
  const u = lerp(W.from, 1, k);
  for (const s of spot) {
    if (s.kind === "circle") {
      c.moveTo(s.x + s.r * u, s.y);
      c.arc(s.x, s.y, s.r * u, 0, Math.PI * 2);
      continue;
    }
    const w = s.w * u, h = s.h * u, x = s.x + (s.w - w) / 2, y = s.y + (s.h - h) / 2, r = Math.min(s.r, w / 2, h / 2), a = Math.min((s.top ?? s.r) * u, w / 2, h / 2);
    c.moveTo(x + a, y);
    c.arcTo(x + w, y, x + w, y + h, a);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, a);
    c.closePath();
  }
}

export class Lit extends Container {
  private dimL = new Layer();
  private rimL = new Layer();
  private w = 0;
  private h = 0;

  constructor() {
    super({ label: "lit" });
    this.addChild(this.dimL.sprite, this.rimL.sprite);
  }

  /** how dark the dim is, 0..1 of its design alpha */
  set fade(v: number) {
    this.dimL.sprite.alpha = v * introLook.dim.alpha;
  }

  resize(w: number, h: number, res: number): void {
    this.w = w;
    this.h = h;
    this.dimL.resize(w, h, res);
    this.rimL.resize(w, h, res);
  }

  /** `k` 0..1: how far the window is open (0 = no window); `t` seconds, for the rim's pulse */
  draw(spot: Spot | null, k: number, t: number): void {
    const d = this.dimL.begin();
    d.fillStyle = hex(introLook.dim.color);
    d.fillRect(0, 0, this.w, this.h);
    const r = this.rimL.begin();
    if (spot && k > 0) {
      d.globalCompositeOperation = "destination-out";
      trace(d, spot, k);
      d.fill();
      // the rim: strokes twice as wide as shown, then the inside of the window is taken off them (so the overlap of two
      // shapes has no line through it)
      const R = W.rim;
      r.lineJoin = "round";
      trace(r, spot, k);
      r.lineWidth = R.glowW * 2;
      r.strokeStyle = rgba(R.glowColor, R.glowAlpha * k * (1 - R.pulse + R.pulse * Math.sin((t / R.pulsePeriod) * Math.PI * 2)));
      r.stroke();
      r.lineWidth = R.w * 2;
      r.strokeStyle = hex(R.color);
      r.globalAlpha = k;
      r.stroke();
      r.globalAlpha = 1;
      r.globalCompositeOperation = "destination-out";
      r.fill();
    }
    this.dimL.end();
    this.rimL.end();
  }

  dispose(): void {
    this.dimL.dispose();
    this.rimL.dispose();
    this.destroy({ children: true });
  }
}
