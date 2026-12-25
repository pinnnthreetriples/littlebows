// The velvet curtain of «Барабаны»: two halves of damask in folds with a gold braid, each one net of points. Its rail is drawn by a tween
// (`shut`); the cloth hangs after it link by link, as a chain: the middle after the rail, the hem after the middle, so that it bends like an S,
// swings past and comes to rest, the heavier the lower. The braid keeps its width while the folds are pressed together. The halves that meet
// strike each other and spring apart a little. A frame only moves the points.
import { Container, Mesh, MeshGeometry, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { clamp01, lerp } from "../../fx/curves";
import { part, spr } from "./parts";

const V = prizeLook.curtain, STAGE = reelsLook.stage.w, MID = STAGE / 2, NX = V.net[0], NY = V.net[1], TILES = V.tiles, FULL = MID + V.over;
/** the net's rows: each tile has its own first and last one, the picture begins anew in it */
const ROWS = NY * TILES, LINKS = V.links.length;

/** a net of cloth; `side` 1 hangs from the left, -1 from the right */
class Half extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor(private readonly side: 1 | -1) {
    const n = NX * ROWS, uvs = new Float32Array(n * 2), idx = new Uint32Array((NX - 1) * (NY - 1) * TILES * 6); // not-look: two triangles a square
    for (let j = 0, k = 0; j < ROWS; j++)
      for (let i = 0; i < NX; i++) {
        const at = j * NX + i, row = j % NY;
        uvs[at * 2] = i === NX - 1 ? 1 : (i / (NX - 2)) * (1 - V.braid);
        uvs[at * 2 + 1] = lerp(V.wrap, 1 - V.wrap, row / (NY - 1));
        if (row < NY - 1 && i < NX - 1) for (const v of [at, at + 1, at + NX, at + NX, at + 1, at + NX + 1]) idx[k++] = v;
      }
    const geometry = new MeshGeometry({ positions: new Float32Array(n * 2), uvs, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: part("rl_velvet") });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  /** `reach`: how far the leading edge is drawn at a row (0..1); `wave`: how high the folds ripple; `lift`: the hem's rise; `press`: how the braid gives in a blow */
  hang(reach: Float32Array, tall: number, t: number, wave: number, lift: number, press: number, least: number): void {
    const p = this.pos, from = this.side > 0 ? 0 : STAGE;
    for (let j = 0, o = 0; j < ROWS; j++) {
      const v = (Math.floor(j / NY) + (j % NY) / (NY - 1)) / TILES, full = reach[j] * FULL, seen = full < least ? 0 : 1, far = full * seen, braid = Math.min(far, V.braidW * (1 - press)), cloth = far - braid, stir = seen * wave * (V.waveTop + (1 - V.waveTop) * v);
      // what ripples in the cloth stirs its edge too
      const edge = Math.sin(v * V.slant * 2 - t * V.hz) * stir * V.edge * clamp01(1 - reach[j]);
      for (let i = 0; i < NX; i++, o += 2) {
        const u = Math.min(1, i / (NX - 2)), free = Math.sin(u * Math.PI * V.half), ripple = Math.sin(u * V.folds + v * V.slant - t * V.hz) * stir * free;
        p[o] = from + this.side * (i === NX - 1 ? far + edge : u * (cloth + edge) + ripple);
        p[o + 1] = v * tall - lift * v * u * u + (V.scallop * v * Math.sin(u * V.folds + t * V.hz) * wave) / V.waveMost;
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

export class Curtain extends Container {
  private readonly halves = [new Half(1), new Half(-1)];
  /** the soft shadow each leading edge throws on what is behind it; the dark under the arch and at the foot */
  private readonly shades: Sprite[] = [spr("rl_shade"), spr("rl_shade")];
  private readonly dusk: Sprite[] = [spr("rl_shade"), spr("rl_shade")];
  private tall = 0;
  /** the chain: where each link hangs, how fast it goes */
  private readonly at = new Float32Array(LINKS);
  private readonly speed = new Float32Array(LINKS);
  private readonly reach = new Float32Array(ROWS);
  private rail = 0;
  private t = 0;
  /** where the rail stands: 0 is open, 1 is shut */
  shut = 0;
  /** nearer to its side than this a row of it is not seen, units */
  private least = 0;
  /** how much of the dark under the arch and at the foot there is */
  gloom = 1;
  constructor() {
    super({ label: "curtain" });
    for (const s of this.shades) s.alpha = V.shade.a;
    for (const s of this.dusk) s.tint = V.dusk.tint;
    this.addChild(...this.shades, ...this.halves, ...this.dusk);
    this.eventMode = "none";
    this.visible = false;
  }
  /** `beside`: there are pillars, and nothing hides its edge over them */
  fit(top: number, bottom: number, beside = false): void {
    this.least = beside ? V.least : 0;
    this.y = top;
    this.tall = bottom - top;
    for (const s of this.shades) {
      s.y = this.tall / 2;
      s.setSize(V.shade.w, this.tall * V.shade.h);
    }
    this.dusk.forEach((s, i) => {
      s.position.set(MID, i ? this.tall : 0);
      s.setSize(STAGE * V.dusk.w, V.dusk.h[i]);
    });
    this.drape();
  }
  /** the hem is where the rail is, and nothing moves */
  settle(): void {
    this.rail = this.shut;
    this.at.fill(this.shut);
    this.speed.fill(0);
    this.drape();
  }
  get high(): number {
    return this.tall;
  }
  /** how far the halves stand apart in the middle of their height, units */
  get gap(): number {
    return Math.max(0, (1 - this.reach[Math.floor(ROWS / 2)]) * 2 * FULL);
  }
  private drape(): void {
    const { at, speed, reach } = this, low = Math.abs(speed[LINKS - 1]), wave = Math.min(V.waveMost, V.idle + low * V.wave), lift = Math.min(V.liftMost, low * V.lift);
    let press = 0;
    for (let j = 0; j < ROWS; j++) {
      const v = (Math.floor(j / NY) + (j % NY) / (NY - 1)) / TILES, q = v * LINKS, k = Math.min(LINKS - 1, Math.floor(q)), a = k ? at[k - 1] : this.shut, b = at[k], before = k > 1 ? at[k - 2] : this.shut, after = at[Math.min(LINKS - 1, k + 1)], u = q - k;
      // a smooth line through the links
      const m0 = (b - before) / 2, m1 = (after - a) / 2, u2 = u * u, u3 = u2 * u, x = (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b + (u3 - u2) * m1; // not-look: Hermite's numbers
      press = Math.max(press, x - 1);
      reach[j] = Math.min(1, Math.max(0, x));
    }
    press = Math.min(V.pressMost, press * V.press);
    this.halves[0].hang(reach, this.tall, this.t, wave, lift, press, this.least);
    this.halves[1].hang(reach, this.tall, this.t, wave, lift, press, this.least);
    const edge = reach[Math.floor(ROWS / 2)] * FULL, a = clamp01(this.shut * 1.5 - 0.5) * V.dusk.a * this.gloom; // not-look: it comes when the curtain is half shut
    this.shades[0].x = edge;
    this.shades[1].x = STAGE - edge;
    for (let i = 0; i < 2; i++) this.dusk[i].alpha = a;
  }
  step(dt: number): void {
    const { at, speed } = this;
    let most = this.shut;
    for (let i = 0; i < LINKS; i++) most = Math.max(most, at[i]);
    this.visible = most > V.gone;
    if (!this.visible) return;
    this.t += dt;
    const from = this.rail, all = Math.min(dt, V.most);
    for (let left = all; left > 0; left -= V.tick) {
      const d = Math.min(left, V.tick), rail = lerp(from, this.shut, 1 - (left - d) / all);
      for (let i = 0; i < LINKS; i++) {
        const L = V.links[i], up = i ? at[i - 1] : rail;
        speed[i] += ((up - at[i]) * L[0] - speed[i] * L[1]) * d;
        at[i] += speed[i] * d;
        // cloth meets cloth: it springs back
        if (at[i] > 1 && speed[i] > 0) speed[i] *= -V.bounce;
      }
    }
    this.rail = this.shut;
    this.drape();
  }
}
