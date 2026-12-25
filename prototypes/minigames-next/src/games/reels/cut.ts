// Big soft lights without their empty corners: a picture drawn on a shape that follows it, not on its whole square. A graphics card pays for
// every pixel of a square, seen or not, and a light over the whole field is the dearest thing in a frame. It batches with the sprites round it.
import { Mesh, MeshGeometry, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import type { ArtName } from "../../design/art";
import { TAU } from "../../fx/curves";
import { part } from "./parts";

const C = reelsLook.cut;
type Points = readonly (readonly [number, number])[];

export class Cut extends Mesh<MeshGeometry> {
  /** `at`: the shape's points on the picture, 0..1 across and down; `tris`: the points of its triangles; `ax`, `ay`: the picture's point that stands at the mesh's own */
  constructor(texture: Texture, at: Points, tris: readonly number[], ax = 0.5, ay = 0.5) {
    const { width, height } = texture, g = new MeshGeometry({ positions: new Float32Array(at.flatMap(([x, y]) => [(x - ax) * width, (y - ay) * height])), uvs: new Float32Array(at.flat()), indices: new Uint32Array(tris) });
    g.batchMode = "batch";
    super({ geometry: g, texture });
    this.eventMode = "none";
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

/** a round light: eight corners round it, `clear`: the empty middle left out, a share of its radius */
export function disc(texture: Texture, clear = 0): Cut {
  const n = C.sides, out = 1 / Math.cos(Math.PI / n), at: [number, number][] = [], tris: number[] = [];
  const put = (i: number, r: number): void => {
    const a = ((i + 0.5) * TAU) / n;
    at.push([0.5 + (r * Math.cos(a)) / 2, 0.5 + (r * Math.sin(a)) / 2]);
  };
  // (a corner of the ring stays inside the picture: past its edge its neighbours on the page would be seen)
  for (let i = 0; i < n; i++) put(i, out);
  if (!clear) for (let i = 1; i < n - 1; i++) tris.push(0, i, i + 1);
  else {
    for (let i = 0; i < n; i++) put(i, clear);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tris.push(i, j, n + i, n + i, j, n + j);
    }
  }
  return new Cut(texture, at, tris);
}

/** the beam of the stage's light: it widens from its top, its own point there */
export const beam = (name: ArtName = "rl_haze"): Cut => new Cut(part(name), C.beam, C.beam.flatMap((_, i) => (i < 2 ? [] : [0, i - 1, i])), 0.5, 0);
