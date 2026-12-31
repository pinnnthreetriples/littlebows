// One runtime atlas for everything the game draws by code once: prize parts with their shadows, hub and pointer parts,
// sector numbers, glows and ray fans, static sticker labels. Few big canvas pages instead of dozens of small textures, so the renderer
// keeps them in one batch (a batch holds at most 16 texture sources). A picture as large as its place in the window is not here: it would
// stay for every size the window has had (ui/pixi/sizedPic.ts).
// Pages are uploaded once per frame at most, only when something new was drawn into them.
import { CanvasSource, Rectangle, Texture } from "pixi.js";
import { beforeDraw } from "../../core/loop";
import { app } from "../../core/app";
import { canvasSource } from "./canvasSource";

const SIZE = 1024;
// a piece larger than a page (a row as wide as the tablet's column on a 2× screen) goes to pages of this size; one
// larger still gets a texture of its own, drawn coarser when it has to be (place, solo)
const BIG = SIZE * 2;
// between two pieces: the page has smaller copies of itself (mip levels) for pieces drawn small, and in the third one
// 8 px are one — with less, a piece drawn small took a line of its neighbour's colour along its edge
const GAP = 8;
/** device pixels per CSS px inside the atlas: 2 on Ultra/High, 1 on Low/Lite (a quarter of the memory). Set once at
 * boot, before the first piece is drawn (setAtlasRes); a live binding for the painters. */
export let ATLAS_RES = 2;
export function setAtlasRes(r: number): void {
  if (pages.length) return; // pieces already drawn keep their pages
  ATLAS_RES = r;
}

interface Seg { x: number; y: number; w: number }
interface Page { res: number; size: number; cv: HTMLCanvasElement; c: CanvasRenderingContext2D; source: CanvasSource; sky: Seg[]; dirty: boolean; rects: { x: number; y: number; w: number; h: number }[] }
const pages: Page[] = [];
let hooked = false;
let used = 0;
const sizes: string[] = [];

function newPage(res: number, size: number): Page {
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const c = cv.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  const p: Page = { res, size, cv, c, source: new CanvasSource({ resource: cv, resolution: res, autoGenerateMipmaps: true }), sky: [{ x: 0, y: 0, w: size }], dirty: false, rects: [] };
  pages.push(p);
  if (!hooked) {
    hooked = true;
    beforeDraw(() => {
      for (const pg of pages)
        if (pg.dirty) {
          pg.dirty = false;
          flush(pg);
        }
    });
  }
  return p;
}

// skyline packing (bottom-left): a piece goes where its top edge ends lowest; the skyline is the page's filled outline
function fit(p: Page, W: number, H: number): { i: number; x: number; y: number } | null {
  let best: { i: number; x: number; y: number } | null = null;
  for (let i = 0; i < p.sky.length; i++) {
    const x = p.sky[i].x;
    if (x + W > p.size) break;
    let y = 0, left = W, j = i;
    while (left > 0) {
      y = Math.max(y, p.sky[j].y);
      left -= p.sky[j].w;
      j++;
    }
    if (y + H <= p.size && (!best || y < best.y)) best = { i, x, y };
  }
  return best;
}
function put(p: Page, at: { i: number; x: number; y: number }, W: number, H: number): void {
  const seg = { x: at.x, y: at.y + H, w: W };
  const sky = p.sky;
  sky.splice(at.i, 0, seg);
  // trim the segments now under the new one
  const end = seg.x + seg.w;
  for (let j = at.i + 1; j < sky.length; ) {
    const s = sky[j];
    if (s.x >= end) break;
    const cut = end - s.x;
    if (cut >= s.w) sky.splice(j, 1);
    else {
      s.x += cut;
      s.w -= cut;
      break;
    }
  }
  // merge neighbours of equal height
  for (let j = 0; j < sky.length - 1; )
    if (sky[j].y === sky[j + 1].y) {
      sky[j].w += sky[j + 1].w;
      sky.splice(j + 1, 1);
    } else j++;
}
// A new piece goes to the GPU alone (texSubImage2D of its rectangle) instead of the whole page: re-sending a
// 1024² page with its mip levels for one new label took 10–30 ms on a phone. A page not on the GPU yet is skipped:
// its first use uploads the whole canvas anyway.
function onGpu(pg: Page): boolean {
  const r = app?.renderer as unknown as { uid: number } | undefined;
  const src = pg.source as unknown as { _gpuData?: Record<number, unknown> };
  return !!(r && src._gpuData?.[r.uid]);
}
const scratch = document.createElement("canvas");
function flush(pg: Page): void {
  const rects = pg.rects;
  pg.rects = [];
  type TexSys = { _activateLocation(l: number): void; _setBoundTexture(l: number, s: unknown): void; _premultiplyAlpha?: boolean };
  const r = app?.renderer as unknown as { uid: number; gl?: WebGL2RenderingContext; texture: TexSys } | undefined;
  const src = pg.source as unknown as { _gpuData: Record<number, { texture: WebGLTexture } | undefined> };
  const glTex = r ? src._gpuData[r.uid] : undefined;
  if (!r || !glTex || !rects.length) return;
  const gl = r.gl;
  if (!gl) {
    pg.source.update();
    return;
  }
  // bind it ourselves on unit 0 (Pixi's bindSource skips the unit switch when its cache says the page is already
  // there, and the upload would then land in whatever texture the active unit holds); keep Pixi's cache in step
  r.texture._activateLocation(0);
  gl.bindTexture(gl.TEXTURE_2D, glTex.texture);
  r.texture._setBoundTexture(0, pg.source);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  r.texture._premultiplyAlpha = true;
  // (a browser without WebGL2 has no such name at all: asking for it threw here, and the piece never reached the card)
  if (typeof WebGL2RenderingContext !== "undefined" && (gl as unknown) instanceof WebGL2RenderingContext) {
    // Coalesce many dirty rects into one bounding sub-upload when compact, avoiding dozens of driver calls per frame.
    let batch = rects;
    if (rects.length > 4) {
      let x0 = pg.size, y0 = pg.size, x1 = 0, y1 = 0, area = 0;
      for (const q of rects) {
        if (q.x < x0) x0 = q.x;
        if (q.y < y0) y0 = q.y;
        if (q.x + q.w > x1) x1 = q.x + q.w;
        if (q.y + q.h > y1) y1 = q.y + q.h;
        area += q.w * q.h;
      }
      if ((x1 - x0) * (y1 - y0) <= area * 2) batch = [{ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }];
    }
    // WebGL2 copies the rectangle straight out of the page canvas: reading it back first (getImageData) stalled the
    // frame for 200 ms when the secret room drew its pieces at the door's tap
    for (const q of batch) {
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, q.x);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, q.y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, q.x, q.y, q.w, q.h, gl.RGBA, gl.UNSIGNED_BYTE, pg.cv);
    }
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.generateMipmap(gl.TEXTURE_2D);
    return;
  }
  const sc = scratch.getContext("2d")!;
  for (const q of rects) {
    // the scratch canvas is made exactly the piece's size and uploaded as a canvas: reading its pixels back
    // (getImageData) stalled a whole frame by 100–200 ms when the chest's cards were baked
    if (scratch.width !== q.w || scratch.height !== q.h) {
      scratch.width = q.w;
      scratch.height = q.h;
    } else sc.clearRect(0, 0, q.w, q.h);
    sc.drawImage(pg.cv, q.x, q.y, q.w, q.h, 0, 0, q.w, q.h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, q.x, q.y, gl.RGBA, gl.UNSIGNED_BYTE, scratch);
  }
  gl.generateMipmap(gl.TEXTURE_2D);
}

