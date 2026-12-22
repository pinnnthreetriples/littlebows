// Layered prize parts. Every part of every prize (clapper body, stick, ticket, arrow, coin…) is baked ONCE with its own
// soft shadow into one shared runtime atlas, so all prizes on screen draw in one batch. A Painter is an immediate-mode
// "put this part here" API over pooled sprites: the old rig code ports line by line, each part moves on its own.
// Normal parts and glowing (additive) twins go to two containers, so a wheel of prizes is two batches, not twenty.
import { Container, Matrix, Sprite, type Texture } from "pixi.js";
import { ATLAS_RES, atlasPiece } from "./atlas";
import type { ArtName } from "../../design/art";
import { rgba } from "../../design/tokens";
import { tex } from "../../core/assets";
import { uiLook } from "../../design/parts/ui";
import { fineCap } from "../../fx/curves";

/** `k`: how many times finer than its size the part is baked (1: as it is drawn on the wheel); the painter draws it
 *  1 / k as big, so a part shown `k` times bigger than on the wheel still has a pixel of its own for every pixel of the screen */
export interface Part { tex: Texture; w: number; h: number; ax: number; ay: number; k: number }
const M = uiLook.painter.margin;

/** Bakes parts (art name, drawn width in CSS px), each with its soft shadow, into the shared atlas. */
/** a colour change baked into a part: a canvas filter, over the whole picture or only inside `inner` of its radius */
export interface Recolor { filter: string; inner?: number }
/** `fine`: the parts are baked this many times bigger than they are drawn on the wheel (a prize shown big: the win
 *  window's), their shadows with them, each as far as its art goes (`fineCap`); they keep their sizes in the rig (Part.k) */
export function bakeParts<K extends string>(list: Record<K, [ArtName, number] | [ArtName, number, Recolor]>, ask = 1): Record<K, Part> {
  const out = {} as Record<K, Part>;
  for (const [k, [name, w0, re]] of Object.entries(list) as [K, [ArtName, number, Recolor?]][]) {
    const t = tex(name);
    const h0 = (w0 * t.frame.height) / t.frame.width;
    const fine = ask > 1 ? fineCap(ask, t.frame.width * t.source.resolution, w0 * ATLAS_RES) : 1;
    const w = w0 * fine, h = h0 * fine, m = M * fine;
    const piece = atlasPiece(w + m * 2, h + m * 2, (c) => {
      // shadows are not scaled by the transform: give them in device pixels
      c.shadowColor = rgba("ink5", 0.5);
      c.shadowBlur = uiLook.painter.shadowBlur * ATLAS_RES * fine;
      c.shadowOffsetY = uiLook.painter.shadowDy * ATLAS_RES * fine;
      if (re && !re.inner) c.filter = re.filter;
      blit(c, name, m, m, w, h);
      c.filter = "none";
      if (re?.inner) {
        // only the centre changes colour (a gold frame stays gold)
        c.shadowColor = "transparent";
        c.save();
        c.beginPath();
        c.arc(m + w / 2, m + h / 2, (w / 2) * re.inner, 0, Math.PI * 2);
        c.clip();
        c.clearRect(m, m, w, h);
        c.filter = re.filter;
        blit(c, name, m, m, w, h);
        c.restore();
      }
    });
    out[k] = { tex: piece, w: w0, h: h0, ax: 0, ay: 0, k: fine };
  }
  return out;
}

/** Immediate-mode drawing of parts with a canvas-like matrix stack. */
/** how deep save() may nest; a frame's matrices live in one preallocated array (no array per save, no garbage per frame) */
const DEPTH = 16;
const CELLS = 6; // not-look: cells of a 2D matrix
export class Painter {
  private n = 0;
  private g = 0;
  private stack = new Float64Array(DEPTH * CELLS);
  private sp = 0;
  private m = new Float64Array([1, 0, 0, 1, 0, 0]);
  private glowAlpha = 0;
  alpha = 1;
  /** when set, every normal part's box (without its shadow margin) is added to it: how big a drawing really is */
  box: { x0: number; y0: number; x1: number; y1: number } | null = null;
  constructor(public normal: Container, public glow: Container) {}

