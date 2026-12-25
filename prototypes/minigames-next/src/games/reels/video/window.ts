// The window: the film window of every preview (ui/pixi/peekFilm.ts: its strips, rim and ▶), turned in space, the lamp that shines through its pictures, a shade and a glint on its glass, the colour of the choice that floods it,
// the clapper or the key on it. The time is a line of light round it (rimLight.ts).
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { peekLook } from "../../../design/parts/peek";
import { videoLook } from "../../../design/parts/reelsVideo";
import { bell, clamp01, lerp, mixTint, outCubic, smooth } from "../../../fx/curves";
import { filmParts, filmPhase } from "../../../ui/pixi/peekFilm";
import { bake, part, spr } from "../parts";
import { light } from "../win/lights";
import type { Pose } from "./pose";
import { RimLight } from "./rimLight";
import type { Strip } from "./strip";

const F = peekLook.film, G = videoLook.gate, S = G.stamp, N = videoLook.colors, T = videoLook.strip, LAMP = G.lamp;

/** a flat picture that turns with the window */
class Slab extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  /** `cut`: the share of the picture that is seen, from its middle */
  constructor(t: Texture, private readonly w: number, private readonly h: number, private readonly atX = 0, private readonly atY = 0, cut = 1) {
    const n = G.grid, row = n + 1, pos = new Float32Array(row * row * 2), uv = new Float32Array(row * row * 2), idx = new Uint32Array(n * n * 6); // not-look: two triangles a cell
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) uv.set([0.5 + (i / n - 0.5) * cut, 0.5 + (j / n - 0.5) * cut], 2 * (j * row + i)); // not-look: from the middle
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
  /** its light is painted so that it adds itself to the pictures in their own draw call */
  private readonly lamp = [LAMP.wide, LAMP.heart].map((L) => new Slab(light("soft"), 2 * T.open, 2 * T.open, 0, 0, L.cut));
  private readonly dark = new Slab(round("rl:fmShade", G.shade), 2 * T.open, 2 * T.open);
  private readonly glint = new Slab(band(), G.glint.w, 2 * T.open);
  private readonly flood = new Slab(round("rl:fmFlood", G.flood), 2 * T.open, 2 * T.open);
  private readonly film = filmParts(G.size / G.px);
  /** the film's two strips, the rim over them, the ▶ on its corner */
  private readonly strips = [-1, 1].map((d) => new Slab(this.film.strips[0], this.film.w * G.px, this.film.h * G.px, (d * (this.film.h - this.film.w) * G.px) / 2));
  private readonly rim = this.film.rim.map((q) => new Slab(q.t, q.w * G.px, q.h * G.px, q.x * G.px, q.y * G.px));
  private readonly play: Slab;
  /** the pictures that have gone by: the strips run with them */
  run = 0;
  readonly light = new RimLight();
  private readonly stamps: Record<-1 | 1, Sprite>;
  /** how dark the pictures are, 0..1: so much of the lamp they need */
  dim = 1;
  /** `echo`: the pictures once more as light */
  constructor(private readonly echo: Strip) {
    super({ label: "window" });
    this.stamps = { [-1]: spr("rl_fm_video"), 1: spr("rl_fm_key") } as Record<-1 | 1, Sprite>;
    const p = part("pc_play"), w = G.size * F.play.k;
    this.play = new Slab(p, w, (w * p.orig.height) / p.orig.width, G.size * F.play.at.x, G.size * F.play.at.y);
    this.addChild(...this.lamp, this.dark, this.glint, this.flood, ...this.strips, ...this.rim, this.play, this.stamps[-1], this.stamps[1], echo, this.light);
    this.eventMode = "none";
  }
  /** the lamp behind the pictures: `heat` 0 calm .. 1 the last moment, `beat` 0..1 */
  private shine(p: Pose, a: number, heat: number, beat: number): void {
    for (let i = 0; i < this.lamp.length; i++) {
      const s = this.lamp[i], L = i ? LAMP.heart : LAMP.wide;
      s.visible = a > 0;
      if (!s.visible) continue;
      s.lay(p);
      s.tint = mixTint(L.tint, LAMP.hot, heat * LAMP.hotA);
      s.alpha = a * L.a * lerp(LAMP.least, 1, this.dim) * (1 + heat * beat * LAMP.hotA);
    }
  }
  /** `a`: its strength; `glint`: how far the glint has crossed the glass, 0..1; `heat`, `beat`: how the last seconds burn in it */
  lay(p: Pose, a: number, glint = 0, heat = 0, beat = 0): void {
    this.shine(p, a, heat, beat);
    this.dark.alpha = this.play.alpha = a;
    this.dark.visible = this.play.visible = this.echo.visible = a > 0;
    const holes = this.film.strips[filmPhase(this.run)];
    for (const s of this.strips) {
      s.alpha = a;
      s.visible = a > 0;
      if (s.texture !== holes) s.texture = holes;
      s.lay(p);
    }
    for (const s of this.rim) {
      s.alpha = a;
      s.visible = a > 0;
      s.lay(p);
    }
    this.play.lay(p);
    this.glint.visible = a > 0 && glint > 0 && glint < 1;
    this.dark.lay(p);
    this.flood.lay(p);
    if (!this.glint.visible) return;
    this.glint.alpha = G.glint.a * bell(glint);
    this.glint.lay(p, lerp(-1, 1, smooth(0, 1, glint)) * (T.open - G.glint.w), G.glint.lean);
  }
  /** the choice the finger leads it to: `side`, how far 0..1, `ding`: a swell when it has been led far enough; `a`: its strength; `own`: its colour is dyed here, else by who calls */
  choice(p: Pose, side: -1 | 0 | 1, near: number, ding: number, a = 1, own = true): void {
    if (own) this.dye(N.glass, side ? G.flood.a * near * a : 0);
    this.echo.alpha = T.echo * this.dim * a * (1 - T.echoLess * near);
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
    this.echo.alpha = T.echo * this.dim;
  }
}
