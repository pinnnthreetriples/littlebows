// Layered prize parts. Every part of every prize (clapper body, stick, ticket, arrow, coin…) is baked ONCE with its own
// soft shadow into one shared runtime atlas, so all prizes on screen draw in one batch. A Painter is an immediate-mode
// "put this part here" API over pooled sprites: the old rig code ports line by line, each part moves on its own.
// Normal parts and glowing (additive) twins go to two containers, so a wheel of prizes is two batches, not twenty.
import { CanvasSource, Container, Matrix, Rectangle, Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { rgba } from "../../design/tokens";
import { tex } from "../../core/assets";

export interface Part { tex: Texture; w: number; h: number; ax: number; ay: number }
const M = 9;
const DPR = 2;

/** Bakes parts (art name, drawn width in CSS px) into one canvas texture. */
export function bakeParts<K extends string>(list: Record<K, [ArtName, number]>): Record<K, Part> {
  const items = (Object.entries(list) as [K, [ArtName, number]][]).map(([k, [name, w]]) => {
    const t = tex(name);
    const h = (w * t.frame.height) / t.frame.width;
    return { k, t, w, h, W: Math.ceil((w + M * 2) * DPR), H: Math.ceil((h + M * 2) * DPR) };
  });
  // shelf packing, width 2048
  const MAX = 2048;
  let x = 0, y = 0, row = 0;
  const pos: { x: number; y: number }[] = [];
  for (const it of items) {
    if (x + it.W > MAX) {
      x = 0;
      y += row + 2;
      row = 0;
    }
    pos.push({ x, y });
    x += it.W + 2;
    row = Math.max(row, it.H);
  }
  const cv = document.createElement("canvas");
  cv.width = MAX;
  cv.height = y + row;
  const c = cv.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  items.forEach((it, i) => {
    const src = it.t.source;
    const r = src.resolution;
    const f = it.t.frame;
    c.save();
    c.shadowColor = rgba("ink5", 0.5);
    c.shadowBlur = 5 * DPR;
    c.shadowOffsetY = 3.5 * DPR;
    c.drawImage(src.resource as CanvasImageSource, f.x * r, f.y * r, f.width * r, f.height * r, pos[i].x + M * DPR, pos[i].y + M * DPR, it.w * DPR, it.h * DPR);
    c.restore();
  });
  const source = new CanvasSource({ resource: cv, resolution: DPR, autoGenerateMipmaps: true });
  const out = {} as Record<K, Part>;
  items.forEach((it, i) => {
    const frame = new Rectangle(pos[i].x / DPR, pos[i].y / DPR, it.W / DPR, it.H / DPR);
    out[it.k] = { tex: new Texture({ source, frame }), w: it.w, h: it.h, ax: 0, ay: 0 };
  });
  return out;
}

/** Immediate-mode drawing of parts with a canvas-like matrix stack. */
export class Painter {
  private n = 0;
  private g = 0;
  private stack: number[][] = [];
  private m = [1, 0, 0, 1, 0, 0];
  private glowAlpha = 0;
  alpha = 1;
  constructor(public normal: Container, public glow: Container) {}

  begin(): void {
    this.n = 0;
    this.g = 0;
    this.m = [1, 0, 0, 1, 0, 0];
    this.stack.length = 0;
    this.glowAlpha = 0;
  }
  end(): void {
    const a = this.normal.children, b = this.glow.children;
    for (let i = this.n; i < a.length; i++) a[i].visible = false;
    for (let i = this.g; i < b.length; i++) b[i].visible = false;
  }
  save(): void {
    this.stack.push(this.m.slice());
  }
  restore(): void {
    this.m = this.stack.pop() ?? [1, 0, 0, 1, 0, 0];
  }
  translate(x: number, y: number): void {
    const m = this.m;
    m[4] += m[0] * x + m[2] * y;
    m[5] += m[1] * x + m[3] * y;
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
    if (a <= 0.004 || sx === 0 || sy === 0) return;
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
    const tx = m[4] + m[0] * x + m[2] * y, ty = m[5] + m[1] * x + m[3] * y;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const A = (m[0] * cs + m[2] * sn) * sx, B = (m[1] * cs + m[3] * sn) * sx;
    const C = (-m[0] * sn + m[2] * cs) * sy, D = (-m[1] * sn + m[3] * cs) * sy;
    s.setFromMatrix(MAT.set(A, B, C, D, tx, ty));
  }
}
const MAT = new Matrix();

/** Draws a picture from a loaded atlas onto a 2D canvas (for one-time bakes). */
export function blit(c: CanvasRenderingContext2D, name: ArtName, x: number, y: number, w: number, h: number): void {
  const t = tex(name);
  const r = t.source.resolution;
  const f = t.frame;
  c.drawImage(t.source.resource as CanvasImageSource, f.x * r, f.y * r, f.width * r, f.height * r, x, y, w, h);
}

/** Bakes canvas-drawn pieces (numbers, labels) into one texture, like bakeParts. `draw` paints in CSS px at (0,0)..(w,h). */
export function bakeDrawn<K extends string>(list: Record<K, { w: number; h: number; draw: (c: CanvasRenderingContext2D) => void }>): Record<K, Part> {
  const keys = Object.keys(list) as K[];
  const MAX = 2048;
  let x = 0, y = 0, row = 0;
  const pos: { x: number; y: number; W: number; H: number }[] = [];
  for (const k of keys) {
    const W = Math.ceil((list[k].w + M * 2) * DPR), H = Math.ceil((list[k].h + M * 2) * DPR);
    if (x + W > MAX) {
      x = 0;
      y += row + 2;
      row = 0;
    }
    pos.push({ x, y, W, H });
    x += W + 2;
    row = Math.max(row, H);
  }
  const cv = document.createElement("canvas");
  cv.width = MAX;
  cv.height = Math.max(1, y + row);
  const c = cv.getContext("2d")!;
  keys.forEach((k, i) => {
    c.save();
    c.translate(pos[i].x, pos[i].y);
    c.scale(DPR, DPR);
    c.translate(M, M);
    list[k].draw(c);
    c.restore();
  });
  const source = new CanvasSource({ resource: cv, resolution: DPR, autoGenerateMipmaps: true });
  const out = {} as Record<K, Part>;
  keys.forEach((k, i) => {
    const p = pos[i];
    out[k] = { tex: new Texture({ source, frame: new Rectangle(p.x / DPR, p.y / DPR, p.W / DPR, p.H / DPR) }), w: list[k].w, h: list[k].h, ax: 0, ay: 0 };
  });
  return out;
}
