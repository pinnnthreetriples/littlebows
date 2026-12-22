// The old film in the little window: a strip with holes along both sides and the video's moments between them, seen only as far as the
// window's opening goes. It runs down through it. Its pieces are meshes made once; a frame only moves their corners.
import { Container, Mesh, MeshGeometry, Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mod } from "../../../fx/curves";
import { part } from "../parts";
import type { Frames } from "./frames";
import type { Pose } from "./pose";

const T = videoLook.strip, P = T.frame, HALF = P / 2, IN = T.w / 2 - T.col, OUT = T.w / 2, OPEN = T.open;
/** the frame in the window and the one that comes after it from above */
const TILES = 2;

/** a piece of the film from x0 to x1, one frame tall */
class Band extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  constructor(t: Texture, private readonly x0: number, private readonly x1: number) {
    const n = (T.rows + 1) * 2, idx = new Uint32Array(T.rows * 6); // not-look: two triangles a row
    for (let j = 0; j < T.rows; j++) idx.set([2 * j, 2 * j + 1, 2 * j + 3, 2 * j, 2 * j + 3, 2 * j + 2], j * 6); // not-look: as above
    const geometry = new MeshGeometry({ positions: new Float32Array(n * 2), uvs: new Float32Array(n * 2), indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "band" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.eventMode = "none";
  }
  /** `top`: where it begins; `u`, `v`: the share of its picture that is seen, across and along, from the picture's middle */
  lay(p: Pose, top: number, u = 1, v = 1): void {
    const { pos, uv } = this, from = Math.max(top, -OPEN), to = Math.min(top + P, OPEN);
    this.visible = to > from;
    if (!this.visible) return;
    for (let j = 0; j <= T.rows; j++) {
      const y = lerp(from, to, j / T.rows), at = (1 - v) / 2 + ((y - top) / P) * v;
      p.put(this.x0, y);
      pos[4 * j] = p.px;
      pos[4 * j + 1] = p.py;
      p.put(this.x1, y);
      pos[4 * j + 2] = p.px;
      pos[4 * j + 3] = p.py;
      uv[4 * j] = (1 - u) / 2;
      uv[4 * j + 2] = (1 + u) / 2;
      uv[4 * j + 1] = uv[4 * j + 3] = at;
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

export class Strip extends Container {
  private readonly pics: Band[];
  private readonly mids: Band[];
  /** the sides: one more of them, they step on by themselves */
  private readonly cols: Band[][];
  private readonly sharp = [part("rl_fm_col_l"), part("rl_fm_col_r")] as const;
  private readonly blurred = [part("rl_fm_col_lb"), part("rl_fm_col_rb")] as const;
  constructor(private readonly pose: Pose) {
    super({ label: "strip" });
    const tiles = Array.from({ length: TILES }, (_, i) => i);
    this.pics = tiles.map(() => new Band(Texture.WHITE, -IN + T.lap, IN - T.lap));
    this.mids = tiles.map(() => new Band(part("rl_fm_mid"), -IN, IN));
    this.cols = tiles.map(() => [new Band(this.sharp[0], -OUT, -IN), new Band(this.sharp[1], IN, OUT)]);
    this.addChild(...this.pics, ...this.mids, ...this.cols.flat());
  }
  /** `run`: how many frames have gone by, `n`: the moment of the video in the window, `ticks`: how many holes the sides have stepped on; `smear`: how
   *  fast it runs, 0..1. */
  show(f: Frames, run: number, n: number, ticks: number, smear: number): void {
    const { pose } = this, whole = Math.floor(run), gone = run - whole, side = smear > T.blurAt ? this.blurred : this.sharp, holes = mod(gone + ticks / T.holes, 1);
    for (let i = 0; i < TILES; i++) {
      const pic = this.pics[i], mid = this.mids[i], [l, r] = this.cols[i], t = f.at((whole + i) * T.stride + n), top = (gone - i) * P - HALF, slide = (holes - i) * P - HALF;
      if (pic.texture !== t) pic.texture = t;
      pic.lay(pose, top, f.across(IN / HALF), 1 - T.stretch * smear);
      mid.alpha = 1 - T.thin * clamp01(smear);
      mid.lay(pose, top);
      l.texture = side[0];
      r.texture = side[1];
      l.lay(pose, slide);
      r.lay(pose, slide);
    }
  }
}