/** A place for a piece of W0×H0 device px; null when it is larger than the largest page. */
function place(W0: number, H0: number, res: number, recentFirst: boolean): { p: Page; x: number; y: number } | null {
  if (W0 > BIG || H0 > BIG) return null;
  const size = W0 > SIZE || H0 > SIZE ? BIG : SIZE;
  const W = Math.min(size, W0 + GAP), H = Math.min(size, H0 + GAP);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[recentFirst ? pages.length - 1 - i : i];
    if (p.res !== res || p.size !== size) continue;
    const at = fit(p, W, H);
    if (at) {
      put(p, at, W, H);
      return { p, x: at.x, y: at.y };
    }
  }
  const p = newPage(res, size);
  const at = fit(p, W, H)!;
  put(p, at, W, H);
  return { p, x: at.x, y: at.y };
}

/** Whether a piece w×h (CSS px) fits on an atlas page of `res` device px per CSS px. */
export const atlasFits = (w: number, h: number, res = ATLAS_RES): boolean => w * res <= SIZE && h * res <= SIZE;

// A piece no page can hold: a canvas and a texture of its own, at most BIG device px on its longer side (drawn
// coarser than `res` for that), so a screen never fails on the size of what it draws.
function solo(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void, res: number): Texture {
  const r = Math.min(res, BIG / Math.max(w, h));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.ceil(w * r));
  cv.height = Math.max(1, Math.ceil(h * r));
  const c = cv.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.scale(r, r);
  paint(c);
  return new Texture({ source: canvasSource(cv, r, { autoGenerateMipmaps: true }), frame: new Rectangle(0, 0, w, h) });
}

/** Draws a piece w×h (CSS px) into the atlas; `paint` gets a context in CSS px with (0,0) at the piece's corner.
 *  `res`: device px per CSS px (text asks for the screen's own, which on Low is finer than the art's); pieces of one
 *  `res` share pages. With `recentFirst` a scene fills its newest pages before using holes in the previous scene's. */
export function atlasPiece(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void, res = ATLAS_RES, recentFirst = false): Texture {
  const W = Math.max(1, Math.ceil(w * res)), H = Math.max(1, Math.ceil(h * res));
  const at = place(W, H, res, recentFirst);
  if (!at) return solo(w, h, paint, res);
  const { p, x, y } = at;
  used += W * H;
  if (import.meta.env.DEV) sizes.push(`${W}x${H}@${pages.indexOf(p)}`);
  const c = p.c;
  c.save();
  c.beginPath();
  c.rect(x, y, W, H);
  c.clip();
  c.translate(x, y);
  c.scale(res, res);
  paint(c);
  c.restore();
  // Only queue dirty rects when the page is already resident on the GPU; off-GPU pages upload whole on first bind.
  if (onGpu(p)) {
    p.dirty = true;
    p.rects.push({ x, y, w: W, h: H });
  }
  return new Texture({ source: p.source, frame: new Rectangle(x / res, y / res, W / res, H / res) });
}

/** The page new pieces go to now: a screen about to draw more keeps it on the GPU. `n`: so many of the newest (letters and art have pages of their own). */
export const openPages = (n = 1): CanvasSource[] => pages.slice(-n).map((p) => p.source);

/** How many pages (texture sources) the atlas uses, and their GPU size. */
export function atlasStats(): { pages: number; mib: number; fill: number; sizes: string[] } {
  const px = pages.reduce((s, p) => s + p.size * p.size, 0);
  return { pages: pages.length, mib: (px * 4 * 1.33) / 1048576, fill: used / Math.max(1, px), sizes };
};
