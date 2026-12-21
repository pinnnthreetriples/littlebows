// A texture source of a canvas already drawn. Pixi's CanvasSource sets the canvas's size to width × resolution when it is
// made, and setting a canvas's size wipes it. At a resolution that is not a whole number (a phone's 2.625 or 2.75, the
// pane's 1.875) that product is a hair off the canvas's own size, so the letters of a button were drawn and then wiped
// (owner 2026-12-21, «почему текст на кнопке не видно?»). Made at resolution 1 the size matches exactly; the resolution
// is set afterwards, which changes only how big it stands, never the canvas.
import { CanvasSource, type CanvasSourceOptions } from "pixi.js";

export function canvasSource(cv: HTMLCanvasElement, resolution = 1, o: Omit<CanvasSourceOptions, "resource" | "resolution"> = {}): CanvasSource {
  const source = new CanvasSource({ ...o, resource: cv, resolution: 1 });
  source.resolution = resolution;
  return source;
}
