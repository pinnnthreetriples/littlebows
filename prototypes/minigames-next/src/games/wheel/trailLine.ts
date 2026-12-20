// THE LINE ON THE WHEEL behind the swipe hint's hand (owner 2026-12-16: «нейтральная полоса
// полупрозрачная белого цвета», «не прямой а дугой», «нужна обычная без всякой», «хвост чтобы исчезал»): one ordinary
// see-through white line of one width, with a round end at the head. Its tail melts away through a gradient running
// along the line from the tail to the head (one picture, made once).
// One mesh, made once: a band of `points` pairs of vertices along the arc and a fan for the round end. A frame only
// moves its vertices in place: no shape cut into triangles, nothing allocated.
// Drawn inside the wheel's root (wheel units), so it follows its scale and shake; its width is in screen px
// (`playLook.trail`).
// Only the hint draws it: under the player's own finger there is no line (owner 2026-12-16: «я по-прежнему могу
// рисовать, свайп просто должен подсказывать человеку что можно свайпнуть»).
import { FillGradient, Mesh, MeshGeometry, type Texture } from "pixi.js";
import { rgba } from "../../design/tokens";
import { playLook } from "../../design/parts/play";

const T = playLook.trail;
/** vertices: a pair per point along the band, then the round end's middle and its rim */
const N = T.points, C = T.capSegments, VERTS = 2 * N + 2 + C;

function geometry(): MeshGeometry {
  const uvs = new Float32Array(VERTS * 2), idx = new Uint32Array(6 * (N - 1) + 3 * C); // not-look: two triangles (six indices) per piece of the band, one per slice of the round end
  // along the band the picture runs from the tail (u 0, transparent) to the head (u 1, opaque); the round end is opaque
  for (let i = 0; i < N; i++) uvs.set([i / (N - 1), 0.5, i / (N - 1), 0.5], i * 4);
  uvs.fill(1, 4 * N);
  for (let i = 4 * N + 1; i < VERTS * 2; i += 2) uvs[i] = 0.5;
  let k = 0;
  for (let i = 0; i < N - 1; i++) idx.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3], (k += 6) - 6); // not-look: six indices per piece
  const mid = 2 * N;
  for (let j = 0; j < C; j++) idx.set([mid, mid + 1 + j, mid + 2 + j], (k += 3) - 3);
  return new MeshGeometry({ positions: new Float32Array(VERTS * 2), uvs, indices: idx });
}

export class TrailLine extends Mesh {
  /** transparent at 0, opaque from `fade` on */
  private grad = new FillGradient({
    start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, textureSize: T.gradSize, // not-look: the gradient's own unit line
    colorStops: [{ offset: 0, color: rgba("white", 0) }, { offset: T.fade, color: rgba("white", 1) }, { offset: 1, color: rgba("white", 1) }],
  });
  private pos: Float32Array;

  /** `r`: the radius (wheel units) where the line lies */
  constructor(private r: number) {
    const geo = geometry();
    super({ geometry: geo, label: "trailLine" });
    this.grad.buildGradient();
    this.texture = this.grad.texture as Texture;
    this.pos = geo.getBuffer("aPosition").data as Float32Array;
    this.eventMode = "none";
    this.visible = false;
  }

  /** Draws the line through `angles` (rad, 0 = right, clockwise; the oldest first) at the radius `r`, at strength `k`
   *  (0..1). Hidden at strength 0 and while the path has not moved. */
  set(angles: readonly number[], k: number): void {
    const last = angles.length - 1;
    this.visible = k > T.minStrength && last > 0 && Math.abs(angles[last] - angles[0]) > T.minSpan;
    if (!this.visible) return;
    // one screen px in wheel units, from the root's own scale (the camera, the stage)
    const wt = this.parent?.worldTransform, u = 1 / ((wt && Math.hypot(wt.a, wt.b)) || 1);
    const hw = (T.width * u) / 2, r = this.r, p = this.pos;
    let a = angles[0];
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * last, j = Math.min(last - 1, Math.floor(x));
      a = angles[j] + (angles[j + 1] - angles[j]) * (x - j);
      // across a band laid on a circle is along the radius
      const c = Math.cos(a), s = Math.sin(a), o = i * 4;
      p[o] = (r + hw) * c; p[o + 1] = (r + hw) * s;
      p[o + 2] = (r - hw) * c; p[o + 3] = (r - hw) * s;
    }
    // the round end: half a circle ahead of the head, from its outer edge over the way it goes to its inner edge
    const c = Math.cos(a), s = Math.sin(a), dir = Math.sign(angles[last] - angles[0]);
    const hx = r * c, hy = r * s, tx = -s * dir, ty = c * dir, o = 4 * N;
    p[o] = hx; p[o + 1] = hy;
    for (let j = 0; j <= C; j++) {
      const f = (j / C) * Math.PI, nc = Math.cos(f) * hw, ts = Math.sin(f) * hw;
      p[o + 2 + 2 * j] = hx + c * nc + tx * ts;
      p[o + 3 + 2 * j] = hy + s * nc + ty * ts;
    }
    this.geometry.getBuffer("aPosition").update();
    this.alpha = T.alpha * k;
  }

  override destroy(o?: Parameters<Mesh["destroy"]>[0]): void {
    // the picture is the gradient's own: it goes with the gradient, not with the mesh
    const geo = this.geometry;
    super.destroy({ ...(typeof o === "object" ? o : { children: !!o }), texture: false, textureSource: false });
    // a mesh never destroys its geometry (it may be shared); this one is its own
    geo.destroy();
    this.grad.destroy();
  }
}
