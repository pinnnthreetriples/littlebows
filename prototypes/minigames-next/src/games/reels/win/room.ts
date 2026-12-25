// A win lights the whole room: at the blow of all the winners a light of their colour and of gold opens out of the heart of the win over the field, violet
// behind it to the edges, rays that turn; it breathes while the sum counts and sinks when the show is over. Two wide lights and one mesh of rays,
// all of them in the one call of the symbols (lights.ts). A function of the time since the blow.
import { Container, Mesh, MeshGeometry, type Sprite, type Texture } from "pixi.js";
import { reelsLook, type Sym } from "../../../design/parts/reels";
import { winLook } from "../../../design/parts/reelsWin";
import { settings } from "../../../core/quality";
import { approach, clamp01, lerp, mixTint, outCubic, smooth, TAU } from "../../../fx/curves";
import { middle } from "../parts";
import { light } from "./lights";

const Q = winLook.room, Y = Q.rays, N = winLook.colors, HUES = winLook.hues, ACROSS = 3, SIX = 6, W = reelsLook.stage.w; // not-look: a ray's two edges and its middle; two triangles
/** a number 0..1 that belongs to a ray */
const own = (i: number, n: number): number => (i * 0.618 + n * 0.37) % 1; // not-look: far from its neighbours'

/** a colour of light deeper than it is: what is laid over a cloth of another colour turns pale */
export const deep = (c: number): number => {
  const ch = (sh: number): number => Math.round((((c >> sh) & 255) ** 2) / 255) << sh; // not-look: a colour's channel
  return mixTint(c, ch(16) | ch(8) | ch(0), Q.deep); // not-look: red, green, blue
};

