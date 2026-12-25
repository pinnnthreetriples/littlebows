// The soft lights of a spin on one small page. Each carries its light with little cover of its own (premultiplied, colour over alpha), so it is added to what lies
// under it though it is drawn in the plain blend: a light may stand anywhere among the symbols and costs no draw call. It is tinted like any sprite.
import { BufferImageSource, Rectangle, type Sprite, Texture } from "pixi.js";
import { lightPage as P, lights, type LightName } from "../../design/parts/reelsLights";
import { middle } from "./parts";

const RGBA = 4, BYTE = 255, NAMES = Object.keys(lights) as LightName[];
/** rows of points one step of the painting ahead does: a few ms at a processor 4 times slower */
const ROWS = 16; // not-look: a share of the work
let data: Uint8Array | null = null;
/** the pieces, from the left to the right in rows; what is painted of them */
const at = {} as Record<LightName, Rectangle>, out = new Float32Array(RGBA), painted = new Map<LightName, number>();
let made: Record<LightName, Texture> | null = null;

function seat(): Uint8Array {
  let x = P.gap, y = P.gap, tall = 0;
  for (const name of NAMES) {
    const { w, h } = lights[name];
    if (x + w + P.gap > P.w) (x = P.gap), (y += tall + P.gap), (tall = 0);
    at[name] = new Rectangle(x, y, w, h);
    x += w + P.gap;
    tall = Math.max(tall, h);
  }
  return new Uint8Array(P.w * P.h * RGBA);
}
/** Paints `rows` more rows of a piece (all that is left of it, if none are named). */
function paint(name: LightName, rows = Infinity): void {
  data ??= seat();
  const { w, h, paint: light } = lights[name], { x: x0, y: y0 } = at[name], from = painted.get(name) ?? 0, to = Math.min(h, from + rows);
  for (let y = from; y < to; y++) for (let x = 0; x < w; x++) {
    light((2 * x + 1) / w - 1, (y + 0.5) / h, out);
    for (let i = 0; i < RGBA; i++) data[((y0 + y) * P.w + x0 + x) * RGBA + i] = Math.max(0, out[i]) * BYTE;
  }
  painted.set(name, to);
}
/** The page, painted ahead a few rows a step. */
export const pageAhead = (): (() => void)[] => (made ? [] : NAMES.flatMap((n) => Array.from({ length: Math.ceil(lights[n].h / ROWS) }, () => () => paint(n, ROWS))));

function page(): Record<LightName, Texture> {
  for (const name of NAMES) paint(name);
  const source = new BufferImageSource({ resource: data!, width: P.w, height: P.h, format: "rgba8unorm", alphaMode: "premultiplied-alpha", scaleMode: "linear", label: "rl:lights" });
  const all = {} as Record<LightName, Texture>;
  // half a pixel in from its edge: nothing of its neighbour's is seen
  for (const name of NAMES) all[name] = new Texture({ source, frame: new Rectangle(at[name].x + 0.5, at[name].y + 0.5, at[name].width - 1, at[name].height - 1) });
  return all;
}
export function lightTex(name: LightName): Texture {
  if (!made || made[name].destroyed) made = page();
  return made[name];
}
export const light = (name: LightName, x = 0, y = 0): Sprite => middle(lightTex(name), x, y);
