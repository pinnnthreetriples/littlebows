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
import { sharpenPixels } from "./sharpen";

export interface SmoothShadow { color: ColorName; alpha: number; blur: number; dy: number; pad: number }
export interface SmoothOpts {
  /** an end as a share of the picture's width (default: the art's own slice; 0: the picture is scaled as a whole) */
  end?: number;
  /** a soft shadow under it; the texture is then `pad` wider on every side */
  shadow?: SmoothShadow;
}
const made = new Map<string, Texture>();
/** The canvases here are only steps on the way to a piece of the atlas, and the last one is read back (sharpen): in the main
 *  memory, not on the graphics card, where a read waits for the card and took 10–35 ms a picture. */
const READ: CanvasRenderingContext2DSettings = { willReadFrequently: true };

/** The way down of the frames' pictures (the gold capsule, the panel, the glass): each whole, its half, its quarter… One screen asks
 *  for the same frame at many sizes (the capsule: eight on the home), and each began again from the whole picture. The last few only. */
const ways = new Map<number, HTMLCanvasElement[]>();
const WAYS = 4;
/** the home is made and rests: the few megabytes of them go (screens/atRest.ts) */
export const forgetWays = (): void => ways.clear();
/** The picture halved `n` times (0: whole), smoothly. */
function halved(t: Texture, n: number, kept: boolean): HTMLCanvasElement {
  const r = t.source.resolution, f = t.frame, sw = Math.round(f.width * r), sh = Math.round(f.height * r);
  const way = (kept && ways.get(t.uid)) || [];
  if (kept) {
    // the one asked for now is the last to go
    ways.delete(t.uid);
    ways.set(t.uid, way);
    if (ways.size > WAYS) ways.delete(ways.keys().next().value!);
  }
  for (let i = way.length; i <= n; i++) {
    const cv = document.createElement("canvas"), k = 0.5 ** i;
    cv.width = Math.max(1, Math.round(sw * k));
    cv.height = Math.max(1, Math.round(sh * k));
    const c = cv.getContext("2d", READ)!;
    if (i === 0) c.drawImage(t.source.resource as CanvasImageSource, Math.round(f.x * r), Math.round(f.y * r), sw, sh, 0, 0, sw, sh);
    else {
      c.imageSmoothingQuality = "high";
      c.drawImage(way[i - 1], 0, 0, cv.width, cv.height);
    }
    way[i] = cv;
  }
  return way[n];
}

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
  // halve while it is still at least twice too tall (and, scaled whole, too wide)
  let k = 1, times = 0;
  while (sh * k * 0.5 >= H && (end > 0 || sw * k * 0.5 >= W)) {
    k *= 0.5;
    times++;
  }
  const cv = halved(t, times, typeof src !== "string");
  const one = document.createElement("canvas");
  one.width = W;
  one.height = H;
  const oc = one.getContext("2d", READ)!;
  oc.imageSmoothingQuality = "high";
  // an end keeps the picture's proportions at this height
  const c0 = Math.round(cv.width * end), capD = Math.min(Math.floor(W / 2), Math.round((c0 * H) / cv.height));
  // a piece shorter than the picture at this height: its left and right parts at their own scale, the rest of the middle
  // cut out; squeezed, the middle's highlights blurred into a vertical band on a short button (owner 2026-12-17). The
  // parts pass into each other over a band round the middle: the green glass is darker at its left end than at its
  // right, and met edge to edge the two halves of the round «+» showed a line down the button (owner 2026-12-19)
  const half = Math.round((W / 2) * (cv.height / H));
  if (c0 > 0 && half * 2 < cv.width) {
    const band = Math.min(Math.floor(W / 2), Math.round(H * uiLook.smooth.meet)), n = Math.ceil(W / 2) + band, sn = Math.round(n * (cv.height / H));
    const part = (right: boolean): HTMLCanvasElement => {
      const p = document.createElement("canvas");
      p.width = W;
      p.height = H;
      const pc = p.getContext("2d", READ)!;
      pc.imageSmoothingQuality = "high";
      pc.drawImage(cv, right ? cv.width - sn : 0, 0, sn, cv.height, right ? W - n : 0, 0, n, H);
      // the part fades out over the band (the other fades in: together they are whole everywhere)
      const g = pc.createLinearGradient(W / 2 - band, 0, W / 2 + band, 0);
      g.addColorStop(0, rgba("black", right ? 0 : 1));
      g.addColorStop(1, rgba("black", right ? 1 : 0));
      pc.globalCompositeOperation = "destination-in";
      pc.fillStyle = g;
      pc.fillRect(0, 0, W, H);
      return p;
    };
    oc.globalCompositeOperation = "lighter";
    oc.drawImage(part(false), 0, 0);
    oc.drawImage(part(true), 0, 0);
    oc.globalCompositeOperation = "source-over";
  } else if (c0 > 0 && W > capD * 2) {
    // the middle first, a pixel under each end, then the ends on whole pixels: no seam where they meet
    oc.drawImage(cv, c0, 0, cv.width - 2 * c0, cv.height, capD - 1, 0, W - 2 * capD + 2, H);
    oc.drawImage(cv, 0, 0, c0, cv.height, 0, 0, capD, H);
    oc.drawImage(cv, cv.width - c0, 0, c0, cv.height, W - capD, 0, capD, H);
  } else oc.drawImage(cv, 0, 0, cv.width, cv.height, 0, 0, W, H);
  const back = uiLook.smooth.sharpen;
  if (sh > H && back > 0 && W > 2 && H > 2) {
    const img = oc.getImageData(0, 0, W, H);
    sharpenPixels(img.data, W, H, back);
    oc.putImageData(img, 0, 0);
  }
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
