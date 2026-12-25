// How many pixels the GPU fills for one frame of the stage as it stands (tests/perf/gpu.spec.ts, `__probe.fill()`). A
// phone's GPU pays per pixel it blends, so the number that matters for heat is the sum of what every drawn quad,
// shape and mesh covers on the screen, in screens: 1.0 is one full screen, 4.0 is the screen filled four times over.
// Counted on the CPU from the scene, the way Pixi 8 draws it:
//   - a sprite draws its texture at its own size, however small it lies in its sheet (a trimmed one only the trimmed
//     part), a shape its triangles (the ones Pixi built for the GPU), a mesh its own triangles, a text or a sliced
//     sprite its box;
//   - Pixi skips only what is invisible, not renderable or culled: a leaf at alpha 0 is still drawn (it is counted, and
//     reported apart as `hidden`: pixels the GPU fills for nothing);
//   - what lies off the screen is clipped by its bounds (the GPU fills nothing there).
// Probe only: nothing here runs in a frame of the game.
import { Matrix, type Container, type Geometry, type Graphics, type Mesh, type Sprite } from "pixi.js";
import { app } from "./app";

export interface FillItem {
  /** the leaf's place in the scene: the labels of its parents, then its own label or class */
  path: string;
  kind: string;
  /** screens this leaf fills */
  screens: number;
  alpha: number;
  blend: string;
  /** the texture it draws (atlas or picture), with the frame's size in its own pixels */
  tex?: string;
  frame?: { x: number; y: number; w: number; h: number };
}
export interface FillReport {
  /** screens filled by all drawn leaves (the clear of the screen not counted) */
  screens: number;
  /** of which at alpha 0 (or nearly): drawn for nothing */
  hidden: number;
  /** of which with an additive blend */
  add: number;
  leaves: number;
  /** leaves drawn though wholly off the screen (vertex work and a share of a batch, no pixels) */
  offscreen: number;
  items: FillItem[];
}

const m = new Matrix();
const tri = (v: ArrayLike<number>, i: ArrayLike<number> | null, n: number): number => {
  let a = 0;
  const at = (k: number) => (i ? i[k] : k) * 2;
  for (let k = 0; k + 2 < n; k += 3) {
    const p = at(k), q = at(k + 1), r = at(k + 2);
    a += Math.abs((v[q] - v[p]) * (v[r + 1] - v[p + 1]) - (v[r] - v[p]) * (v[q + 1] - v[p + 1])) / 2;
  }
  return a;
};

/** The leaf's own area in its local space (before its world transform), or null if it draws nothing. */
function localArea(c: Container): number | null {
  const id = (c as { renderPipeId?: string }).renderPipeId;
  switch (id) {
    case "sprite": {
      const { trim, orig } = (c as Sprite).texture, d = trim ?? orig;
      return d.width * d.height;
    }
    case "graphics": {
      const g = c as Graphics;
      const gpu = (app.renderer as unknown as { graphicsContext?: { getGpuContext(ctx: unknown): { geometryData?: { vertices: number[]; indices: number[] } } } }).graphicsContext?.getGpuContext(g.context);
      const d = gpu?.geometryData;
      if (d && d.indices.length) return tri(d.vertices, d.indices, d.indices.length);
      const b = g.getLocalBounds();
      return b.width * b.height;
    }
    case "mesh": {
      // a plain geometry (the reels' glint) has no `positions` of its own
      const geo = (c as Mesh<Geometry>).geometry;
      const pos = geo.attributes.aPosition.buffer.data as Float32Array, idx = geo.indexBuffer?.data;
      if (geo.topology === "triangle-strip") {
        let a = 0;
        const n = idx?.length ?? pos.length / 2;
        for (let k = 0; k + 2 < n; k++) a += tri(pos, idx ? [idx[k], idx[k + 1], idx[k + 2]] : [k, k + 1, k + 2], 3); // not-look: one triangle of a strip
        return a;
      }
      return tri(pos, idx ?? null, idx?.length ?? pos.length / 2);
    }
    case "text": case "htmlText": case "bitmapText": case "tilingSprite": case "nineSliceSprite": case "smoothGraphics": case "particle": {
      const b = c.getLocalBounds();
      return b.width * b.height;
    }
    default:
      return null;
  }
}

const name = (c: Container) => c.label || c.constructor.name;

