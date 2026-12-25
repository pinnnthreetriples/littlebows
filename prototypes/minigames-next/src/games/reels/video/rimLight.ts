// The time as a line of light on the rim of the film window: whole at first, it goes out clockwise from the top, a spark at its end. While the pictures run a comet
// runs round it. Its pieces are ribbons made once; a frame only moves their corners.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { peekLook } from "../../../design/parts/peek";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mixTint } from "../../../fx/curves";
import { bake, middle, whiteLight } from "../parts";
import type { Pose } from "./pose";

const G = videoLook.gate, L = G.line, F = peekLook.film, N = L.points, FOUR = 4; // not-look: numbers a point
/** the middle of the rim: half its side, the turn of its corner */
const HALF = (G.size * (1 - F.rimK)) / 2, TURN = G.size * (F.rK - F.rimK / 2);

/** the rim's middle line, clockwise from the top, evenly: x, y, the way out of the window */
const path = ((): Float32Array => {
  const flat = HALF - TURN, bend = (TURN * Math.PI) / 2, side = 2 * flat + bend, out = new Float32Array((N + 1) * FOUR);
  for (let i = 0; i <= N; i++) {
    // from the middle of a side to the middle of the next one, then the same a quarter round
    const s = (i / N) * 4 * side, q = Math.floor(s / side), d = s - q * side, a = d <= flat ? 0 : Math.min(1, (d - flat) / bend) * (Math.PI / 2); // not-look: a square's four sides
    const n = Math.sin(a), c = Math.cos(a), x = d <= flat ? d : d < flat + bend ? flat + TURN * n : HALF, y = d <= flat ? -HALF : d < flat + bend ? -flat - TURN * c : d - side;
    const t = (q * Math.PI) / 2, ct = Math.round(Math.cos(t)), st = Math.round(Math.sin(t));
    out.set([x * ct - y * st, x * st + y * ct, n * ct + c * st, n * st - c * ct], i * FOUR);
  }
  return out;
})();
/** the point last asked for */
const spot = { x: 0, y: 0, nx: 0, ny: 0 };
function find(share: number): void {
  const s = (share - Math.floor(share)) * N, i = Math.floor(s) * FOUR, u = s - Math.floor(s);
  spot.x = lerp(path[i], path[i + FOUR], u);
  spot.y = lerp(path[i + 1], path[i + FOUR + 1], u);
  spot.nx = lerp(path[i + 2], path[i + FOUR + 2], u);
  spot.ny = lerp(path[i + 3], path[i + FOUR + 3], u);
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
      const wx = spot.nx * w, wy = spot.ny * w;
      p.put(spot.x + wx, spot.y + wy);
      pos[o++] = p.px;
      pos[o++] = p.py;
      p.put(spot.x - wx, spot.y - wy);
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
