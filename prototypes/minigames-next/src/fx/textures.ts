// Light pictures drawn once by code (glows, rings, ray fans, light bands). Small (≤512 px) and stretched on screen:
// glows are soft, so a low-resolution texture costs little fill and looks the same (SPEC §4).
import { CanvasSource, Texture } from "pixi.js";
import { rgba, type ColorName } from "../design/tokens";
import { current } from "../core/quality";

const cache = new Map<string, Texture>();
type Stop = [number, ColorName, number];

function make(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Texture {
  let t = cache.get(key);
  if (t) return t;
  // Low/Lite draw them at fewer pixels with the same size on screen (soft light loses nothing)
  const q = current(), k = q === "lite" ? 0.5 : q === "low" ? 0.75 : 1;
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
function radial(c: CanvasRenderingContext2D, s: number, stops: Stop[]) {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [o, col, a] of stops) g.addColorStop(o, rgba(col, a));
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
}

/** Soft round glow (hot core of a win, halos). */
export const glow = () => make("glow", 256, 256, (c) => radial(c, 256, [[0, "gold1", 1], [0.25, "gold4", 0.75], [0.6, "gold7", 0.22], [1, "orange3", 0]]));
/** Home halo behind the wheel. */
export const halo = () => make("halo", 256, 256, (c) => radial(c, 256, [[0, "gold3", 0.75], [0.3, "gold6", 0.38], [0.62, "red2", 0], [1, "red2", 0]]));
/** Night halo. */
export const haloNight = () => make("haloNight", 256, 256, (c) => radial(c, 256, [[0, "cyan1", 0.85], [0.16, "night1", 0.5], [0.36, "night2", 0.22], [0.56, "night2", 0], [1, "night2", 0]]));
/** Shock / tap ring. */
export const ring = () => make("ring", 256, 256, (c) => radial(c, 256, [[0, "gold3", 0], [0.55, "gold3", 0], [0.62, "gold3", 0.95], [0.8, "gold6", 0.45], [1, "orange3", 0]]));
/** Soft white spot for sector sheens. */
export const sheen = () => make("sheen", 128, 128, (c) => radial(c, 128, [[0, "white", 0.95], [0.45, "white", 0.35], [1, "white", 0]]));
/** Dark vignette for tension (transparent middle, dark edges). */
export const vignette = () => make("vignette", 256, 256, (c) => radial(c, 256, [[0, "ink6", 0], [0.48, "ink6", 0], [1, "ink6", 0.9]]));

/** Ray fan: n rays of `on` degrees every `period` degrees, faded towards the edge (old repeating-conic-gradient). */
export function rays(key: string, color: ColorName, alpha: number, on = 6, period = 18, size = 512): Texture {
  return make("rays:" + key, size, size, (c) => {
    const r = size / 2;
    c.translate(r, r);
    for (let a = 0; a < 360; a += period) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, r * 1.5, ((a - 90) * Math.PI) / 180, ((a + on - 90) * Math.PI) / 180);
      c.closePath();
      c.fillStyle = rgba(color, alpha);
      c.fill();
    }
    c.globalCompositeOperation = "destination-in";
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, rgba("black", 1));
    g.addColorStop(0.1, rgba("black", 1));
    g.addColorStop(1, rgba("black", 0));
    c.fillStyle = g;
    c.fillRect(-r, -r, size, size);
  });
}

/** A light band to sweep over buttons and capsules (white, soft edges, already slanted). */
export const band = () => make("band", 96, 128, (c) => {
  const g = c.createLinearGradient(0, 0, 96, 0);
  g.addColorStop(0, rgba("white", 0));
  g.addColorStop(0.48, rgba("white", 0.8));
  g.addColorStop(1, rgba("white", 0));
  c.fillStyle = g;
  c.fillRect(0, 0, 96, 128);
  c.globalCompositeOperation = "destination-in";
  const v = c.createLinearGradient(0, 0, 0, 128);
  v.addColorStop(0, rgba("black", 0));
  v.addColorStop(0.2, rgba("black", 1));
  v.addColorStop(0.8, rgba("black", 1));
  v.addColorStop(1, rgba("black", 0));
  c.fillStyle = v;
  c.fillRect(0, 0, 96, 128);
});

/** The rotating light beams of the idle wheel: a thin wedge, bright in the middle, faded at the hub and the rim. */
export const beam = () => make("beam", 128, 256, (c) => {
  const w = 128, h = 256;
  c.beginPath();
  c.moveTo(w / 2, h);
  c.lineTo(0, 0);
  c.lineTo(w, 0);
  c.closePath();
  const g = c.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, rgba("white", 0));
  g.addColorStop(0.42, rgba("gold1", 0.5));
  g.addColorStop(0.5, rgba("white", 1));
  g.addColorStop(0.58, rgba("gold1", 0.5));
  g.addColorStop(1, rgba("white", 0));
  c.fillStyle = g;
  c.fill();
  c.globalCompositeOperation = "destination-in";
  const v = c.createLinearGradient(0, h, 0, 0);
  v.addColorStop(0, rgba("black", 0));
  v.addColorStop(0.18, rgba("black", 1));
  v.addColorStop(0.86, rgba("black", 1));
  v.addColorStop(1, rgba("black", 0));
  c.fillStyle = v;
  c.fillRect(0, 0, w, h);
});

/** Tension beam under the pointer. */
export const tensionBeam = () => make("tbeam", 110, 215, (c) => {
  c.beginPath();
  c.moveTo(30, 0);
  c.lineTo(80, 0);
  c.lineTo(110, 215);
  c.lineTo(0, 215);
  c.closePath();
  const g = c.createLinearGradient(0, 0, 0, 215);
  g.addColorStop(0, rgba("gold1", 1));
  g.addColorStop(0.45, rgba("gold4", 0.5));
  g.addColorStop(1, rgba("gold6", 0));
  c.fillStyle = g;
  c.fill();
});

/** A solid white pixel block (tinted for flashes and dims). */
export const white = () => Texture.WHITE;