  begin(): void {
    this.n = 0;
    this.g = 0;
    this.m.set(IDENTITY);
    this.sp = 0;
    this.glowAlpha = 0;
  }
  end(): void {
    const a = this.normal.children, b = this.glow.children;
    for (let i = this.n; i < a.length; i++) a[i].visible = false;
    for (let i = this.g; i < b.length; i++) b[i].visible = false;
  }
  save(): void {
    if (this.sp >= DEPTH) throw new Error("Painter: save() nested too deep");
    this.stack.set(this.m, this.sp * CELLS);
    this.sp++;
  }
  restore(): void {
    if (this.sp === 0) {
      this.m.set(IDENTITY);
      return;
    }
    this.sp--;
    this.m.set(this.stack.subarray(this.sp * CELLS, this.sp * CELLS + CELLS));
  }
  translate(x: number, y: number): void {
    const m = this.m;
    m[4] += m[0] * x + m[2] * y;
    m[5] += m[1] * x + m[3] * y; // not-look: matrix cell index
  }
  rotate(r: number): void {
    if (!r) return;
    const m = this.m, cs = Math.cos(r), sn = Math.sin(r);
    const a = m[0], b = m[1], c = m[2], d = m[3];
    m[0] = a * cs + c * sn;
    m[1] = b * cs + d * sn;
    m[2] = -a * sn + c * cs;
    m[3] = -b * sn + d * cs;
  }
  scale(sx: number, sy = sx): void {
    const m = this.m;
    m[0] *= sx;
    m[1] *= sx;
    m[2] *= sy;
    m[3] *= sy;
  }
  glowOn(a: number): void {
    this.glowAlpha = a;
  }
  glowOff(): void {
    this.glowAlpha = 0;
  }
  /** Draw a part: (x, y) is where its pivot goes, (px, py) the pivot inside the part as fractions. */
  put(p: Part, x: number, y: number, rot = 0, sx = 1, sy = sx, px = 0.5, py = 0.5, alpha = 1): void {
    const glow = this.glowAlpha > 0;
    const a = alpha * this.alpha * (glow ? this.glowAlpha : 1);
    if (a <= uiLook.painter.minAlpha || sx === 0 || sy === 0) return;
    const parent = glow ? this.glow : this.normal;
    const i = glow ? this.g++ : this.n++;
    let s = parent.children[i] as Sprite | undefined;
    if (!s) {
      s = new Sprite(p.tex);
      if (glow) s.blendMode = "add";
      parent.addChild(s);
    }
    s.visible = true;
    if (s.texture !== p.tex) s.texture = p.tex;
    s.anchor.set((p.w * px + M) / (p.w + M * 2), (p.h * py + M) / (p.h + M * 2));
    s.alpha = a;
    // local matrix = current * T(x,y) * R(rot) * S(sx,sy)
    const m = this.m;
    const tx = m[4] + m[0] * x + m[2] * y, ty = m[5] + m[1] * x + m[3] * y; // not-look: matrix cell index
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const A = (m[0] * cs + m[2] * sn) * sx, B = (m[1] * cs + m[3] * sn) * sx;
    const C = (-m[0] * sn + m[2] * cs) * sy, D = (-m[1] * sn + m[3] * cs) * sy;
    const f = 1 / p.k;
    s.setFromMatrix(MAT.set(A * f, B * f, C * f, D * f, tx, ty));
    const bx = this.box;
    if (bx && !glow)
      for (const [u, v] of [[-px, -py], [1 - px, -py], [-px, 1 - py], [1 - px, 1 - py]]) {
        const x = tx + A * u * p.w + C * v * p.h, y = ty + B * u * p.w + D * v * p.h;
        bx.x0 = Math.min(bx.x0, x);
        bx.x1 = Math.max(bx.x1, x);
        bx.y0 = Math.min(bx.y0, y);
        bx.y1 = Math.max(bx.y1, y);
      }
  }
}
const MAT = new Matrix();
const IDENTITY = [1, 0, 0, 1, 0, 0];

/** the picture alone, cut out of its atlas page, before it is drawn smaller */
const cut = document.createElement("canvas");

/** how many pixels wide a loaded picture is */
export function pixelsOf(name: ArtName): number {
  const t = tex(name);
  return Math.round(t.frame.width * t.source.resolution);
}

/** Draws a picture from a loaded atlas onto a 2D canvas (for one-time bakes). The picture is first copied out of its page
 *  as it is, pixel for pixel, and only then drawn at its new size: drawn smaller straight from the page, a phone's browser
 *  (WebKit) mixes in the pixels of the pictures packed next to it, which gave dark lines along a picture's edges (owner
 *  2026-12-16: «на телефоне в ячейке я видел черные полосы у бабочки и у коробки»). */
export function blit(c: CanvasRenderingContext2D, name: ArtName, x: number, y: number, w: number, h: number): void {
  const t = tex(name);
  const r = t.source.resolution;
  const f = t.frame;
  const sw = Math.round(f.width * r), sh = Math.round(f.height * r);
  if (cut.width !== sw || cut.height !== sh) {
    cut.width = sw;
    cut.height = sh;
  }
  const k = cut.getContext("2d")!;
  k.clearRect(0, 0, sw, sh);
  k.drawImage(t.source.resource as CanvasImageSource, Math.round(f.x * r), Math.round(f.y * r), sw, sh, 0, 0, sw, sh);
  c.drawImage(cut, x, y, w, h);
}

/** Bakes canvas-drawn pieces (numbers, labels) into the shared atlas, like bakeParts. `draw` paints in CSS px at (0,0)..(w,h). */
export function bakeDrawn<K extends string>(list: Record<K, { w: number; h: number; draw: (c: CanvasRenderingContext2D) => void }>): Record<K, Part> {
  const out = {} as Record<K, Part>;
  for (const k of Object.keys(list) as K[]) {
    const it = list[k];
    const piece = atlasPiece(it.w + M * 2, it.h + M * 2, (c) => {
      c.translate(M, M);
      it.draw(c);
    });
    out[k] = { tex: piece, w: it.w, h: it.h, ax: 0, ay: 0, k: 1 };
  }
  return out;
}
