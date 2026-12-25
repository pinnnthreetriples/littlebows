// The rim of the watch of «Тапай, заводи»: a painted quarter of its rope and band with one ruby, laid round four times. It is wound like a clock: every tap turns it one click on, past its place and back, and as
// the watch runs down it turns back with it.
import { Mesh, MeshGeometry } from "pixi.js";
import { watchLook } from "../../design/parts/reelsWatch";
import { approach, TAU } from "../../fx/curves";
import { part } from "./parts";

const R = watchLook.shell, QUARTERS = 4;
/** two triangles between one spoke of it and the next */
const QUAD = [0, 1, 2, 1, 3, 2] as const; // not-look: corners

function laid(): MeshGeometry {
  const n = R.segs, one = n + 1, pos = new Float32Array(QUARTERS * one * 4), uvs = new Float32Array(pos.length), idx = new Uint32Array(QUARTERS * n * QUAD.length); // not-look: two points of two numbers each
  for (let q = 0; q < QUARTERS; q++) {
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = ((q + u - R.ruby) / QUARTERS) * TAU - TAU / 4, at = q * one + i, c = Math.cos(a), s = Math.sin(a);
      pos.set([c * R.r[1], s * R.r[1], c * R.r[0], s * R.r[0]], at * 4);
      uvs.set([R.clear + u * (1 - 2 * R.clear), 0, R.clear + u * (1 - 2 * R.clear), 1], at * 4);
      if (i < n) idx.set(QUAD.map((k) => k + at * 2), (q * n + i) * QUAD.length);
    }
  }
  const g = new MeshGeometry({ positions: pos, uvs, indices: idx });
  // with the other pictures of its sheet in one draw call, though it has more corners than are taken in by themselves
  g.batchMode = "batch";
  return g;
}

export class Rim extends Mesh<MeshGeometry> {
  private v = 0;
  /** where the winding has turned it to; what it has turned on its own, and how fast it does */
  private at = 0;
  private free = 0;
  private freeV = 0;
  constructor() {
    super({ geometry: laid(), texture: part("rl_wa_rope") });
    this.label = "windRim";
  }
  fresh(): void {
    this.v = this.at = this.free = this.freeV = this.rotation = 0;
  }
  /** `clicks`: how many taps it is wound by; `loose`: it spins as it likes */
  step(dt: number, clicks: number, loose: boolean): void {
    const S = R.spring, h = Math.min(dt, 0.02); // not-look: a long frame does not throw the spring
    this.v += ((clicks * R.click - this.at) * S.stiff - this.v * S.damp) * h;
    this.at += this.v * h;
    this.freeV = approach(this.freeV, loose ? R.loose : 0, R.loosen, dt);
    this.free += this.freeV * dt;
    this.rotation = this.at + this.free;
  }
}
