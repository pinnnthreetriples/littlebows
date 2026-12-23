// The time as a line of light in the groove of the window's rim: whole at first, it goes out clockwise from the top, a spark at its end.
// While the pictures run a comet runs round it. Its pieces are ribbons made once; a frame only moves their corners.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mixTint, TAU } from "../../../fx/curves";
import { bake, middle, whiteLight } from "../parts";
import type { Pose } from "./pose";

const L = videoLook.gate.line, N = L.points;

/** the groove's middle line, clockwise from the top, evenly: x, y and the way out of the window */
const path = ((): Float32Array => {
  const flat = L.half - L.corner, arc = (L.corner * TAU) / 4, side = 2 * flat + arc, all = 4 * side, out = new Float32Array((N + 1) * 4); // not-look: a square has four sides; four numbers a point
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * all + flat, k = Math.floor(s / side), on = s - k * side, a = Math.max(0, on - 2 * flat) / L.corner; // not-look: from the middle of the side
    // on the upper side, then turned to its own
    const x = on < 2 * flat ? on - flat : flat + Math.sin(a) * L.corner, y = on < 2 * flat ? -L.half : -flat - Math.cos(a) * L.corner; // not-look: as above
    const c = Math.round(Math.cos((k * TAU) / 4)), n = Math.round(Math.sin((k * TAU) / 4)), nx = Math.sin(a), ny = -Math.cos(a); // not-look: quarters
    out.set([x * c - y * n, x * n + y * c, nx * c - ny * n, nx * n + ny * c], i * 4); // not-look: as above
  }
  return out;
})();
/** the point last asked for */
const spot = { x: 0, y: 0, nx: 0, ny: 0 };
function find(share: number): void {
  const s = (share - Math.floor(share)) * N, i = Math.floor(s) * 4, u = s - Math.floor(s); // not-look: four numbers a point
  spot.x = lerp(path[i], path[i + 4], u);
  spot.y = lerp(path[i + 1], path[i + 5], u); // not-look: as above
  spot.nx = lerp(path[i + 2], path[i + 6], u); // not-look: as above
  spot.ny = lerp(path[i + 3], path[i + 7], u); // not-look: as above
}

/** light across the ribbon; `along`: it also grows from nothing to its head */
const light = (key: string, along: boolean): Texture => bake(key, 64, 64, (c) => { // not-look: a small picture to be stretched
  const across = c.createLinearGradient(0, 0, 0, 64); // not-look: as above
  for (const [o, color] of L.stops) across.addColorStop(o, color);
  c.fillStyle = across;
  c.fillRect(0, 0, 64, 64); // not-look: all of it
  if (!along) return;
  const g = c.createLinearGradient(0, 0, 64, 0); // not-look: as above
  g.addColorStop(0, "rgba(255,255,255,0)"); // not-look: a mask, from nothing
  g.addColorStop(1, "rgba(255,255,255,1)"); // not-look: to all
  c.globalCompositeOperation = "destination-in";
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64); // not-look: all of it
}, 1); // not-look: a unit left off the picture's clear edge

class Ribbon extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor(t: Texture, private readonly n: number, private readonly wide: number) {
    const uv = new Float32Array((n + 1) * 4), idx = new Uint32Array(n * 6); // not-look: two corners a point, two triangles a piece
    for (let i = 0; i <= n; i++) uv.set([i / n, 0, i / n, 1], i * 4); // not-look: as above
    for (let i = 0; i < n; i++) idx.set([2 * i, 2 * i + 2, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 1], i * 6); // not-look: as above
    const geometry = new MeshGeometry({ positions: new Float32Array(uv.length), uvs: uv, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "ribbon" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.blendMode = "add";
  }
  /** from one share of the way round to another */
  lay(p: Pose, from: number, to: number): void {
    const { pos, n } = this, w = this.wide / 2;
    for (let i = 0, o = 0; i <= n; i++) {
      find(lerp(from, to, i / n));
      p.put(spot.x + spot.nx * w, spot.y + spot.ny * w);
      pos[o++] = p.px;
      pos[o++] = p.py;
      p.put(spot.x - spot.nx * w, spot.y - spot.ny * w);
      pos[o++] = p.px;
      pos[o++] = p.py;
    }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

export class RimLight extends Container {
  private readonly halo = new Ribbon(light("rl:fmLine", false), N, L.halo);
  private readonly core = new Ribbon(light("rl:fmLine", false), N, L.core);
  private readonly comet = new Ribbon(light("rl:fmComet", true), Math.ceil(N * L.comet.long), L.comet.wide);
  private readonly spark: Sprite = middle(whiteLight());
  constructor() {
    super({ label: "rimLight" });
    this.spark.blendMode = "add";
    this.addChild(this.halo, this.core, this.comet, this.spark);
    this.eventMode = "none";
  }
  /** `left`: the share of the time left; `heat`: 0 calm .. 1 the last second; `a`: its strength; `run`: how much of the light is the comet's, `clock` its time */
  show(p: Pose, left: number, heat: number, beat: number, a: number, run = 0, clock = 0): void {
    const C = L.comet, tint = heat < 0.5 ? mixTint(L.calm, L.warm, heat * 2) : mixTint(L.warm, L.hot, heat * 2 - 1), flat = Math.abs(Math.cos(p.ry)), lit = a * lerp(1, C.dim, run); // not-look: halves
    this.halo.visible = this.core.visible = lit > 0 && left > 0;
    this.comet.visible = a * run > 0;
    this.spark.visible = this.core.visible && left < 1;
    if (this.core.visible) {
      this.halo.lay(p, 1 - left, 1);
      this.core.lay(p, 1 - left, 1);
      this.halo.tint = tint;
      this.core.tint = mixTint(L.white, tint, heat * L.dye);
      // on its edge the sides would lie one on another
      this.halo.alpha = L.haloA * lit * flat * (1 + beat) * 0.5; // not-look: half without the beat
      this.core.alpha = lit;
    }
    if (this.comet.visible) {
      const head = clock * C.hz;
      this.comet.lay(p, head - C.long, head);
      this.comet.alpha = a * run;
    }
    if (!this.spark.visible) return;
    this.place(p, 1 - left);
    this.spark.position.set(p.px, p.py);
    this.spark.scale.set(L.spark * p.ps * (1 + L.beat * beat));
    this.spark.tint = tint;
    this.spark.alpha = lit * clamp01((1 - left) / L.sparkIn);
  }
  /** a place of the rim, a share of the way round it: into the pose's `px`, `py` */
  place(p: Pose, share: number): void {
    find(share);
    p.put(spot.x, spot.y);
  }
}
