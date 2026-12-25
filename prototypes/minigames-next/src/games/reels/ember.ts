// The light behind a symbol that may make a line: white-gold at its heart, gold, ember red, nothing. Its picture carries light with little cover of its
// own (premultiplied, colour over alpha), so it is added to what lies under it though it is drawn in the plain blend, in one call with the symbols.
import { BufferImageSource, Texture } from "pixi.js";
import { spinLook } from "../../design/parts/reelsSpin";
import { clamp01, lerp } from "../../fx/curves";

const E = spinLook.hope.ember, RGBA = 4;
let made: Texture | null = null;

/** the light's colour `v` (0..1) of the way from its edge to its heart */
function hue(v: number, i: number): number {
  let n = 1;
  while (n < E.stops.length - 1 && E.stops[n][0] < v) n++;
  const [a, from] = E.stops[n - 1], [b, to] = E.stops[n];
  return lerp(from[i], to[i], clamp01((v - a) / (b - a)));
}
export function ember(): Texture {
  if (made && !made.destroyed) return made;
  const { w, h, round, cover } = E, data = new Uint8Array(w * h * RGBA);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = Math.abs((2 * x + 1) / w - 1), dy = Math.abs((2 * y + 1) / h - 1), v = clamp01(1 - (dx ** round + dy ** round) ** (1 / round)), k = (y * w + x) * RGBA;
      for (let i = 0; i < 3; i++) data[k + i] = hue(v, i); // not-look: red, green, blue
      data[k + 3] = cover * Math.max(data[k], data[k + 1], data[k + 2]); // not-look: the alpha's place
    }
  return (made = new Texture({ source: new BufferImageSource({ resource: data, width: w, height: h, format: "rgba8unorm", alphaMode: "premultiplied-alpha", scaleMode: "linear", label: "rl:ember" }) }));
}
