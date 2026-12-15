// Light pictures drawn once by code (glows, rings, ray fans, light bands). Small and stretched on screen:
// glows are soft, so a low-resolution texture costs little fill and looks the same (SPEC §4).
import { CanvasSource, Texture } from "pixi.js";
import { rgba, type ColorName } from "../design/tokens";
import type { ArtName } from "../design/art";
import { fxLook } from "../design/parts/fx";
import { turboLook } from "../design/parts/turbo";
import { tex } from "../core/assets";
import { current } from "../core/quality";

const T = fxLook.tex;
const cache = new Map<string, Texture>();
type Stop = readonly [number, ColorName, number];
type Fade = readonly (readonly [number, number])[];

function make(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Texture {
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
  t = new Texture({ source: new CanvasSource({ resource: cv, resolution: cv.width / w }) });
  cache.set(key, t);
  return t;
}
function radial(c: CanvasRenderingContext2D, s: number, stops: readonly Stop[]) {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [o, col, a] of stops) g.addColorStop(o, rgba(col, a));
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
}

/** Soft round glow (hot core of a win, halos). */
export const glow = () => make("glow", T.glow.size, T.glow.size, (c) => radial(c, T.glow.size, T.glow.stops));
/** Home halo behind the wheel. */
export const halo = () => make("halo", T.halo.size, T.halo.size, (c) => radial(c, T.halo.size, T.halo.stops));
/** Night halo. */
export const haloNight = () => make("haloNight", T.haloNight.size, T.haloNight.size, (c) => radial(c, T.haloNight.size, T.haloNight.stops));
/** The passage of light (old room/portal.css): its base light, its dark edge, the glow at its far end. */
export const passageBase = () => make("passageBase", T.passageBase.size, T.passageBase.size, (c) => radial(c, T.passageBase.size, T.passageBase.stops));
export const passageEdge = () => make("passageEdge", T.passageEdge.size, T.passageEdge.size, (c) => radial(c, T.passageEdge.size, T.passageEdge.stops));
export const passageCore = () => make("passageCore", T.passageCore.size, T.passageCore.size, (c) => radial(c, T.passageCore.size, T.passageCore.stops));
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

/** A spotlight's cone (the deck's stage): no outline anywhere, the light thins out towards its edge and its far end. */
export const stageBeam = () => make("stageBeam", T.stageBeam.w, T.stageBeam.h, (c) => {
  const B = T.stageBeam, rh = B.h / B.rows, mx = B.w / 2;
  for (let i = 0; i < B.rows; i++) {
    const u = (i + 0.5) / B.rows, hw = B.w * (B.top + (B.bottom - B.top) * u);
    let a = 0;
    for (let k = 1; k < B.along.length; k++) {
      const [u0, a0] = B.along[k - 1], [u1, a1] = B.along[k];
      if (u >= u0 && u <= u1) a = a0 + ((a1 - a0) * (u - u0)) / (u1 - u0);
    }
    const g = c.createLinearGradient(mx - hw, 0, mx + hw, 0);
    const half = 0.5, [mAt, mA] = B.mid;
    g.addColorStop(0, rgba(B.color, 0));
    g.addColorStop(half - mAt * half, rgba(B.color, a * mA));
    g.addColorStop(half - B.core * half, rgba(B.color, a));
    g.addColorStop(half + B.core * half, rgba(B.color, a));
    g.addColorStop(half + mAt * half, rgba(B.color, a * mA));
    g.addColorStop(1, rgba(B.color, 0));
    c.fillStyle = g;
    c.fillRect(mx - hw, i * rh, hw * 2, rh + 1);
  }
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

/** The swipe hint's comet: tail on the left, head on the right (laid along a rope, x runs along the path). */
export const swipeTrail = () => make("swipeTrail", T.swipeTrail.w, T.swipeTrail.h, (c) => {
  const { w, h, pad, bend, core, blur, glow, fill } = T.swipeTrail;
  const m = h / 2;
  const comet = (half: number): void => {
    const hx = w - pad - half;
    c.beginPath();
    c.moveTo(0, m);
    c.quadraticCurveTo(w * bend, m - half, hx, m - half);
    c.arc(hx, m, half, -Math.PI / 2, Math.PI / 2);
    c.quadraticCurveTo(w * bend, m + half, 0, m);
    c.closePath();
  };
  c.shadowColor = rgba(glow, 1);
  c.shadowBlur = blur;
  comet(m - pad);
  c.fillStyle = rgba(fill, 1);
  c.fill();
  c.shadowBlur = 0;
  comet((m - pad) * core);
  c.fillStyle = rgba("white", 1);
  c.fill();
  c.globalCompositeOperation = "destination-in";
  const g = c.createLinearGradient(0, 0, w, 0);
  fadeStops(g, T.swipeTrail.along);
  c.fillStyle = g;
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
