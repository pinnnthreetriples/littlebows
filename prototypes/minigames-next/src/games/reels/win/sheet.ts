// A symbol's picture on a grid that a pose bends in every frame, and the light that runs over it: strips of the same picture, one in another,
// laid over it additively (so the light has the picture's own shape, without a mask). Both write into fixed buffers.
import { Mesh, MeshGeometry, type Texture } from "pixi.js";
import { winLook } from "../../../design/parts/reelsWin";
import type { Pose } from "./pose";

const NX = winLook.grid.x, NY = winLook.grid.y, G = winLook.gleam, STRIPS = G.strips, ROWS = G.rows;

function quads(idx: Uint32Array, from: number, base: number, across: number, down: number): number {
  let k = from;
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const a = base + j * (across + 1) + i, b = a + across + 1;
      idx[k++] = a;
      idx[k++] = a + 1;
      idx[k++] = b;
      idx[k++] = b;
      idx[k++] = a + 1;
      idx[k++] = b + 1;
    }
  return k;
}
const SIX = 6; // not-look: two triangles
function geometry(points: number, tris: number): MeshGeometry {
  const g = new MeshGeometry({ positions: new Float32Array(points * 2), uvs: new Float32Array(points * 2), indices: new Uint32Array(tris * SIX) });
  g.batchMode = "batch";
  return g;
}

/** The picture itself. */
export class Sheet extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  /** where the middle of the picture stands from the middle of the symbol */
  ox = 0;
  oy = 0;
  constructor(t: Texture) {
    const g = geometry((NX + 1) * (NY + 1), NX * NY);
    quads(g.getIndex().data as Uint32Array, 0, 0, NX, NY);
    const uv = g.getBuffer("aUV").data as Float32Array;
    for (let j = 0, k = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        uv[k++] = i / NX;
        uv[k++] = j / NY;
      }
    super({ geometry: g, texture: t, label: "sheet" });
    this.pos = g.getBuffer("aPosition").data as Float32Array;
  }
  bend(p: Pose): void {
    const w = this.texture.orig.width, h = this.texture.orig.height, { pos } = this;
    for (let j = 0, k = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        p.put(this.ox + (i / NX - 0.5) * w, this.oy + (j / NY - 0.5) * h);
        pos[k++] = p.x;
        pos[k++] = p.y;
      }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

/** The light over it. */
export class Gleam extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  /** as of the sheet under it */
  ox = 0;
  oy = 0;
  constructor(t: Texture) {
    const g = geometry(STRIPS * (ROWS + 1) * 2, STRIPS * ROWS), idx = g.getIndex().data as Uint32Array;
    for (let s = 0, k = 0; s < STRIPS; s++) k = quads(idx, k, s * (ROWS + 1) * 2, 1, ROWS);
    super({ geometry: g, texture: t, label: "gleam" });
    this.blendMode = "add";
    this.pos = g.getBuffer("aPosition").data as Float32Array;
    this.uv = g.getBuffer("aUV").data as Float32Array;
    this.visible = false;
  }
  /** `u`: how far across the picture the light has run, 0..1; `whole`: it lies on all of it */
  run(p: Pose, u: number, whole: boolean): void {
    const w = this.texture.orig.width, h = this.texture.orig.height, { pos, uv } = this, far = w / 2 + G.half + (G.lean * h) / 2, c = far * (2 * u - 1);
    let k = 0;
    for (let s = 1; s <= STRIPS; s++) {
      const half = whole ? 2 * far : (G.half * s) / STRIPS;
      for (let j = 0; j <= ROWS; j++) {
        const y = (j / ROWS - 0.5) * h, mid = c - G.lean * y;
        for (let e = -1; e <= 1; e += 2) {
          const x = Math.max(-w / 2, Math.min(w / 2, mid + e * half));
          p.put(this.ox + x, this.oy + y);
          uv[k] = x / w + 0.5;
          pos[k++] = p.x;
          uv[k] = j / ROWS;
          pos[k++] = p.y;
        }
      }
    }
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}
