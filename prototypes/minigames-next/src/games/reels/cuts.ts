// The blurred pieces of a video, cut one after another: each slides and comes nearer a little, a flash on every cut. `Cuts` counts them,
// `Peek` shows them in a rectangle (its picture's edges are moved in place, no mask; the corners lie under a frame).
import { Mesh, MeshGeometry, type Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { part } from "./parts";

const C = reelsLook.film.cut;
const pieces = (): Texture[] => Array.from({ length: C.n }, (_, i) => part(`rl_frag${i}` as ArtName));

export class Cuts {
  readonly pics = pieces();
  i = 0;
  private t = 0;
  playing = false;
  /** the share of the piece seen, across and down, and its middle; the flash 0..1 */
  sx = 1;
  sy = 1;
  mx = 0.5;
  flash = 0;
  constructor(private w: number, private h: number) {
    this.step(0);
  }
  /** it is shown in other proportions now */
  fit(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.step(0);
  }
  play(): void {
    this.playing = true;
    this.t = 0;
  }
  stop(): void {
    this.playing = false;
  }
  /** stands on the piece `n` */
  pick(n: number): void {
    this.i = ((n % C.n) + C.n) % C.n;
    this.t = 0;
  }
  step(dt: number): void {
    if (this.playing) this.t += dt;
    if (this.t >= C.s) {
      this.t -= C.s;
      this.i = (this.i + 1) % C.n;
    }
    const u = this.t / C.s, k = C.zoom * (1 + C.grow * u), p = this.pics[this.i].orig, r = Math.max(this.w / p.width, this.h / p.height);
    this.sx = this.w / (p.width * r * k);
    this.sy = this.h / (p.height * r * k);
    this.mx = 0.5 + (this.i % 2 ? 1 : -1) * C.slide * (1 - 2 * u);
    this.flash = this.playing ? C.flash * Math.max(0, 1 - this.t / C.flashS) : 0;
  }
}

export class Peek extends Mesh {
  private readonly cuts: Cuts;
  private readonly uv: Float32Array;
  constructor(w: number, h: number) {
    const x = w / 2, y = h / 2, geometry = new MeshGeometry({ positions: new Float32Array([-x, -y, x, -y, x, y, -x, y]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
    const cuts = new Cuts(w, h);
    super({ geometry, texture: cuts.pics[0], label: "peek" });
    this.cuts = cuts;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
    this.step(0);
  }
  /** the flash of the last cut, 0..1 */
  get flash(): number {
    return this.cuts.flash;
  }
  play(): void {
    this.cuts.play();
  }
  stop(): void {
    this.cuts.stop();
  }
  step(dt: number): void {
    const c = this.cuts, uv = this.uv;
    c.step(dt);
    if (this.texture !== c.pics[c.i]) this.texture = c.pics[c.i];
    const l = c.mx - c.sx / 2, r = c.mx + c.sx / 2, a = (1 - c.sy) / 2, b = (1 + c.sy) / 2;
    uv[0] = l; uv[1] = a; uv[2] = r; uv[3] = a;
    uv[4] = r; uv[4 + 1] = b; uv[4 + 2] = l; uv[4 + 3] = b;
    this.geometry.getBuffer("aUV").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}
