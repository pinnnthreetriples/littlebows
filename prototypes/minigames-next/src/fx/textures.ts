// Light pictures drawn once by code (glows, rings, ray fans, light bands). Small and stretched on screen:
// glows are soft, so a low-resolution texture costs little fill and looks the same (SPEC §4).
import { CanvasSource, Rectangle, Texture } from "pixi.js";
import { rgba, type ColorName } from "../design/tokens";
import type { ArtName } from "../design/art";
import { fxLook } from "../design/parts/fx";
import { spotlightLook } from "../design/parts/spotlight";
import { turboLook } from "../design/parts/turbo";
import { tex } from "../core/assets";
import { current } from "../core/quality";

const T = fxLook.tex;
const cache = new Map<string, Texture>();
type Stop = readonly [number, ColorName, number];
type Fade = readonly (readonly [number, number])[];

/** Empty texels kept round a trimmed picture: bilinear sampling at the trim's edge reads only empty texels, as before. */
const TRIM_PAD = 2; // not-look: texels of the sampler's reach (bilinear, no mipmaps), doubled

/** `reach`: the share of the half-size, from the middle, outside which the picture is empty (a round glow that fades out
 *  before its edge). The texture is then trimmed to the box round that circle: a sprite still has the full size (its
 *  `orig`: width, height, anchor and bounds as before) but the GPU fills only the trimmed quad — the same pixels, without
 *  the empty margin it used to blend (a halo whose light ends at 56 % of its radius covered 3× the pixels it shows). */
function make(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, reach = 1): Texture {
  let t = cache.get(key);
  if (t) return t;
  // Low/Lite draw them at fewer pixels with the same size on screen (soft light loses nothing)
  const q = current(), k = q === "lite" ? T.quality.lite : q === "low" ? T.quality.low : 1;
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w * k));
  cv.height = Math.max(1, Math.round(h * k));
  const c = cv.getContext("2d")!;
  c.scale(cv.width / w, cv.height / h);
  draw(c);
  const source = new CanvasSource({ resource: cv, resolution: cv.width / w });
  // the trimmed box in canvas texels (whole texels, the circle rounded outwards, a pad of empty ones round it)
  const bx = Math.max(0, Math.floor((cv.width * (1 - reach)) / 2) - TRIM_PAD), by = Math.max(0, Math.floor((cv.height * (1 - reach)) / 2) - TRIM_PAD);
  if (reach < 1 && bx > 0 && by > 0) {
    const r = source.resolution, box = new Rectangle(bx / r, by / r, (cv.width - 2 * bx) / r, (cv.height - 2 * by) / r);
    t = new Texture({ source, frame: box, orig: new Rectangle(0, 0, w, h), trim: box.clone() });
  } else t = new Texture({ source });
  cache.set(key, t);
  return t;
}
/** Where a radial gradient's light ends: the first stop at alpha 0 after the last lit one (1: it reaches the edge). */
function reachOf(stops: readonly Stop[]): number {
  let last = -1;
  stops.forEach(([, , a], i) => a > 0 && (last = i));
  return stops[last + 1]?.[0] ?? 1;
}
function radial(c: CanvasRenderingContext2D, s: number, stops: readonly Stop[]) {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [o, col, a] of stops) g.addColorStop(o, rgba(col, a));
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
}

/** Soft round glow (hot core of a win, halos). */
export const glow = () => make("glow", T.glow.size, T.glow.size, (c) => radial(c, T.glow.size, T.glow.stops));
/** The pool of light where a spotlight's beam falls (design/parts/spotlight.ts, as on the loading page). */
export const spotPool = () => make("spotPool", spotlightLook.pool.size, spotlightLook.pool.size, (c) => radial(c, spotlightLook.pool.size, spotlightLook.pool.stops));
/** Home halo behind the wheel. */
export const halo = () => make("halo", T.halo.size, T.halo.size, (c) => radial(c, T.halo.size, T.halo.stops), reachOf(T.halo.stops));
/** Night halo. */
export const haloNight = () => make("haloNight", T.haloNight.size, T.haloNight.size, (c) => radial(c, T.haloNight.size, T.haloNight.stops), reachOf(T.haloNight.stops));
/** A star of light with four long arms and four short ones (the win's charge). */
export const flare = () => make("flare", T.flare.size, T.flare.size, (c) => {
  const F = T.flare, s = F.size, h = s / 2;
  c.globalCompositeOperation = "lighter";
  const arm = (turn: number, len: number, thin: number) => {
    c.save();
    c.translate(h, h);
    c.rotate(turn);
    c.scale(len, thin);
    c.translate(-h, -h);
    radial(c, s, F.stops);
    c.restore();
  };
  for (let k = 0; k < 4; k++) arm((k * Math.PI) / 4, k % 2 ? F.short : 1, k % 2 ? F.shortThin : F.thin);
  arm(0, F.heart, F.heart);
});
/** Shock / tap ring. */
export const ring = () => make("ring", T.ring.size, T.ring.size, (c) => radial(c, T.ring.size, T.ring.stops));
/** Soft white spot for sector sheens. */
export const sheen = () => make("sheen", T.sheen.size, T.sheen.size, (c) => radial(c, T.sheen.size, T.sheen.stops));
/** Dark vignette for tension (transparent middle, dark edges). */
export const vignette = () => make("vignette", T.vignette.size, T.vignette.size, (c) => radial(c, T.vignette.size, T.vignette.stops));

