// The projector's window the film stops in: a gold rim with lamps, the lamp's shade over the picture, the colour of the choice that floods
// it, the clapper or the key stamped on it. The lamps are the time: they go out one by one round the rim.
import { Container, Mesh, MeshGeometry, type Sprite, Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { clamp01, lerp, mixTint, outBack, outCubic, TAU } from "../../../fx/curves";
import { bake, middle, part, spr, whiteLight } from "../parts";
import type { Pose } from "./pose";

const G = videoLook.gate, L = G.lamps, S = G.stamp, N = videoLook.colors, T = videoLook.strip;

/** a flat picture that turns with the window */
class Slab extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor(t: Texture, private readonly w: number, private readonly h: number) {
    const n = G.grid, row = n + 1, pos = new Float32Array(row * row * 2), uv = new Float32Array(row * row * 2), idx = new Uint32Array(n * n * 6); // not-look: two triangles a cell
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) uv.set([i / n, j / n], 2 * (j * row + i));
    for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o += 6) { // not-look: as above
      const a = j * row + i;
      idx.set([a, a + 1, a + row + 1, a, a + row + 1, a + row], o);
    }
    const geometry = new MeshGeometry({ positions: pos, uvs: uv, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: t, label: "slab" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.eventMode = "none";
  }
  lay(p: Pose, k = 1): void {
    const { pos } = this, n = G.grid;
    for (let j = 0, o = 0; j <= n; j++) for (let i = 0; i <= n; i++, o += 2) {
      p.put((i / n - 0.5) * this.w * k, (j / n - 0.5) * this.h * k);
      pos[o] = p.px;
      pos[o + 1] = p.py;
    }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

/** a light or a dark that goes from the picture's middle to its corners */
const round = (key: string, L: { from: number; to: number; stops: readonly (readonly [number, string])[] }): Texture => bake(key, 128, 128, (c) => { // not-look: a small picture to be stretched
  const g = c.createRadialGradient(64, 64, 64 * L.from, 64, 64, 64 * L.to); // not-look: its middle
  for (const [o, color] of L.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128); // not-look: all of it
}, 1); // not-look: a unit left off the picture's clear edge

export class Window extends Container {
  private readonly dark = new Slab(round("rl:fmShade", G.shade), T.w - 2 * T.col, T.frame);
  private readonly flood = new Slab(round("rl:fmFlood", G.flood), T.w, T.frame);
  private readonly rim = new Slab(part("rl_fm_gate"), G.w, G.w);
  private readonly lines: Sprite[];
  private readonly halos: Sprite[];
  private readonly lit: Sprite[];
  private readonly beam = middle(whiteLight(), 0, 0, G.beam.k);
  private readonly stamps: Record<-1 | 1, Sprite>;
  constructor() {
    super({ label: "window" });
    this.lines = Array.from({ length: G.scratch.n }, () => {
      const s = middle(Texture.WHITE);
      s.setSize(G.scratch.w, T.frame);
      return s;
    });
    this.halos = L.at.map(() => middle(whiteLight(), 0, 0, L.halo));
    this.lit = L.at.map(() => middle(whiteLight(), 0, 0, L.k));
    this.beam.tint = G.beam.color;
    for (const s of [this.beam, ...this.halos, ...this.lit]) s.blendMode = "add";
    this.stamps = { [-1]: spr("rl_fm_clap"), 1: spr("rl_fm_key") } as Record<-1 | 1, Sprite>;
    this.addChild(this.dark, ...this.lines, this.flood, this.stamps[-1], this.stamps[1], this.rim, this.beam, ...this.halos, ...this.lit);
    this.eventMode = "none";
  }
  /** `glass`: the picture stands in it (its shade and scratches are seen); `rim`: how much bigger than its place the rim is, its strength */
  lay(p: Pose, glass: number, rimK: number, rimA: number, t: number): void {
    this.dark.alpha = glass;
    this.dark.visible = glass > 0;
    this.rim.alpha = rimA;
    this.rim.visible = rimA > 0;
    this.dark.lay(p);
    this.flood.lay(p);
    this.rim.lay(p, rimK);
    // the scratches jump to new places a few times a second, the lamp's light with them
    const C = G.scratch, step = Math.floor(t * C.hz);
    p.put(0, 0);
    this.beam.visible = glass > 0;
    this.beam.position.set(p.px, p.py);
    this.beam.scale.set(G.beam.k * p.ps * Math.abs(Math.cos(p.ry)), G.beam.k * p.ps);
    this.beam.alpha = glass * (G.beam.a + G.beam.jump * Math.sin(step * C.seed));
    for (let i = 0; i < this.lines.length; i++) {
      const s = this.lines[i], r = Math.sin((step + 1) * (i + 1) * C.seed) * C.seed * TAU, q = r - Math.floor(r); // not-look: a number that looks random, 0..1
      s.visible = glass > 0 && q < C.often;
      if (!s.visible) continue;
      p.put((q / C.often - 0.5) * (T.w - 2 * T.col - 2 * T.lap), 0);
      s.position.set(p.px, p.py);
      s.rotation = p.rz;
      s.alpha = C.a * glass;
    }
  }
  /** `left`: the share of the time left; `on`: how many of the lamps have been lit, 0..1; `heat`: 0 calm .. 1 the last second */
  lamps(p: Pose, left: number, on: number, heat: number, beat: number, a: number): void {
    const all = L.at.length, flat = Math.abs(Math.cos(p.ry)), tint = heat < 0.5 ? mixTint(L.calm, L.warm, heat * 2) : mixTint(L.warm, L.hot, heat * 2 - 1); // not-look: halves
    for (let i = 0; i < all; i++) {
      const [x, y] = L.at[i], h = this.halos[i], s = this.lit[i], out = clamp01((left * all - i) / L.soft), k = Math.min(out, clamp01((on * all - i) / L.soft)) * a;
      h.visible = s.visible = k > 0;
      if (k <= 0) continue;
      p.put(x * G.w, y * G.w);
      h.position.set(p.px, p.py);
      s.position.set(p.px, p.py);
      const last = i > left * all - 2 ? L.spark : 1; // not-look: the one that is about to go out
      h.scale.set(L.halo * p.ps * last * (1 + L.beat * beat));
      s.scale.set(L.k * p.ps);
      h.tint = tint;
      // on its edge the lamps would lie one on another
      h.alpha = L.haloA * k * flat * (1 + beat) * 0.5; // not-look: half without the beat
      s.alpha = k;
    }
  }
  /** the choice the finger leads it to: `side`, how far 0..1, `ding`: 1 falling to 0 since it was led far enough */
  choice(p: Pose, side: -1 | 0 | 1, near: number, ding: number): void {
    this.flood.visible = side !== 0 && near > 0;
    this.flood.tint = side < 0 ? N.keep : N.sell;
    this.flood.alpha = G.flood.a * near;
    for (const d of [-1, 1] as const) { // frame-ok: two sides, a constant list
      const s = this.stamps[d], u = d === side ? clamp01((near - S.from) / (1 - S.from)) : 0;
      s.visible = u > 0;
      if (!s.visible) continue;
      s.alpha = clamp01(u * 2);
      this.print(p, d, lerp(S.big, 1, outCubic(u)) * (1 + S.ding * ding));
    }
  }
  /** a stamp lies in the window's plane: it grows narrow with it as it turns */
  private print(p: Pose, side: -1 | 1, k: number): void {
    const s = this.stamps[side], tilt = side < 0 ? S.clapTilt : S.keyTilt, w = Math.abs(Math.cos(p.ry)), c = Math.cos(tilt), n = Math.sin(tilt), size = (side < 0 ? S.clap : S.key) * k;
    p.put(0, 0);
    s.position.set(p.px, p.py);
    s.rotation = p.rz;
    s.skew.set(Math.atan2(-w * n, c), Math.atan2(n, w * c));
    s.scale.set(size * p.ps * Math.hypot(w * c, n), size * p.ps * Math.hypot(w * n, c));
  }
  /** all of it goes one colour (it turns into gold) */
  dye(color: number, a: number): void {
    this.flood.visible = a > 0;
    this.flood.tint = color;
    this.flood.alpha = a;
  }
  /** the stamp stands alone in the window, `k` of its size */
  stamp(p: Pose, side: -1 | 1, u: number, a: number): void {
    const s = this.stamps[side];
    this.stamps[side < 0 ? 1 : -1].visible = false;
    s.visible = a > 0;
    s.alpha = a;
    this.print(p, side, outBack(u));
  }
  calm(): void {
    this.stamps[-1].visible = this.stamps[1].visible = this.flood.visible = false;
  }
}
