// The time as a line of light in the enamel of the window's frame: whole at first, it goes out clockwise from the top, a spark at its end. It runs under
// the scrolls and the rubies: each ruby burns while its share of the time lasts, and flares as the spark goes through it. While the pictures run a comet
// runs round it. Its pieces are ribbons made once; a frame only moves their corners.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mixTint } from "../../../fx/curves";
import { bake, middle, whiteLight } from "../parts";
import type { Pose } from "./pose";

const L = videoLook.gate.line, G = L.gem, N = L.points, FIVE = 5, SHARE = L.x / (4 * (L.x + L.y)); // not-look: numbers a point; the way to the first ruby, a share

/** the enamel's middle line, clockwise from the top, evenly: x, y, the way out of the window, how much of the line is seen there */
const path = ((): Float32Array => {
  const all = 4 * (L.x + L.y), out = new Float32Array((N + 1) * FIVE); // not-look: a rectangle's way round
  for (let i = 0; i <= N; i++) {
    let s = (i / N) * all, x = 0, y = 0, nx = 0, ny = 0;
    if (s <= L.x) (x = s), (y = -L.y), (ny = -1);
    else if ((s -= L.x) <= 2 * L.y) (x = L.x), (y = s - L.y), (nx = 1);
    else if ((s -= 2 * L.y) <= 2 * L.x) (x = L.x - s), (y = L.y), (ny = 1);
    else if ((s -= 2 * L.x) <= 2 * L.y) (x = -L.x), (y = L.y - s), (nx = -1);
    else (x = s - 2 * L.y - L.x), (y = -L.y), (ny = -1);
    const gem = clamp01((Math.hypot(Math.abs(x) - G.x, Math.abs(y) - G.y) - G.r) / G.soft), scroll = ny ? clamp01((Math.abs(x) - L.scroll.x) / L.scroll.soft) : 1;
    out.set([x, y, nx, ny, gem * scroll], i * FIVE);
  }
  return out;
})();
/** the point last asked for */
const spot = { x: 0, y: 0, nx: 0, ny: 0, seen: 0 };
function find(share: number): void {
  const s = (share - Math.floor(share)) * N, i = Math.floor(s) * FIVE, u = s - Math.floor(s);
  spot.x = lerp(path[i], path[i + FIVE], u);
  spot.y = lerp(path[i + 1], path[i + FIVE + 1], u);
  spot.nx = lerp(path[i + 2], path[i + FIVE + 2], u);
  spot.ny = lerp(path[i + 3], path[i + FIVE + 3], u);
  spot.seen = lerp(path[i + 4], path[i + FIVE + 4], u); // not-look: the fifth number
}
/** the rubies: which way from the middle, the share of the way round each stands at */
const GEMS = [[1, -1, SHARE], [1, 1, 0.5 - SHARE], [-1, 1, 0.5 + SHARE], [-1, -1, 1 - SHARE]] as const; // not-look: halves of the way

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
      const wx = spot.nx * w * spot.seen, wy = spot.ny * w * spot.seen;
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
  private readonly gems = GEMS.map(() => middle(whiteLight()));
  constructor() {
    super({ label: "rimLight" });
    for (const s of this.gems) {
      s.blendMode = "add";
      s.tint = G.tint;
    }
    this.spark.blendMode = "add";
    this.addChild(...this.gems, this.halo, this.core, this.comet, this.spark);
    this.eventMode = "none";
  }
  /** `left`: the share of the time left; `heat`: 0 calm .. 1 the last second; `a`: its strength; `run`: how much of the light is the comet's, `clock` its time */
  show(p: Pose, left: number, heat: number, beat: number, a: number, run = 0, clock = 0): void {
    const C = L.comet, tint = heat < 0.5 ? mixTint(L.calm, L.warm, heat * 2) : mixTint(L.warm, L.hot, heat * 2 - 1), flat = Math.abs(Math.cos(p.ry)), lit = a * lerp(1, C.dim, run); // not-look: halves
    this.halo.visible = this.core.visible = lit > 0 && left > 0;
    this.comet.visible = a * run > 0;
    this.spark.visible = this.core.visible && left < 1;
    this.burn(p, left, beat, a * flat, run > 0 ? clock * C.hz : -1);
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
  /** each ruby burns while the line stands beside it; what runs by, the spark or the comet makes it flare (`head`: the comet's way; under 0 there is none) */
  private burn(p: Pose, left: number, beat: number, a: number, head: number): void {
    for (let i = 0; i < GEMS.length; i++) {
      const s = this.gems[i], [x, y, at] = GEMS[i], gone = head < 0 ? 1 - left : head, d = Math.abs(gone - Math.floor(gone) - at), near = left < 1 || head >= 0 ? clamp01(1 - Math.min(d, 1 - d) / G.wide) : 0;
      const lit = clamp01((at - (1 - left)) / G.wide + 1);
      s.alpha = a * Math.max(lit * (G.a + G.beat * beat), near);
      s.visible = s.alpha > 0;
      if (!s.visible) continue;
      p.put(x * G.x, y * G.y);
      s.position.set(p.px, p.py);
      s.scale.set(G.glow * p.ps * lerp(1, G.flash, near));
    }
  }
  /** a place of the rim, a share of the way round it: into the pose's `px`, `py` */
  place(p: Pose, share: number): void {
    find(share);
    p.put(spot.x, spot.y);
  }
}
