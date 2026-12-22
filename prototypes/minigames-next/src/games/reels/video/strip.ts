// The old film itself: a long strip with holes along both sides and the video's moments between them. It runs down through the window,
// ripples, bends after the finger, is cut above and below the window and whipped away. Its pieces are meshes made once; a frame only moves
// their corners.
import { Container, Mesh, MeshGeometry, Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mod, smooth } from "../../../fx/curves";
import { part } from "../parts";
import type { Frames } from "./frames";
import type { Pose } from "./pose";

const T = videoLook.strip, P = T.frame, HALF = P / 2, IN = T.w / 2 - T.col, OUT = T.w / 2, EYE = videoLook.eye;
/** frames of the film on the screen (an odd number); the middle one stands in the window */
const TILES = T.tiles, MID = (TILES - 1) / 2;

/** a piece of the film from x0 to x1, one frame tall */
class Band extends Mesh<MeshGeometry> {
  readonly pos: Float32Array;
  readonly uv: Float32Array;
  constructor(t: Texture, readonly x0: number, readonly x1: number) {
    const n = (T.rows + 1) * 2, idx = new Uint32Array(T.rows * 6), uv = new Float32Array(n * 2); // not-look: two triangles a row
    for (let j = 0; j <= T.rows; j++) {
      uv.set([0, j / T.rows, 1, j / T.rows], j * 4);
      if (j < T.rows) idx.set([2 * j, 2 * j + 1, 2 * j + 3, 2 * j, 2 * j + 3, 2 * j + 2], j * 6); // not-look: as above
    }
    const geometry = new MeshGeometry({ positions: new Float32Array(n * 2), uvs: uv, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "band" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.eventMode = "none";
  }
  crop(l: number, r: number, t: number, b: number): void {
    const { uv } = this;
    for (let j = 0; j <= T.rows; j++) {
      uv[4 * j] = l;
      uv[4 * j + 2] = r;
      uv[4 * j + 1] = uv[4 * j + 3] = lerp(t, b, j / T.rows);
    }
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
  private readonly cols: Band[][];
  /** the piece in the window, cut out: it goes where the window goes */
  readonly core = new Container({ label: "core" });
  private readonly rest = new Container({ label: "rest" });
  private readonly sharp = [part("rl_fm_col_l"), part("rl_fm_col_r")] as const;
  private readonly blurred = [part("rl_fm_col_lb"), part("rl_fm_col_rb")] as const;
  /** cut above and below the window; how far the ends have gone, units */
  cut = false;
  apart = 0;
  /** how strongly it ripples, 0..1 */
  wave = 0;
  private clock = 0;
  private ox = 0;
  private oy = 0;
  constructor(private readonly pose: Pose) {
    super({ label: "strip" });
    const tiles = Array.from({ length: TILES }, (_, i) => i), box = (i: number): Container => (i === MID ? this.core : this.rest);
    this.pics = tiles.map(() => new Band(Texture.WHITE, -IN + T.lap, IN - T.lap));
    this.mids = tiles.map(() => new Band(part("rl_fm_mid"), -IN, IN));
    this.cols = tiles.map(() => [new Band(this.sharp[0], -OUT, -IN), new Band(this.sharp[1], IN, OUT)]);
    for (const list of [this.pics, this.mids]) list.forEach((b, i) => box(i).addChild(b));
    this.cols.forEach((c, i) => box(i).addChild(...c));
    this.addChild(this.rest, this.core);
  }
  /** a point of the film: in the window it is flat and goes with it, further off it hangs loose and bends away from the eye */
  private at(lx: number, ly: number, core: boolean): void {
    const a = Math.abs(ly), w = this.cut ? (core ? 1 : 0) : 1 - smooth(T.flat, T.loose, a), far = Math.max(0, a - HALF) / P;
    if (w > 0) this.pose.put(lx, ly);
    if (w === 1) {
      this.ox = this.pose.px;
      this.oy = this.pose.py;
      return;
    }
    const R = T.ripple, ph = ly * R.k - this.clock * R.hz, z = -T.bend * far * far + this.wave * R.z * Math.sin(ph), s = EYE / (EYE - z);
    const x = (lx + this.wave * R.x * Math.sin(ph * R.slow)) * s, y = (ly + Math.sign(ly) * this.apart) * s;
    this.ox = w > 0 ? lerp(x, this.pose.px, w) : x;
    this.oy = w > 0 ? lerp(y, this.pose.py, w) : y;
  }
  private lay(b: Band, top: number, core: boolean): void {
    const { pos } = b;
    for (let j = 0; j <= T.rows; j++) {
      const y = top + (j / T.rows) * P;
      this.at(b.x0, y, core);
      pos[4 * j] = this.ox;
      pos[4 * j + 1] = this.oy;
      this.at(b.x1, y, core);
      pos[4 * j + 2] = this.ox;
      pos[4 * j + 3] = this.oy;
    }
    b.geometry.getBuffer("aPosition").update();
  }
  /** `run`: how many frames have gone by, `n`: the moment of the video in the window, `ticks`: how many holes the sides have stepped on; `smear`: how
   *  fast it runs, 0..1. Before the frame 0 there is no film: its end comes in from above. */
  show(f: Frames, run: number, n: number, ticks: number, smear: number, dt: number): void {
    this.clock += dt;
    const whole = Math.floor(run), part_ = run - whole, fast = smear > T.blurAt, side = fast ? this.blurred : this.sharp, holes = mod(ticks, T.holes) / T.holes;
    for (let i = 0; i < TILES; i++) {
      const id = whole + MID - i, top = (i - MID + part_) * P - HALF, core = i === MID, seen = id >= 0;
      const pic = this.pics[i], mid = this.mids[i], [l, r] = this.cols[i];
      pic.visible = mid.visible = l.visible = r.visible = seen;
      if (!seen) continue;
      const t = f.at(id * T.stride + n + (core ? 0 : MID - i)), k = 1 - T.stretch * smear;
      if (pic.texture !== t) pic.texture = t;
      const u = f.across(IN / HALF);
      pic.crop((1 - u) / 2, (1 + u) / 2, (1 - k) / 2, (1 + k) / 2);
      mid.alpha = 1 - T.thin * smear;
      l.texture = side[0];
      r.texture = side[1];
      this.lay(pic, top, core);
      this.lay(mid, top, core);
      // the sides step on hole by hole on their own while the picture stands
      const slide = this.cut ? top : top + holes * P - (i === TILES - 1 && holes > 0 ? TILES * P : 0);
      this.lay(l, slide, core);
      this.lay(r, slide, core);
    }
  }
  /** the loose ends' strength, the middle piece's */
  fade(ends: number, core: number): void {
    this.rest.alpha = clamp01(ends);
    this.core.alpha = clamp01(core);
    this.rest.visible = ends > 0;
    this.core.visible = core > 0;
  }
}
