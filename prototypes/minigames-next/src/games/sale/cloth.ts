// The cloth behind the discount's stage: one picture on a net of points that ripple, the lower the more; a blow stirs it for a while. One small mesh, its
// corners written in place, drawn in one batch with the pictures over it.
import { Mesh, MeshGeometry } from "pixi.js";
import { marqueeLook } from "../../design/parts/reelsMarquee";
import type { ArtName } from "../../design/art";
import { part } from "../reels/parts";

const L = marqueeLook.cloth, [NX, NY] = L.net;

export class Cloth extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private w = 0;
  private h = 0;
  private stirred = 0;
  constructor(art: ArtName) {
    const uvs = new Float32Array(NX * NY * 2), idx = new Uint32Array((NX - 1) * (NY - 1) * 6); // not-look: two triangles a square
    for (let j = 0, k = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const at = j * NX + i;
        uvs[at * 2] = i / (NX - 1);
        uvs[at * 2 + 1] = j / (NY - 1);
        if (j < NY - 1 && i < NX - 1) for (const v of [at, at + 1, at + NX, at + NX, at + 1, at + NX + 1]) idx[k++] = v;
      }
    const geometry = new MeshGeometry({ positions: new Float32Array(NX * NY * 2), uvs, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: part(art), label: "cloth" });
    this.eventMode = "none";
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  /** from its own top left corner */
  fit(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.step(0, 0);
  }
  /** units more of a ripple, for a while */
  stir(k = 1): void {
    this.stirred = Math.min(L.most, this.stirred + L.stir * k);
  }
  step(dt: number, t: number): void {
    const { pos, w, h } = this, a = L.a + (this.stirred *= Math.exp(-dt * L.calm)), W = 2 * Math.PI * L.hz; // not-look: a whole round
    for (let j = 0, o = 0; j < NY; j++)
      for (let i = 0; i < NX; i++, o += 2) {
        const u = i / (NX - 1), v = j / (NY - 1), way = u * L.folds + v * L.slant - t * W;
        // its rail and its sides hold it
        pos[o] = u * w + (i && i < NX - 1 ? a * v * Math.sin(way) : 0);
        pos[o + 1] = v * h + (j < NY - 1 ? L.lift * v * Math.cos(way) : 0);
      }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}
