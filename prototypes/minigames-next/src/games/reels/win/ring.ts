// The painted frame of a winning place and the lights that run round it, each with a tail; the ring of a blow.
import { Container, NineSliceSprite, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { winLook } from "../../../design/parts/reelsWin";
import { clamp01, outBack } from "../../../fx/curves";
import { bake, middle, part, spr } from "../parts";

const F = winLook.frame, C = F.comet, W = reelsLook.size.rl_w_frame![0];

/** a soft ring of light that runs out of a blow: bright at its edge, a glow within */
export function shock(): Texture {
  const S = winLook.shock, r = S.r;
  return bake("rl:shock", 2 * r, 2 * r, (c) => {
    const g = c.createRadialGradient(r, r, 0, r, r, r);
    for (const [o, color] of S.stops) g.addColorStop(o, color);
    c.fillStyle = g;
    c.fillRect(0, 0, 2 * r, 2 * r);
  });
}

function panel(): Texture {
  const { w, h, r, stops } = F.panel;
  return bake("rl:winPanel", w, h, (c) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, h / 2);
    for (const [o, color] of stops) g.addColorStop(o, color);
    c.beginPath();
    c.roundRect(0, 0, w, h, r);
    c.fillStyle = g;
    c.fill();
  });
}

export class Ring {
  /** its four corners and its crests keep their shape, only the straight sides are drawn out */
  readonly face = new NineSliceSprite({ texture: part("rl_w_frame"), leftWidth: F.corner[0], rightWidth: F.corner[0], topHeight: F.corner[1], bottomHeight: F.corner[1], anchor: 0.5 });
  readonly back = middle(panel());
  /** the lights, for the layer over the symbols */
  readonly lights = new Container({ label: "ringLights" });
  private readonly dots: Sprite[] = [];
  private k = 1;
  private w = 1;
  /** the scale its velvet stands at */
  private bx = 1;
  private by = 1;
  private h = 1;
  constructor() {
    for (let i = 0; i < C.n * C.parts; i++) {
      const s = spr("rl_glow");
      s.blendMode = "add";
      s.tint = i % C.parts ? winLook.colors.gold : winLook.colors.warm;
      this.dots.push(s);
      this.lights.addChild(s);
    }
    this.hide();
  }
  hide(): void {
    this.face.visible = this.back.visible = this.lights.visible = false;
  }
  /** round a place `w` × `h` */
  place(x: number, y: number, w: number, h: number): void {
    this.face.position.set(x, y);
    this.back.position.set(x, y);
    this.lights.position.set(x, y);
    this.w = w * F.w;
    this.h = h * F.h;
    this.k = this.w / W;
    if (this.face.height !== this.h / this.k) this.face.height = this.h / this.k;
    this.back.setSize(this.w, this.h);
    this.bx = this.back.scale.x;
    this.by = this.back.scale.y;
  }
  /** `t` s since the strike, `a`: how much of it is seen, `few`: one light instead of two */
  show(t: number, a: number, few: boolean): void {
    const u = clamp01((t - F.delay) / F.s), k = F.from + (1 - F.from) * outBack(u, F.over), seen = u > 0 && a > 0;
    this.face.visible = this.back.visible = this.lights.visible = seen;
    if (!seen) return;
    this.face.scale.set(this.k * k);
    this.face.alpha = a * clamp01(2 * u);
    this.back.scale.set(this.bx * clamp01(k), this.by * clamp01(k));
    this.back.alpha = a * u * F.panel.a;
    this.lights.alpha = a * u * C.a;
    const w = this.w - 2 * F.inset, h = this.h - 2 * F.inset, all = 2 * (w + h);
    for (let i = 0; i < this.dots.length; i++) {
      const s = this.dots[i], n = Math.floor(i / C.parts), j = i % C.parts, v = (((t - j * C.lag) * C.turns + n / C.n) % 1) + 1;
      s.visible = n === 0 || !few;
      this.at(s, (v % 1) * all, w, h);
      s.scale.set(C.k * (1 - (j / C.parts) * (1 - C.thin)));
      s.alpha = (1 - j / C.parts) * (1 - j / C.parts);
    }
  }
  private at(s: Sprite, d: number, w: number, h: number): void {
    if (d < w) s.position.set(d - w / 2, -h / 2);
    else if (d < w + h) s.position.set(w / 2, d - w - h / 2);
    else if (d < 2 * w + h) s.position.set(w / 2 - (d - w - h), h / 2);
    else s.position.set(-w / 2, h / 2 - (d - 2 * w - h));
  }
}