/** Fade stops to a gradient of black with the given alpha: used with destination-in. */
function fadeStops(g: CanvasGradient, stops: Fade) {
  for (const [o, a] of stops) g.addColorStop(o, rgba("black", a));
}

/** Ray fan: n rays of `on` degrees every `period` degrees, faded towards the edge (old repeating-conic-gradient). */
export function rays(key: string, color: ColorName, alpha: number, on: number = T.rays.on, period: number = T.rays.period, size: number = T.rays.size): Texture {
  return make("rays:" + key, size, size, (c) => {
    const r = size / 2;
    c.translate(r, r);
    for (let a = 0; a < 360; a += period) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, r * T.rays.reach, ((a + T.rays.start) * Math.PI) / 180, ((a + on + T.rays.start) * Math.PI) / 180);
      c.closePath();
      c.fillStyle = rgba(color, alpha);
      c.fill();
    }
    c.globalCompositeOperation = "destination-in";
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    fadeStops(g, T.rays.fade);
    c.fillStyle = g;
    c.fillRect(-r, -r, size, size);
  });
}

/** A light band to sweep over buttons and capsules (white, soft edges, already slanted). */
export const band = () => make("band", T.band.w, T.band.h, (c) => {
  const { w, h } = T.band;
  const g = c.createLinearGradient(0, 0, w, 0);
  for (const [o, a] of T.band.across) g.addColorStop(o, rgba("white", a));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "destination-in";
  const v = c.createLinearGradient(0, 0, 0, h);
  fadeStops(v, T.band.along);
  c.fillStyle = v;
  c.fillRect(0, 0, w, h);
});

/** A band `w` wide that fades in from both ends (alpha 0 for `inset`, then up to 1 over `len`): the ticker's soft edges,
 *  as a mask read by its alpha. One per width. */
export const edgeFade = (w: number, h: number, inset: number, len: number) => make(`edgeFade:${w}:${h}`, w, h, (c) => {
  const g = c.createLinearGradient(0, 0, w, 0);
  const a = Math.min(0.5, inset / w), b = Math.min(0.5, (inset + len) / w);
  g.addColorStop(0, rgba("white", 0));
  g.addColorStop(a, rgba("white", 0));
  g.addColorStop(b, rgba("white", 1));
  g.addColorStop(1 - b, rgba("white", 1));
  g.addColorStop(1 - a, rgba("white", 0));
  g.addColorStop(1, rgba("white", 0));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
});

/** The rotating light beams of the idle wheel: a thin wedge, bright in the middle, faded at the hub and the rim. */
export const beam = () => make("beam", T.beam.w, T.beam.h, (c) => {
  const { w, h } = T.beam;
  c.beginPath();
  c.moveTo(w / 2, h);
  c.lineTo(0, 0);
  c.lineTo(w, 0);
  c.closePath();
  const g = c.createLinearGradient(0, 0, w, 0);
  for (const [o, col, a] of T.beam.stops) g.addColorStop(o, rgba(col, a));
  c.fillStyle = g;
  c.fill();
  c.globalCompositeOperation = "destination-in";
  const v = c.createLinearGradient(0, h, 0, 0);
  fadeStops(v, T.beam.along);
  c.fillStyle = v;
  c.fillRect(0, 0, w, h);
});

/** A falling star's bar: white head fading to cyan. */
export const streak = () => make("streak", T.streak.w, T.streak.h, (c) => {
  const g = c.createLinearGradient(0, 0, T.streak.w, 0);
  g.addColorStop(0, rgba("white", 1));
  g.addColorStop(T.streak.midAt, rgba("cyan1", T.streak.midAlpha));
  g.addColorStop(1, rgba("cyan1", 0));
  c.fillStyle = g;
  c.fillRect(0, 0, T.streak.w, T.streak.h);
});


