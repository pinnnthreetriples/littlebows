// The night turbo's pictures, made from the day's. Only the turbo repaints, so this comes with its code (games/wheel/turboPiece.ts).
import { Texture } from "pixi.js";
import type { ArtName } from "../design/art";
import { turboLook } from "../design/parts/turbo";
import { tex } from "../core/assets";
import { canvasSource } from "../ui/pixi/canvasSource";
import { repaintPixels, type Repaint } from "./repaintPixels";

/** A picture with its red lacquer repainted in the night's tone (turboLook.night.repaint): red pixels are turned round
 *  the colour wheel, gold and the rest stay. Baked once per picture and recipe. */
const repainted = new Map<string, Texture>();
export function repaint(name: ArtName, R: Repaint = turboLook.night.repaint): Texture {
  const key = `${name}:${R.from}:${R.soft}:${R.turn}:${R.saturate}:${R.brightness}`;
  const had = repainted.get(key);
  if (had) return had;
  const g = tex(name), r = g.source.resolution;
  const w = Math.round(g.frame.width * r), h = Math.round(g.frame.height * r);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  // read back at once: in the main memory, not on the graphics card, where drawing the atlas in and reading it back waited
  // for the card (1.4 s for the room's eight pictures on CI's software GL, one task that froze the idle home)
  const c = cv.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(g.source.resource as CanvasImageSource, g.frame.x * r, g.frame.y * r, w, h, 0, 0, w, h);
  const img = c.getImageData(0, 0, w, h);
  repaintPixels(img.data, R);
  c.putImageData(img, 0, 0);
  const made = new Texture({ source: canvasSource(cv, r) });
  repainted.set(key, made);
  return made;
}