/** A light as wide as it likes that ends where the field does: a wide screen's columns stand in no light of it, and what is not seen is not drawn. */
class Pane extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  constructor(texture: Texture) {
    const geometry = new MeshGeometry({ positions: new Float32Array(8), uvs: new Float32Array(8), indices: new Uint32Array([0, 1, 2, 2, 1, 3]) }); // not-look: four corners, two triangles
    geometry.batchMode = "batch";
    super({ geometry, texture, label: "winPane" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.uv = geometry.getBuffer("aUV").data as Float32Array;
  }
  /** `w` × `h` round its own middle, which lies at `x` of the field */
  lay(w: number, h: number, x: number): void {
    const { pos, uv } = this;
    for (let i = 0; i < 4; i++) { // not-look: its corners
      const right = i % 2, at = right ? Math.min(w / 2, W - x) : Math.max(-w / 2, -x), low = i > 1 ? 1 : 0;
      pos[2 * i] = at;
      pos[2 * i + 1] = (low - 0.5) * h;
      uv[2 * i] = at / w + 0.5;
      uv[2 * i + 1] = low;
    }
    this.geometry.getBuffer("aPosition").update();
    this.geometry.getBuffer("aUV").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

/** Rays out of one point, each a strip of a few pieces, so that it can grow, shrink and sway by itself. */
class Rays extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor() {
    const row = Y.steps + 1, pos = new Float32Array(Y.n * row * ACROSS * 2), uv = new Float32Array(pos.length), idx = new Uint32Array(Y.n * Y.steps * 2 * SIX);
    for (let i = 0, k = 0, m = 0; i < Y.n; i++)
      for (let j = 0; j < row; j++)
        for (let e = 0; e < ACROSS; e++) {
          const at = (i * row + j) * ACROSS + e;
          uv[m++] = e / 2;
          uv[m++] = j / Y.steps;
          if (j < Y.steps && e < 2) for (const o of [0, 1, ACROSS, ACROSS, 1, ACROSS + 1]) idx[k++] = at + o;
        }
    const geometry = new MeshGeometry({ positions: pos, uvs: uv, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: light("ray"), label: "winRays" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  /** `t`: s; `open`: how far they have come out, 0..1; `thin`: how much of their width they have; `x`: where on the field they start: they end at its sides; `from`: how far from there */
  turn(t: number, open: number, thin: number, x: number, from: number = Y.from): void {
    const { pos } = this, weak = settings().rays < Y.full;
    let k = 0;
    for (let i = 0; i < Y.n; i++) {
      const beat = 0.5 + 0.5 * Math.sin(t * Y.hz * (0.7 + own(i, 1)) + TAU * own(i, 2)), a = (TAU * (i + own(i, 3) * 0.7)) / Y.n + t * Y.turn + Y.sway * Math.sin(t * own(i, 4) + i); // not-look: no two alike
      const len = lerp(Y.len[0], Y.len[1], own(i, 5)) * (0.7 + 0.3 * beat) * open, w = lerp(Y.w[0], Y.w[1], own(i, 6)) * (weak && i % 2 ? 0 : thin) * (0.6 + 0.4 * beat), c = Math.cos(a), s = Math.sin(a); // not-look: as above
      for (let j = 0; j <= Y.steps; j++) {
        const v = j / Y.steps, d = from + len * v, half = w * (0.12 + v); // not-look: narrow at the heart
        for (let e = -1; e <= 1; e++) {
          // each edge of a ray goes back along it to the field's side by itself: cut square, its end was a slanting line over the last cells
          const px = c * d - s * half * e, over = Math.max(0, px - (W - x), -x - px), back = Math.min(d, over / Math.max(Math.abs(c), 1e-3)); // not-look: a ray that stands upright
          pos[k++] = Math.min(W - x, Math.max(-x, px - c * back));
          pos[k++] = s * (d - back) + c * half * e;
        }
      }
    }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

export class Room {
  /** on the drums, behind every symbol */
  readonly back = new Container({ label: "winRoom" });
  /** the ring that runs out over the field, for the layer of light over it */
  readonly wave: Sprite = middle(light("hoop"));
  private readonly wide = new Pane(light("soft"));
  private readonly heart = new Pane(light("warm"));
  private readonly rays = new Rays();
  private k = 0;
  /** s since the blow; how much of it is left; how quickly it goes, a s (0: it stays) */
  private t = Infinity;
  private left = 0;
  private going = 0;
  private x = 0;
  private y = 0;
  private toX = 0;
  private toY = 0;
  /** the won stars fly: it steps back; how far it has */
  private apart = false;
  private low = 0;
  /** the sum that runs has so much of it; how bright that one's blow is */
  private part = 1;
  private hot = 0;
  /** s since the last ring ran out of it */
  private ran = Infinity;
  /** gold light: it is a fire of its own colours, nearer to the winners (`winLook.gilt`) */
  private gilt = false;
  constructor() {
    this.back.addChild(this.wide, this.heart, this.rays);
    this.wave.blendMode = "add";
    this.still();
  }
  /** how much of it there is now, 0..1 */
  get level(): number {
    return this.t === Infinity ? 0 : this.left * clamp01(this.t / Q.openS);
  }
  still(): void {
    this.t = Infinity;
    this.left = 0;
    this.back.visible = this.wave.visible = false;
  }
  /** the eye is to follow something else: it sinks to a part of itself; or it is wanted again */
  aside(on: boolean): void {
    this.apart = on;
  }
  /** the sum on the field has `part` of it; `hot`: how bright its blow is now, 0..1 */
  with(part: number, hot: number, dt: number): void {
    this.part = hot > 0 ? 1 : approach(this.part, part, 1 / Q.goS, dt);
    this.hot = hot;
  }
  /** a ring runs out of it once more */
  ring(): void {
    if (this.t !== Infinity) this.ran = 0;
  }
  /** a great sum is lit by the fire whatever has won it: how much greater it is, 0: it is no such sum */
  private rich = 0;
  /** out of (x, y), in the light of the winners; `k`: how much of it; `rich`: it is a great sum, its fire so much greater; `soft`: without a blow */
  open(x: number, y: number, id: Sym, k: number, rich: number, soft = false): void {
    this.rich = rich;
    // the blow may hold the picture still: it is held in the light
    this.t = soft ? Q.s : Q.at;
    this.k = k;
    this.left = soft ? 0 : 1;
    this.going = soft ? -1 / Q.openS : 0;
    this.x = this.toX = x;
    this.y = this.toY = y;
    this.apart = false;
    this.low = 0;
    this.part = 1;
    this.hot = 0;
    this.ran = soft ? Infinity : this.t;
    this.dye(id);
    this.back.visible = true;
    this.step(0);
  }
  private dye(id: Sym): void {
    const { light: hue, heart, far, ring } = HUES[id];
    // the fire of a sum is gold through and through, a symbol's own takes its colour
    this.heart.tint = this.rich > 0 ? N.white : heart;
    this.wide.tint = far;
    this.gilt = this.rich > 0 || winLook.gilt.of.includes(id);
    this.heart.texture = light(this.gilt ? "fire" : "warm");
    this.rays.texture = light(this.gilt ? "flame" : "ray");
    this.rays.tint = this.gilt ? this.heart.tint : mixTint(deep(hue), N.white, Y.tint);
    this.wave.tint = ring;
  }
  /** another line is shown now: the light goes over to it */
  move(x: number, y: number, id: Sym): void {
    this.toX = x;
    this.toY = y;
    this.dye(id);
  }
  /** it goes out in `s` s */
  sink(s: number): void {
    if (this.t !== Infinity) this.going = 1 / s;
  }
  step(dt: number): void {
    if (this.t === Infinity) return;
    this.t += dt;
    this.ran += dt;
    this.left = clamp01(this.left - dt * this.going);
    if (this.left <= 0 && this.going > 0) return this.still();
    const { t, back, wide, heart, rays, wave } = this, H = Q.wave, on = this.left * this.left * (3 - 2 * this.left) * lerp(this.k, 1, this.hot) * this.part * lerp(1, Q.aside, this.low); // not-look: smoothstep
    this.low = approach(this.low, this.apart ? 1 : 0, 1 / Q.asideS, dt);
    this.x = approach(this.x, this.toX, 1 / Q.moveS, dt);
    this.y = approach(this.y, this.toY, 1 / Q.moveS, dt);
    back.position.set(this.x, this.y);
    const open = lerp(Q.from, 1, outCubic(t / Q.openS)), flash = clamp01(t / Q.inS), after = Math.max(1 - outCubic((t - Q.inS) / Q.s), this.hot), beat = 1 + Q.breath * Math.sin(t * Q.hz) * smooth(0, 1, t);
    this.lay(wide, Q.wide, open, lerp(Q.wide.a[1] * beat, Q.wide.a[0], after) * flash * on);
    if (this.gilt) this.blaze(t, open, flash, beat, after);
    else {
      this.lay(heart, Q.heart, open, lerp(Q.heart.a[1] * beat, Q.heart.a[0], after) * flash * on);
      rays.alpha = lerp(Y.a[1], Y.a[0], after) * flash * on;
      rays.turn(t, open * (1 + Q.throw * this.hot), 1, this.x);
    }
    const u = this.ran / H.s;
    wave.visible = u < 1;
    if (!wave.visible) return;
    wave.position.copyFrom(back.position);
    wave.scale.set(lerp(H.from, H.to, outCubic(u)));
    wave.alpha = H.a * this.k * (1 - u) ** 2;
  }
  /** The fire of a gold win: a thinner gold would be a grey rose on the violet, so a smaller win, its breath and its end are less of it, never paler. */
  private blaze(t: number, open: number, flash: number, beat: number, after: number): void {
    const G = winLook.gilt, k = open * (this.rich || 1) * lerp(G.least, 1, lerp(this.k, 1, this.hot) * this.part) * (1 + Q.throw * this.hot) * lerp(1, G.aside, this.low) * lerp(G.point, 1, this.left ** 2), a = flash * smooth(0, G.fade, this.left);
    this.lay(this.heart, Q.heart, G.size * k * lerp(beat, 1 + Q.breath, after), a);
    this.rays.alpha = a * G.rays;
    this.rays.turn(t, k, G.thin * k, this.x, G.from * k);
  }
  private lay(s: Pane, L: { readonly w: number; readonly h: number }, open: number, a: number): void {
    s.lay(L.w * open, L.h * open, this.x);
    s.alpha = Math.min(1, a);
  }
}
