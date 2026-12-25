// A soft picture of light (rays, a glow) drawn only inside a box, cut without a mask: the box is the mesh, and the picture
// moves and turns inside it by its UVs. The star's light in the profile was cut by a Graphics (stencil) mask, and on an
// iPhone (2026-12-20) the card drawn after it lost its frame, its number and half its word, and a thin line ran across the
// stars' card. The picture's edge must be clear: past it the texture repeats its edge pixels (clamped).
import { Mesh, MeshGeometry, type Texture } from "pixi.js";

/** four corners, x and y each */
const XY = 4 * 2;

export class BoxedLight extends Mesh {
  private box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private turned = 0;
  /** `w` × `h`: the picture's size on screen, its middle at (0, 0) */
  constructor(texture: Texture, private pw: number, private ph: number) {
    super({
      geometry: new MeshGeometry({ positions: new Float32Array(XY), uvs: new Float32Array(XY), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }),
      texture,
    });
    this.fit(-pw / 2, -ph / 2, pw / 2, ph / 2);
  }
  /** The box, in this light's own coordinates; never larger than the picture. */
  fit(x0: number, y0: number, x1: number, y1: number): void {
    const b = this.box;
    b.x0 = Math.max(x0, -this.pw / 2);
    b.y0 = Math.max(y0, -this.ph / 2);
    b.x1 = Math.max(b.x0, Math.min(x1, this.pw / 2));
    b.y1 = Math.max(b.y0, Math.min(y1, this.ph / 2));
    // an empty box is not drawn at all: Metal (iPhone) draws degenerate triangles as long thin lines
    this.renderable = b.x1 > b.x0 && b.y1 > b.y0;
    const p = this.geometry.positions;
    p.set([b.x0, b.y0, b.x1, b.y0, b.x1, b.y1, b.x0, b.y1]);
    this.geometry.getBuffer("aPosition").update();
    this.uv();
  }
  /** The picture's turn inside the box, radians (the box stays still). */
  get turn(): number {
    return this.turned;
  }
  set turn(a: number) {
    this.turned = a;
    this.uv();
  }
  private uv(): void {
    const b = this.box, c = Math.cos(this.turned), s = Math.sin(this.turned), u = this.geometry.uvs;
    // (every frame of a turning light: nothing is made here)
    for (let i = 0; i < XY; i += 2) {
      const x = i === 0 || i === XY - 2 ? b.x0 : b.x1, y = i < XY / 2 ? b.y0 : b.y1;
      // the point turned back by the picture's turn, in the picture's 0..1
      u[i] = (x * c + y * s) / this.pw + 0.5;
      u[i + 1] = (y * c - x * s) / this.ph + 0.5;
    }
    this.geometry.getBuffer("aUV").update();
  }
}
