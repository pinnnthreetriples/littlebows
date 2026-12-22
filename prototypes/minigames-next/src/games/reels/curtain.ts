// The velvet curtain of «Барабаны»: two halves of patterned cloth, each one small net. Its rail is drawn by a tween (`shut`), the hem hangs
// after it on a spring: it lags, swings past and comes to rest, and waves run down the folds the faster it goes. A frame only moves the points.
import { Container, Mesh, MeshGeometry, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { lerp } from "../../fx/curves";
import { part, spr } from "./parts";

const V = reelsLook.sale.curtain, STAGE = reelsLook.stage.w, MID = STAGE / 2, NX = V.net[0], NY = V.net[1];

/** a net of cloth; `side` 1 hangs from the left, -1 from the right */
class Half extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor(private readonly side: 1 | -1) {
    const n = NX * NY, uvs = new Float32Array(n * 2), idx = new Uint32Array((NX - 1) * (NY - 1) * 6); // not-look: two triangles a square
    for (let j = 0, k = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const at = j * NX + i;
        uvs[at * 2] = i / (NX - 1);
        uvs[at * 2 + 1] = j / (NY - 1);
        if (j < NY - 1 && i < NX - 1) for (const v of [at, at + 1, at + NX, at + NX, at + 1, at + NX + 1]) idx[k++] = v;
      }
    const geometry = new MeshGeometry({ positions: new Float32Array(n * 2), uvs, indices: idx });
    geometry.batchMode = "batch";
    super({ geometry, texture: part("rl_velvet") });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  /** `top`, `low`: how far the leading edge is drawn at the rail and at the hem; `wave`: how high the folds ripple; `lift`: the hem's rise */
  hang(top: number, low: number, tall: number, t: number, wave: number, lift: number): void {
    const p = this.pos, from = this.side > 0 ? 0 : STAGE;
    for (let j = 0, o = 0; j < NY; j++) {
      const v = j / (NY - 1), reach = lerp(top, low, v ** V.hang) * (MID + V.over);
      for (let i = 0; i < NX; i++, o += 2) {
        const u = i / (NX - 1), free = Math.sin(u * Math.PI * V.half), ripple = Math.sin(u * V.folds + v * V.slant - t * V.hz) * wave * v * free;
        p[o] = from + this.side * (u * reach + ripple);
        p[o + 1] = v * tall - lift * v * u * u + V.scallop * v * Math.sin(u * V.folds + t * V.hz) * wave / V.waveMost;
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
  /** the soft shadow each leading edge throws on what is behind it */
  private readonly shades: Sprite[] = [spr("rl_shade"), spr("rl_shade")];
  private tall = 0;
  private hem = 0;
  private speed = 0;
  private t = 0;
  /** where the rail stands: 0 is open, 1 is shut */
  shut = 0;
  constructor() {
    super({ label: "curtain" });
    for (const s of this.shades) s.alpha = V.shade.a;
    this.addChild(...this.shades, ...this.halves);
    this.eventMode = "none";
    this.visible = false;
  }
  fit(top: number, bottom: number): void {
    this.y = top;
    this.tall = bottom - top;
    for (const s of this.shades) {
      s.y = this.tall / 2;
      s.setSize(V.shade.w, this.tall * V.shade.h);
    }
    this.drape();
  }
  /** the hem is where the rail is, and nothing moves */
  settle(): void {
    this.hem = this.shut;
    this.speed = 0;
    this.drape();
  }
  private drape(): void {
    const wave = Math.min(V.waveMost, V.idle + Math.abs(this.speed) * V.wave), low = Math.min(V.hemMost, Math.max(0, this.hem));
    this.halves[0].hang(this.shut, low, this.tall, this.t, wave, Math.min(V.liftMost, Math.abs(this.speed) * V.lift));
    this.halves[1].hang(this.shut, low, this.tall, this.t, wave, Math.min(V.liftMost, Math.abs(this.speed) * V.lift));
    const edge = ((this.shut + low) / 2) * (MID + V.over);
    this.shades[0].x = edge;
    this.shades[1].x = STAGE - edge;
  }
  step(dt: number): void {
    this.visible = this.shut > V.gone || this.hem > V.gone;
    if (!this.visible) return;
    this.t += dt;
    for (let left = Math.min(dt, V.most); left > 0; left -= V.tick) {
      const d = Math.min(left, V.tick);
      this.speed += ((this.shut - this.hem) * V.pull - this.speed * V.drag) * d;
      this.hem += this.speed * d;
    }
    this.drape();
  }
}
