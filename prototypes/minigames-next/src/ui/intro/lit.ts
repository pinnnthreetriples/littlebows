// The dim of the tutorial with a lit window cut out of it, and the gold rim around the window. Both are drawn on a canvas
// of the screen's size (the window may be a circle and a rounded box that overlap: a canvas takes the union as it is, where
// a vector hole would break), redrawn only when what they show changed (the lit object moves and the window follows it, or
// the screen changed). While the window stands, the rim's pulse is the alpha of its glow, kept on a canvas of its own.
import { CanvasSource, Container, Rectangle, Sprite, Texture } from "pixi.js";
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
    // a frame of its own: the rim's pictures are cut to the window (crop)
    this.sprite.texture = new Texture({ source: this.source, frame: new Rectangle(0, 0, this.source.width, this.source.height), dynamic: true });
    this.sprite.width = w;
    this.sprite.height = h;
    this.sprite.position.set(0, 0);
  }
  /** only this part of the canvas is drawn on the screen (whole canvas px): the rest of it is empty */
  crop(x: number, y: number, w: number, h: number): void {
    const t = this.sprite.texture, f = t.frame, res = this.res;
    const x0 = Math.max(0, Math.floor(x * res)), y0 = Math.max(0, Math.floor(y * res));
    const x1 = Math.min(this.cv.width, Math.ceil((x + w) * res)), y1 = Math.min(this.cv.height, Math.ceil((y + h) * res));
    f.x = x0 / res;
    f.y = y0 / res;
    f.width = Math.max(0, x1 - x0) / res;
    f.height = Math.max(0, y1 - y0) / res;
    t.update();
    this.sprite.position.set(f.x * this.sprite.scale.x, f.y * this.sprite.scale.y);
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
  private glowL = new Layer();
  private rimL = new Layer();
  private w = 0;
  private h = 0;
  /** the numbers the canvases were last drawn from (empty: draw them) */
  private seen: number[] = [];
  /** the window stands: its glow is a picture of its own, and the pulse is that picture's alpha */
  private split = false;

  constructor() {
    super({ label: "lit" });
    this.addChild(this.dimL.sprite, this.glowL.sprite, this.rimL.sprite);
  }

  /** how dark the dim is, 0..1 of its design alpha */
  set fade(v: number) {
    this.dimL.sprite.alpha = v * introLook.dim.alpha;
  }

  resize(w: number, h: number, res: number): void {
    this.w = w;
    this.h = h;
    this.dimL.resize(w, h, res);
    this.glowL.resize(w, h, res);
    this.rimL.resize(w, h, res);
    this.seen.length = 0;
  }

  /** `k` 0..1: how far the window is open (0 = no window); `t` seconds, for the rim's pulse */
  draw(spot: Spot | null, k: number, t: number): void {
    const R = W.rim, pulse = 1 - R.pulse + R.pulse * Math.sin((t / R.pulsePeriod) * Math.PI * 2);
    const moved = this.changed(spot, k), open = !!spot && k > 0;
    // a window that moves is painted every frame anyway: the glow goes on the rim's canvas, two canvases to send, not three.
    // The first frame it stands the two are parted, and from then on nothing is painted
    if (moved) {
      this.split = false;
      this.paintDim(spot, k);
      if (open) this.paintRim(spot, k, pulse);
      this.glowL.sprite.visible = false;
      this.rimL.sprite.visible = open;
    } else if (open && !this.split) {
      this.split = true;
      this.paintGlow(spot, k);
      this.paintRim(spot, k, 0);
      this.glowL.sprite.visible = true;
    }
    if (this.split) this.glowL.sprite.alpha = pulse;
  }

  /** keeps the window's numbers; says whether any differs from the last call */
  private changed(spot: Spot | null, k: number): boolean {
    const seen = this.seen, open = !!spot && k > 0;
    // no window: only the dim, which shows neither the spot nor `k`
    const n = open ? 1 + spot.length * 6 : 1; // not-look: six numbers a shape
    let diff = seen.length !== n;
    seen.length = n;
    diff = this.keep(0, open ? k : 0) || diff;
    if (!open) return diff;
    for (let i = 0; i < spot.length; i++) {
      const s = spot[i], at = 1 + i * 6, circle = s.kind === "circle"; // not-look: as above
      diff = this.keep(at, circle ? 1 : 0) || diff;
      diff = this.keep(at + 1, s.x) || diff;
      diff = this.keep(at + 2, s.y) || diff;
      diff = this.keep(at + 3, s.r) || diff;
      diff = this.keep(at + 4, circle ? 0 : s.w) || diff;
      diff = this.keep(at + 5, circle ? 0 : s.h) || diff; // not-look: as above
    }
    return diff;
  }
  private keep(i: number, v: number): boolean {
    if (this.seen[i] === v) return false;
    this.seen[i] = v;
    return true;
  }

  private paintDim(spot: Spot | null, k: number): void {
    const d = this.dimL.begin();
    d.fillStyle = hex(introLook.dim.color);
    d.fillRect(0, 0, this.w, this.h);
    if (spot && k > 0) {
      d.globalCompositeOperation = "destination-out";
      trace(d, spot, k);
      d.fill();
    }
    this.dimL.end();
  }

  // the rim: strokes twice as wide as shown, then the inside of the window is taken off them (so the overlap of two
  // shapes has no line through it)

  /** the soft stroke on `c`, `a` of its full strength */
  private glow(c: CanvasRenderingContext2D, spot: Spot, k: number, a: number): void {
    const R = W.rim;
    trace(c, spot, k);
    c.lineWidth = R.glowW * 2;
    c.strokeStyle = rgba(R.glowColor, R.glowAlpha * k * a);
    c.stroke();
  }

  private paintGlow(spot: Spot, k: number): void {
    const g = this.glowL.begin();
    g.lineJoin = "round";
    this.glow(g, spot, k, 1);
    g.globalCompositeOperation = "destination-out";
    g.fill();
    this.finish(this.glowL, spot);
  }

  /** the crisp stroke, over the soft one of `glow` strength (0: the soft one is on its own canvas) */
  private paintRim(spot: Spot, k: number, glow: number): void {
    const R = W.rim, r = this.rimL.begin();
    r.lineJoin = "round";
    if (glow) this.glow(r, spot, k, glow);
    else trace(r, spot, k);
    r.lineWidth = R.w * 2;
    r.strokeStyle = hex(R.color);
    r.globalAlpha = k;
    r.stroke();
    r.globalAlpha = 1;
    r.globalCompositeOperation = "destination-out";
    r.fill();
    this.finish(this.rimL, spot);
  }

  /** the rim's canvas is empty but for the window's surroundings: only they are drawn */
  private finish(layer: Layer, spot: Spot): void {
    const b = around(spot), pad = W.rim.glowW + 1; // not-look: a pixel for the antialiasing
    layer.crop(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
    layer.end();
  }

  dispose(): void {
    this.dimL.dispose();
    this.glowL.dispose();
    this.rimL.dispose();
    this.destroy({ children: true });
  }
}
