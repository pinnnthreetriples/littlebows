// A picture that turns in space: a small grid of corners put through a camera each frame (the mesh is made once, a frame only moves its
// corners). The prisms of the reels, the carousel's frames, the conjurer's cards and the doors of the egg are all made of these.
import { Mesh, MeshGeometry, type Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { lerp } from "../../../fx/curves";
import { Cuts } from "../cuts";

const EYE = videoLook.eye;

export interface PlaneShape {
  /** cells of the grid across and down */
  nx?: number; ny?: number;
  /** where the point it turns about lies on it: 0 the left (upper) edge, 0.5 the middle, 1 the right (lower) one */
  px?: number; py?: number;
  /** the half-width at the height `v` (0 the top .. 1 the foot), a share of the whole: an oval's outline */
  outline?: (v: number) => number;
}

export class Plane extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private readonly nx: number;
  private readonly ny: number;
  /** the point it turns about, shares of it */
  px: number;
  py: number;
  private readonly outline: ((v: number) => number) | null;
  /** its place: the point it turns about; z goes to the eye */
  x3 = 0;
  y3 = 0;
  z3 = 0;
  /** turns about the axes across, upright and to the eye, rad */
  rx = 0;
  ry = 0;
  rz = 0;
  kx = 1;
  ky = 1;
  /** its front was turned to the eye when it was last laid */
  front = true;
  constructor(texture: Texture, public w: number, public h: number, s: PlaneShape = {}) {
    const nx = s.nx ?? 4, ny = s.ny ?? 4, row = nx + 1, n = row * (ny + 1), idx = new Uint32Array(nx * ny * 6); // not-look: two triangles a cell
    for (let j = 0, o = 0; j < ny; j++) for (let i = 0; i < nx; i++, o += 6) { // not-look: two triangles a cell
      const a = j * row + i;
      idx.set([a, a + 1, a + row + 1, a, a + row + 1, a + row], o);
    }
    const geometry = new MeshGeometry({ positions: new Float32Array(n * 2), uvs: new Float32Array(n * 2), indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture, label: "plane" });
    this.nx = nx;
    this.ny = ny;
    this.px = s.px ?? 0.5;
    this.py = s.py ?? 0.5;
    this.outline = s.outline ?? null;
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.eventMode = "none";
    this.crop(0, 0, 1, 1);
  }
  /** the part of the picture it shows, shares */
  crop(l: number, t: number, r: number, b: number): void {
    const { uv, nx, ny, outline } = this;
    for (let j = 0, o = 0; j <= ny; j++) {
      const v = j / ny, k = outline ? outline(v) : 1;
      for (let i = 0; i <= nx; i++, o += 2) {
        uv[o] = lerp(l, r, 0.5 + (i / nx - 0.5) * k);
        uv[o + 1] = lerp(t, b, v);
      }
    }
    this.geometry.getBuffer("aUV").update();
  }
  at(x: number, y: number, z = 0): this {
    this.x3 = x;
    this.y3 = y;
    this.z3 = z;
    return this;
  }
  turn(rx: number, ry: number, rz: number): this {
    this.rx = rx;
    this.ry = ry;
    this.rz = rz;
    return this;
  }
  zoom(kx: number, ky = kx): this {
    this.kx = kx;
    this.ky = ky;
    return this;
  }
  /** Its corners through the camera. (0, 0) of its parent is where the eye looks; `pitch`: how far the eye looks down, rad. */
  lay(pitch = 0): this {
    const { pos, nx, ny, outline } = this, w = this.w * this.kx, h = this.h * this.ky;
    const cx = Math.cos(this.rx), sx = Math.sin(this.rx), cy = Math.cos(this.ry), sy = Math.sin(this.ry), cz = Math.cos(this.rz), sz = Math.sin(this.rz), cp = Math.cos(pitch), sp = Math.sin(pitch);
    for (let j = 0, o = 0; j <= ny; j++) {
      const v = j / ny, k = outline ? outline(v) : 1, ly = (v - this.py) * h;
      for (let i = 0; i <= nx; i++, o += 2) {
        const lx = (0.5 + (i / nx - 0.5) * k - this.px) * w;
        const x1 = lx * cz - ly * sz, y1 = lx * sz + ly * cz, y2 = y1 * cx, z2 = y1 * sx;
        const x = x1 * cy + z2 * sy + this.x3, z = z2 * cy - x1 * sy + this.z3, y = y2 + this.y3;
        const yc = y * cp - z * sp, zc = z * cp + y * sp, s = EYE / Math.max(EYE / 8, EYE - zc); // not-look: nothing comes nearer than that to the eye
        pos[o] = x * s;
        pos[o + 1] = yc * s;
      }
    }
    const a = (nx + 1) * 2 * ny;
    this.front = (pos[nx * 2] - pos[0]) * (pos[a + 1] - pos[1]) - (pos[nx * 2 + 1] - pos[1]) * (pos[a] - pos[0]) > 0;
    this.geometry.getBuffer("aPosition").update();
    return this;
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

/** The won video itself: the blurred pieces cut one after another, shown on one plane or on several that make one picture. */
export class Clip {
  private readonly cuts: Cuts;
  constructor(w: number, h: number) {
    this.cuts = new Cuts(w, h);
  }
  /** the picture's own proportions have changed (another screen) */
  fit(w: number, h: number): void {
    this.cuts.fit(w, h);
  }
  play(): void {
    this.cuts.play();
  }
  stop(): void {
    this.cuts.stop();
  }
  /** a still: its piece `n` */
  pick(n: number): void {
    this.cuts.pick(n);
    this.cuts.step(0);
  }
  step(dt: number): void {
    this.cuts.step(dt);
  }
  /** the light of the last cut, 0..1 */
  get flash(): number {
    return this.cuts.flash;
  }
  /** `p` shows the part of it from `a` to `b` (shares of its width) */
  feed(p: Plane, a = 0, b = 1): void {
    const c = this.cuts, l = c.mx - c.sx / 2, t = (1 - c.sy) / 2;
    if (p.texture !== c.pics[c.i]) p.texture = c.pics[c.i];
    p.crop(l + a * c.sx, t, l + b * c.sx, t + c.sy);
  }
}
