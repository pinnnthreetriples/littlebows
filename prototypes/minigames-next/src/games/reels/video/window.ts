// The little window: a gold frame in the manner of the reels' arch and console, with lamps round it, a shade and a glint on its glass, the
// colour of the choice that floods it, the clapper or the key on it. The lamps are the time: they go out one by one round the frame.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { videoLook } from "../../../design/parts/reelsVideo";
import { bell, clamp01, flash, lerp, mixTint, outCubic, smooth } from "../../../fx/curves";
import { bake, middle, part, spr, whiteLight } from "../parts";
import type { Pose } from "./pose";

const G = videoLook.gate, L = G.lamps, S = G.stamp, N = videoLook.colors, T = videoLook.strip;

/** a flat picture that turns with the window */
class Slab extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor(t: Texture, private readonly w: number, private readonly h: number, private readonly atX = 0, private readonly atY = 0) {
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
  /** `x`: how far it is moved in the window's plane; `lean`: how far its upper edge is moved past the lower one */
  lay(p: Pose, x = 0, lean = 0): void {
    const { pos } = this, n = G.grid;
    for (let j = 0, o = 0; j <= n; j++) for (let i = 0; i <= n; i++, o += 2) {
      p.put(this.atX + x + (i / n - 0.5) * this.w + lean * (0.5 - j / n), this.atY + (j / n - 0.5) * this.h);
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

/** the glint that crosses the glass: a soft light band */
const band = (): Texture => bake("rl:fmGlint", 64, 64, (c) => { // not-look: a small picture to be stretched
  const g = c.createLinearGradient(0, 0, 64, 0); // not-look: as above
  for (const [o, color] of G.glint.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64); // not-look: all of it
}, 1); // not-look: a unit left off the picture's clear edge

export class Window extends Container {
  private readonly dark = new Slab(round("rl:fmShade", G.shade), 2 * T.open, 2 * T.open);
  private readonly glint = new Slab(band(), G.glint.w, 2 * T.open);
  private readonly flood = new Slab(round("rl:fmFlood", G.flood), 2 * T.open, 2 * T.open);
  private readonly rim = new Slab(part("rl_fm_frame"), G.art.w, G.art.h, G.art.x, G.art.y);
  private readonly halos: Sprite[];
  private readonly lit: Sprite[];
  private readonly stamps: Record<-1 | 1, Sprite>;
  constructor() {
    super({ label: "window" });
    this.halos = L.at.map(() => middle(whiteLight(), 0, 0, L.halo));
    this.lit = L.at.map(() => middle(whiteLight(), 0, 0, L.k));
    for (const s of [...this.halos, ...this.lit]) s.blendMode = "add";
    this.stamps = { [-1]: spr("rl_fm_clap"), 1: spr("rl_fm_key") } as Record<-1 | 1, Sprite>;
    this.addChild(this.dark, this.glint, this.flood, this.stamps[-1], this.stamps[1], this.rim, ...this.halos, ...this.lit);
    this.eventMode = "none";
  }
  /** `a`: its strength; `glint`: how far the glint has crossed the glass, 0..1 */
  lay(p: Pose, a: number, glint = 0): void {
    this.dark.alpha = this.rim.alpha = a;
    this.dark.visible = this.rim.visible = a > 0;
    this.glint.visible = a > 0 && glint > 0 && glint < 1;
    this.dark.lay(p);
    this.flood.lay(p);
    this.rim.lay(p);
    if (!this.glint.visible) return;
    this.glint.alpha = G.glint.a * bell(glint);
    this.glint.lay(p, lerp(-1, 1, smooth(0, 1, glint)) * (T.open - G.glint.w), G.glint.lean);
  }
  /** `left`: the share of the time left; `on`: how many of the lamps have been lit, 0..1; `heat`: 0 calm .. 1 the last second;
   *  `run`: how much of a light runs round them, 0..1, `clock` its time */
  lamps(p: Pose, left: number, on: number, heat: number, beat: number, a: number, run = 0, clock = 0): void {
    const Q = L.chase, all = L.at.length, flat = Math.abs(Math.cos(p.ry)), tint = heat < 0.5 ? mixTint(L.calm, L.warm, heat * 2) : mixTint(L.warm, L.hot, heat * 2 - 1); // not-look: halves
    for (let i = 0; i < all; i++) {
      const [x, y] = L.at[i], h = this.halos[i], s = this.lit[i], out = clamp01((left * all - i) / L.soft), k = Math.min(out, clamp01((on * all - i) / L.soft)) * a * lerp(1, lerp(Q.dim, 1, flash(clock * Q.hz - i * Q.step, Q.pow)), run);
      h.visible = s.visible = k > 0;
      if (k <= 0) continue;
      p.put(x, y);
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
  /** the choice the finger leads it to: `side`, how far 0..1, `ding`: a swell when it has been led far enough; `a`: its strength */
  choice(p: Pose, side: -1 | 0 | 1, near: number, ding: number, a = 1): void {
    this.dye(side < 0 ? N.keep : N.sell, side ? G.flood.a * near * a : 0);
    for (const d of [-1, 1] as const) { // frame-ok: two sides, a constant list
      const s = this.stamps[d], u = d === side ? clamp01((near - S.from) / (1 - S.from)) : 0;
      s.visible = u * a > 0;
      if (!s.visible) continue;
      s.alpha = smooth(0, 1, u) * a;
      this.print(p, d, lerp(S.small, 1, outCubic(u)) * (1 + S.ding * ding));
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
  calm(): void {
    this.stamps[-1].visible = this.stamps[1].visible = this.flood.visible = false;
  }
}