export function fill(): FillReport {
  const sw = app.screen.width, sh = app.screen.height, screen = sw * sh;
  const items: FillItem[] = [];
  let leaves = 0, offscreen = 0;
  const walk = (c: Container, path: string) => {
    if (!c.visible || !c.renderable) return;
    const here = path ? `${path}/${name(c)}` : name(c);
    if (c.children.length) {
      for (const k of c.children) walk(k as Container, here);
      return;
    }
    const local = localArea(c);
    if (local === null || local <= 0) return;
    leaves++;
    const b = c.getBounds();
    const bw = b.maxX - b.minX, bh = b.maxY - b.minY;
    const cw = Math.min(b.maxX, sw) - Math.max(b.minX, 0), ch = Math.min(b.maxY, sh) - Math.max(b.minY, 0);
    if (cw <= 0 || ch <= 0) {
      offscreen++;
      return;
    }
    // the share of its box on the screen (a box, not its exact outline: close enough for a part that is half out)
    const on = bw > 0 && bh > 0 ? (cw * ch) / (bw * bh) : 1;
    c.getGlobalTransform(m, false);
    const area = local * Math.abs(m.a * m.d - m.b * m.c) * on;
    const s = c as Sprite;
    const tex = s.texture?.source;
    const f = (c as { renderPipeId?: string }).renderPipeId === "sprite" ? s.texture.frame : null;
    items.push({
      path: here,
      kind: (c as { renderPipeId?: string }).renderPipeId ?? c.constructor.name,
      screens: area / screen,
      alpha: c.getGlobalAlpha(false),
      blend: String(c.groupBlendMode ?? c.blendMode ?? "normal"),
      tex: f && tex ? `${tex.label || (tex as { resource?: { src?: string } }).resource?.src || "canvas"}#${tex.uid}` : undefined,
      frame: f && tex ? { x: Math.round(f.x * tex.resolution), y: Math.round(f.y * tex.resolution), w: Math.round(f.width * tex.resolution), h: Math.round(f.height * tex.resolution) } : undefined,
    });
  };
  walk(app.stage, "");
  let screens = 0, hidden = 0, add = 0;
  for (const it of items) {
    screens += it.screens;
    if (it.alpha < 0.004) hidden += it.screens; // not-look: under one level of 255, the pixel shows nothing
    if (it.blend === "add") add += it.screens;
  }
  items.sort((a, b) => b.screens - a.screens);
  const r = (x: number) => Math.round(x * 1000) / 1000;
  for (const it of items) it.screens = r(it.screens);
  return { screens: r(screens), hidden: r(hidden), add: r(add), leaves, offscreen, items };
}

/** The share of fully transparent pixels in a part of a texture (a sprite's frame): pixels the GPU fills and blends,
 *  though they show nothing. Reads the picture back through a 2D canvas: probe only, slow. null when the picture cannot
 *  be read (a canvas of letters is read the same way; a compressed texture not at all). */
export function emptyShare(src: { resource?: unknown }, frame: { x: number; y: number; w: number; h: number }): { empty: number; box: number } | null {
  const img = src.resource as CanvasImageSource | undefined;
  if (!img || frame.w <= 0 || frame.h <= 0) return null;
  const cv = document.createElement("canvas");
  cv.width = frame.w;
  cv.height = frame.h;
  const g = cv.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  try {
    g.drawImage(img, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
    const px = g.getImageData(0, 0, frame.w, frame.h).data;
    let empty = 0, x0 = frame.w, y0 = frame.h, x1 = -1, y1 = -1;
    for (let y = 0; y < frame.h; y++)
      for (let x = 0; x < frame.w; x++) {
        const al = px[(y * frame.w + x) * 4 + 3];
        if (al < 2) empty++;
        if (al === 0) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    // `box`: the share of the frame inside the box round its pixels that show (a texture trimmed to it fills only that)
    return { empty: empty / (frame.w * frame.h), box: x1 < 0 ? 0 : ((x1 - x0 + 1) * (y1 - y0 + 1)) / (frame.w * frame.h) };
  } catch {
    return null;
  }
}

const TOP = 30; // not-look: how many leaves get their empty share read
export function fillDetailed(top = TOP): FillReport & { items: (FillItem & { empty?: number | null; box?: number | null })[] } {
  const rep = fill();
  const srcs = new Map<string, { resource?: unknown }>();
  const find = (c: Container) => {
    const s = c as Sprite;
    if ((c as { renderPipeId?: string }).renderPipeId === "sprite" && s.texture?.source) {
      const t = s.texture.source;
      srcs.set(`${t.label || (t as { resource?: { src?: string } }).resource?.src || "canvas"}#${t.uid}`, t as { resource?: unknown });
    }
    for (const k of c.children) find(k as Container);
  };
  find(app.stage);
  const items = rep.items as (FillItem & { empty?: number | null; box?: number | null })[];
  const r = (x: number) => Math.round(x * 1000) / 1000;
  for (const it of items.slice(0, top)) {
    if (!it.tex || !it.frame) continue;
    const src = srcs.get(it.tex);
    const e = src ? emptyShare(src, it.frame) : null;
    it.empty = e ? r(e.empty) : null;
    it.box = e ? r(e.box) : null;
  }
  return rep;
}
