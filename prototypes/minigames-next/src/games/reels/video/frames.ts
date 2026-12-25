// What the window shows: the blurred moments of the won video, the same pieces the wheel's preview plays (games/chest/peek.ts); without one,
// the reels' own blurred pictures.
import type { Texture } from "pixi.js";
import type { ArtName } from "../../../design/art";
import { peekLook } from "../../../design/parts/peek";
import { videoLook } from "../../../design/parts/reelsVideo";
import type { Piece } from "../../../ui/pixi/peekFilm";
import { clamp01, smooth } from "../../../fx/curves";
import { part } from "../parts";

const V = videoLook.spare, D = videoLook.gate.lamp.dark;
const dims = new WeakMap<Piece, number>();

/** How much light a piece needs, 0..1: its sheet is looked at once, as it is loaded. */
export function weigh(piece: Piece): void {
  const from = piece.frames[0].source.resource as CanvasImageSource | null, w = 24, h = 16, sheet = document.createElement("canvas"); // not-look: enough for a mean
  sheet.width = w;
  sheet.height = h;
  const c = sheet.getContext("2d", { willReadFrequently: true });
  if (!c || !from) return;
  c.drawImage(from, 0, 0, w, h);
  const px = c.getImageData(0, 0, w, h).data; // frame-ok: once a piece, before the scene opens
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; // not-look: how bright the eye sees red, green, blue
  dims.set(piece, 1 - clamp01((sum / (w * h) - D[0]) / (D[1] - D[0])));
}

export class Frames {
  readonly pics: readonly Texture[];
  /** how dark they are, 0..1 */
  readonly dim: number;
  /** how much nearer the eye comes to one picture while it is on: what does not move by itself still lives */
  readonly zoom: number;
  /** pictures a second */
  readonly fps: number;
  constructor(piece: Piece | null) {
    this.pics = piece?.frames ?? Array.from({ length: V.n }, (_, i) => part(`rl_frag${i}` as ArtName));
    this.dim = piece ? (dims.get(piece) ?? 1) : V.dim;
    this.zoom = piece ? 0 : V.zoom;
    this.fps = piece ? peekLook.sheet.fps : V.fps;
  }
  /** how much of the next picture is seen, `u` of the way to it: a video's own runs on, a still one stands before it gives way */
  mix(u: number): number {
    return this.zoom ? smooth(V.stand, 1, u) : u;
  }
  at(n: number): Texture {
    const all = this.pics.length;
    return this.pics[((n % all) + all) % all];
  }
  /** the share of a picture's width seen in a window so wide for its height */
  across(wide: number): number {
    const p = this.pics[0].orig;
    return Math.min(1, (wide * p.height) / p.width);
  }
}