/** A mask for a picture whose foot fades away (the stage's curtains). */
export const fadeFoot = () => make("fadeFoot", T.fadeFoot.w, T.fadeFoot.h, (c) => {
  const g = c.createLinearGradient(0, 0, 0, T.fadeFoot.h);
  g.addColorStop(0, rgba("white", 1));
  g.addColorStop(T.fadeFoot.from, rgba("white", 1));
  g.addColorStop(1, rgba("white", 0));
  c.fillStyle = g;
  c.fillRect(0, 0, T.fadeFoot.w, T.fadeFoot.h);
});

/** Tension beam under the pointer. */
export const tensionBeam = () => make("tbeam", T.tensionBeam.w, T.tensionBeam.h, (c) => {
  const { w, h, topL, topR } = T.tensionBeam;
  c.beginPath();
  c.moveTo(topL, 0);
  c.lineTo(topR, 0);
  c.lineTo(w, h);
  c.lineTo(0, h);
  c.closePath();
  const g = c.createLinearGradient(0, 0, 0, h);
  for (const [o, col, a] of T.tensionBeam.stops) g.addColorStop(o, rgba(col, a));
  c.fillStyle = g;
  c.fill();
  // the light has no edge: it fades out to both sides and in from the top
  const { side, top } = T.tensionBeam.soft;
  c.globalCompositeOperation = "destination-in";
  const gx = c.createLinearGradient(0, 0, w, 0);
  for (const [o, a] of [[0, 0], [side, 1], [1 - side, 1], [1, 0]]) gx.addColorStop(o, rgba("white", a));
  c.fillStyle = gx;
  c.fillRect(0, 0, w, h);
  const gy = c.createLinearGradient(0, 0, 0, h);
  for (const [o, a] of [[0, 0], [top, 1], [1, 1]]) gy.addColorStop(o, rgba("white", a));
  c.fillStyle = gy;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "source-over";
});

/** A solid white pixel block (tinted for flashes and dims). */
export const white = () => Texture.WHITE;

/** A picture with its red lacquer repainted in the night's tone (turboLook.night.repaint): red pixels are turned round
 *  the colour wheel, gold and the rest stay. Baked once per picture and recipe. */
const repainted = new Map<string, Texture>();
export function repaint(name: ArtName, R: { from: number; soft: number; turn: number; saturate: number; brightness: number } = turboLook.night.repaint): Texture {
  const key = `${name}:${R.from}:${R.soft}:${R.turn}:${R.saturate}:${R.brightness}`;
  const had = repainted.get(key);
  if (had) return had;
  const g = tex(name), r = g.source.resolution;
  const w = Math.round(g.frame.width * r), h = Math.round(g.frame.height * r);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  c.drawImage(g.source.resource as CanvasImageSource, g.frame.x * r, g.frame.y * r, w, h, 0, 0, w, h);
  const img = c.getImageData(0, 0, w, h), d = img.data;
  const full = 360, sixth = full / 6, top = 255; // not-look: the colour wheel's degrees and sextants, a channel's top
  for (let i = 0; i < d.length; i += 4) {
    const cr = d[i], cg = d[i + 1], cb = d[i + 2];
    const mx = Math.max(cr, cg, cb), mn = Math.min(cr, cg, cb), span = mx - mn;
    if (!d[i + 3] || !span) continue;
    let hue = mx === cr ? ((cg - cb) / span) * sixth : mx === cg ? ((cb - cr) / span + 2) * sixth : ((cr - cg) / span + 4) * sixth;
    if (hue < 0) hue += full;
    const off = Math.min(hue, full - hue);
    const k = off <= R.from ? 1 : off >= R.from + R.soft ? 0 : 1 - (off - R.from) / R.soft; // a hue is never further than `from` 180: all of them
    if (!k) continue;
    // the same colour at the turned hue (HSV), less vivid and darker
    const hh = ((hue + R.turn) % full) / sixth, sat = (span / mx) * R.saturate, val = (mx / top) * R.brightness;
    const f = hh - Math.floor(hh), p = val * (1 - sat), q = val * (1 - sat * f), u = val * (1 - sat * (1 - f));
    const out6 = full / sixth;
    const out = [[val, u, p], [q, val, p], [p, val, u], [p, q, val], [u, p, val], [val, p, q]][Math.floor(hh) % out6];
    d[i] = cr + (out[0] * top - cr) * k;
    d[i + 1] = cg + (out[1] * top - cg) * k;
    d[i + 2] = cb + (out[2] * top - cb) * k;
  }
  c.putImageData(img, 0, 0);
  const made = new Texture({ source: new CanvasSource({ resource: cv, resolution: r }) });
  repainted.set(key, made);
  return made;
}
