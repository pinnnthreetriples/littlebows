// The pictures in the little window: moments of the video, one under another as symbols on a reel, a gold rule between them. They run down
// through the opening and are seen only as far as it goes. Its pieces are meshes made once; a frame only moves their corners.
import { Container, Mesh, MeshGeometry, Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp } from "../../../fx/curves";
import type { Frames } from "./frames";
import type { Pose } from "./pose";

const T = videoLook.strip, P = T.frame, HALF = P / 2, OPEN = T.open;
/** the picture in the window and the one that comes after it from above */
const TILES = 2;

/** a piece `h` tall across the window */
class Band extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  constructor(t: Texture, private readonly h: number) {
    const n = (T.rows + 1) * 2, idx = new Uint32Array(T.rows * 6); // not-look: two triangles a row
    for (let j = 0; j < T.rows; j++) idx.set([2 * j, 2 * j + 1, 2 * j + 3, 2 * j, 2 * j + 3, 2 * j + 2], j * 6); // not-look: as above
    const geometry = new MeshGeometry({ positions: new Float32Array(n * 2), uvs: new Float32Array(n * 2), indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "band" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.eventMode = "none";
  }
  /** `top`: where it begins; `on`: it is seen at all; `u`, `v`: the share of its picture that is seen, across and along, from the picture's middle.
   *  Shown and hidden again in one frame, it would make Pixi put the whole theatre's list of draws together anew in every frame: it is decided once. */
  lay(p: Pose, top: number, on = true, u = 1, v = 1): void {
    const { pos, uv, h } = this, from = Math.max(top, -OPEN), to = Math.min(top + h, OPEN);
    this.visible = on && to > from;
    if (!this.visible) return;
    for (let j = 0; j <= T.rows; j++) {
      const y = lerp(from, to, j / T.rows), at = (1 - v) / 2 + ((y - top) / h) * v;
      p.put(-OPEN, y);
      pos[4 * j] = p.px;
      pos[4 * j + 1] = p.py;
      p.put(OPEN, y);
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
  /** the video's next picture, that comes through the one in the window */
  private readonly next = new Band(Texture.WHITE, P);
  private readonly rule = new Band(Texture.WHITE, T.rule.h);
  /** `echo`: only the pictures, as light over themselves */
  constructor(private readonly pose: Pose, private readonly echo = false) {
    super({ label: "strip" });
    this.pics = Array.from({ length: TILES }, () => new Band(Texture.WHITE, P));
    this.rule.tint = T.rule.color;
    this.rule.alpha = T.rule.a;
    this.addChild(...this.pics, this.next, this.rule);
    for (const c of [...this.pics, this.next]) {
      c.tint = T.film;
      if (echo) c.blendMode = "add";
    }
  }
  /** `run`: how many pictures have gone by; `at`: the moment of the video in the window, a share of a picture on the way to the next one;
   *  `smear`: how fast it runs, 0..1. */
  show(f: Frames, run: number, at: number, smear: number): void {
    const { pose, next, rule } = this, whole = Math.floor(run), gone = run - whole, wide = f.across(1), n = Math.floor(at), v = 1 - T.stretch * clamp01(smear);
    // each picture comes nearer from the moment it shines through to its end, without a jump
    const fresh = 1 - f.zoom * (at - n), old = fresh - f.zoom;
    for (let i = 0; i < TILES; i++) {
      const pic = this.pics[i], t = f.at((whole + i) * T.stride + n);
      if (pic.texture !== t) pic.texture = t;
      pic.lay(pose, (gone - i) * P - HALF, true, wide * old, v * old);
    }
    const t = f.at(whole * T.stride + n + 1);
    if (next.texture !== t) next.texture = t;
    next.alpha = f.mix(at - n);
    next.lay(pose, gone * P - HALF, next.alpha > 0, wide * fresh, v * fresh);
    // light over light would be more of it
    this.pics[0].alpha = this.echo ? 1 - next.alpha : 1;
    rule.lay(pose, gone * P - HALF - T.rule.h / 2, gone > 0 && !this.echo);
  }
}
