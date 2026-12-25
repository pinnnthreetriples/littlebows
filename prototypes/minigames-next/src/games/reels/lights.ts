// The soft lights of a spin on one small page. Each carries its light with little cover of its own (premultiplied, colour over alpha), so it is added to what lies
// under it though it is drawn in the plain blend: a light may stand anywhere among the symbols and costs no draw call. It is tinted like any sprite.
import { BufferImageSource, Rectangle, type Sprite, Texture } from "pixi.js";
import { lightPage as P, lights, type LightName } from "../../design/parts/reelsLights";
import { middle } from "./parts";

const RGBA = 4, BYTE = 255, NAMES = Object.keys(lights) as LightName[];
let made: Record<LightName, Texture> | null = null;

function page(): Record<LightName, Texture> {
  const data = new Uint8Array(P.w * P.h * RGBA), out = new Float32Array(RGBA), at = {} as Record<LightName, Rectangle>;
  // rows of pieces from the left to the right
  let x0 = P.gap, y0 = P.gap, tall = 0;
  for (const name of NAMES) {
    const { w, h, paint } = lights[name];
    if (x0 + w + P.gap > P.w) (x0 = P.gap), (y0 += tall + P.gap), (tall = 0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      paint((2 * x + 1) / w - 1, (y + 0.5) / h, out);
      for (let i = 0; i < RGBA; i++) data[((y0 + y) * P.w + x0 + x) * RGBA + i] = Math.max(0, out[i]) * BYTE;
    }
    // half a pixel in from its edge: nothing of its neighbour's is seen
    at[name] = new Rectangle(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
    x0 += w + P.gap;
    tall = Math.max(tall, h);
  }
  const source = new BufferImageSource({ resource: data, width: P.w, height: P.h, format: "rgba8unorm", alphaMode: "premultiplied-alpha", scaleMode: "linear", label: "rl:lights" });
  const all = {} as Record<LightName, Texture>;
  for (const name of NAMES) all[name] = new Texture({ source, frame: at[name] });
  return all;
}
export function lightTex(name: LightName): Texture {
  if (!made || made[name].destroyed) made = page();
  return made[name];
}
export const light = (name: LightName, x = 0, y = 0): Sprite => middle(lightTex(name), x, y);
