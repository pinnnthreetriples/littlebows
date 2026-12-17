// A picture of the art drawn once at the size it has on screen, smoothly, into the shared atlas (which keeps mips).
// The art pages have no mips: a big picture shrunk several times by the GPU in one step drops pixels, which showed as
// steps along a button's gold edge and a ragged gloss (owner 2026-12-16: «какие-то неровности, какие-то ступеньки на
// кнопке… максимально некачественно»). Here the browser halves it step by step, then the piece is laid out: its two
// ends keep their shape (never stretched), the middle takes the rest of the width. Every button part goes through this.
import { Texture } from "pixi.js";
import { tex } from "../../core/assets";
import { art, type ArtName } from "../../design/art";
import { rgba, type ColorName } from "../../design/tokens";
import { uiLook } from "../../design/parts/ui";
import { ATLAS_RES, atlasPiece } from "./atlas";

export interface SmoothShadow { color: ColorName; alpha: number; blur: number; dy: number; pad: number }
export interface SmoothOpts {
  /** an end as a share of the picture's width (default: the art's own slice; 0: the picture is scaled as a whole) */
  end?: number;
  /** a soft shadow under it; the texture is then `pad` wider on every side */
  shadow?: SmoothShadow;
}
const made = new Map<string, Texture>();

/** `src` at w × h CSS px (plus the shadow's pad on every side). */
export function smooth(src: ArtName | Texture, w0: number, h0: number, o: SmoothOpts = {}): Texture {
  // whole device pixels: a piece a fraction of a pixel wide is resampled again on screen
  const res = ATLAS_RES, W = Math.max(1, Math.round(w0 * res)), H = Math.max(1, Math.round(h0 * res)), w = W / res, h = H / res;
  const t = typeof src === "string" ? tex(src) : src;
  const def = typeof src === "string" ? (art[src] as { slice?: number[]; srcW?: number }) : null;
  const end = o.end ?? (def?.slice?.[0] ? def.slice[0] / (def.srcW ?? 1) : 0);
  const SH = o.shadow, pad = SH?.pad ?? 0;
  const key = `${typeof src === "string" ? src : `t${t.uid}`}|${w.toFixed(1)}|${h.toFixed(1)}|${end.toFixed(4)}|${SH ? `${SH.color}${SH.alpha}${SH.blur}${SH.dy}${pad}` : ""}`;
  const had = made.get(key);
  if (had) return had;
  const r = t.source.resolution, f = t.frame;
  const sw = Math.round(f.width * r), sh = Math.round(f.height * r);
  let cv = document.createElement("canvas");
  cv.width = sw;
  cv.height = sh;
  cv.getContext("2d")!.drawImage(t.source.resource as CanvasImageSource, Math.round(f.x * r), Math.round(f.y * r), sw, sh, 0, 0, sw, sh);
  // halve while it is still at least twice too tall (and, scaled whole, too wide)
  let k = 1;
  while (sh * k * 0.5 >= H && (end > 0 || sw * k * 0.5 >= W)) {
    k *= 0.5;
    const half = document.createElement("canvas");
    half.width = Math.max(1, Math.round(sw * k));
    half.height = Math.max(1, Math.round(sh * k));
    const hc = half.getContext("2d")!;
    hc.imageSmoothingQuality = "high";
    hc.drawImage(cv, 0, 0, half.width, half.height);
    cv = half;
  }
  const one = document.createElement("canvas");
  one.width = W;
  one.height = H;
  const oc = one.getContext("2d")!;
  oc.imageSmoothingQuality = "high";
  // an end keeps the picture's proportions at this height
  const c0 = Math.round(cv.width * end), capD = Math.min(Math.floor(W / 2), Math.round((c0 * H) / cv.height));
  // a piece shorter than the picture at this height: its left and right parts at their own scale, met in the middle,
  // the rest of the middle cut out (the pictures are mirror-like, so the halves meet without a seam); squeezed, the
  // middle's highlights blurred into a vertical band on a short button (owner 2026-12-17)
  const half = Math.round((W / 2) * (cv.height / H));
  if (c0 > 0 && half * 2 < cv.width) {
    oc.drawImage(cv, 0, 0, half, cv.height, 0, 0, Math.ceil(W / 2), H);
    oc.drawImage(cv, cv.width - half, 0, half, cv.height, Math.floor(W / 2), 0, W - Math.floor(W / 2), H);
  } else if (c0 > 0 && W > capD * 2) {
    // the middle first, a pixel under each end, then the ends on whole pixels: no seam where they meet
    oc.drawImage(cv, c0, 0, cv.width - 2 * c0, cv.height, capD - 1, 0, W - 2 * capD + 2, H);
    oc.drawImage(cv, 0, 0, c0, cv.height, 0, 0, capD, H);
    oc.drawImage(cv, cv.width - c0, 0, c0, cv.height, W - capD, 0, capD, H);
  } else oc.drawImage(cv, 0, 0, cv.width, cv.height, 0, 0, W, H);
  if (sh > H) sharpen(oc, W, H, uiLook.smooth.sharpen);
  const piece = atlasPiece(w + pad * 2, h + pad * 2, (c) => {
    c.imageSmoothingQuality = "high";
    if (SH) {
      c.shadowColor = rgba(SH.color, SH.alpha);
      c.shadowBlur = SH.blur * res;
      c.shadowOffsetY = SH.dy * res;
    }
    c.drawImage(one, pad, pad, w, h);
  });
  made.set(key, piece);
  return piece;
}

/** A shrunk picture is a little soft: this brings its edges back (an unsharp mask, on colour already multiplied by alpha
 *  so a see-through edge gets no dark halo). `k`: how much of the lost contrast is put back. */
function sharpen(c: CanvasRenderingContext2D, W: number, H: number, k: number): void {
  if (k <= 0 || W < 3 || H < 3) return;
  const img = c.getImageData(0, 0, W, H), d = img.data, n = W * H, top = 255; // not-look: a channel's top
  const p = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = d[i * 4 + 3] / top;
    p[i * 4] = d[i * 4] * a;
    p[i * 4 + 1] = d[i * 4 + 1] * a;
    p[i * 4 + 2] = d[i * 4 + 2] * a;
    p[i * 4 + 3] = d[i * 4 + 3];
  }
  const at = (x: number, y: number, ch: number): number => p[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4 + ch];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const out = [0, 0, 0, 0];
      for (let ch = 0; ch < 4; ch++) {
        // the soft copy: the pixel and its eight neighbours, the near ones heavier (1 2 1 / 2 4 2 / 1 2 1)
        const soft = (at(x - 1, y - 1, ch) + at(x + 1, y - 1, ch) + at(x - 1, y + 1, ch) + at(x + 1, y + 1, ch) + 2 * (at(x - 1, y, ch) + at(x + 1, y, ch) + at(x, y - 1, ch) + at(x, y + 1, ch)) + 4 * p[i + ch]) / 16;
        out[ch] = p[i + ch] + k * (p[i + ch] - soft);
      }
      const a = Math.min(top, Math.max(0, out[3])), ak = a / top;
      d[i + 3] = a;
      for (let ch = 0; ch < 3; ch++) d[i + ch] = ak > 0 ? Math.min(top, Math.max(0, out[ch] / ak)) : 0;
    }
  }
  c.putImageData(img, 0, 0);
}
