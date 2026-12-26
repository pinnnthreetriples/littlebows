// What is behind the discount's page: an empty theatre at night, in layers that live by themselves. The hall with its balconies (one picture over the whole window), the light in the middle of
// it that breathes, the balconies' lamps that flicker, gold dust in the air, a velvet curtain at each side whose folds run. All of it is moved by one clock (`update`); `lit` puts it out.
// Look: design/parts/sale.ts `back`.
import gsap from "gsap";
import { Container, Mesh, MeshGeometry, Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { type Layout, stageIn } from "../../core/layout";
import { saleLook } from "../../design/parts/sale";
import { ease, palette } from "../../design/tokens";
import { mixTint, TAU } from "../../fx/curves";
import { glow } from "../../fx/textures";
import { rnd } from "./common";
import type { SaleLayout } from "./saleLayout";

const B = saleLook.back, D = B.drape, P = B.lamps, U = B.dust, [NX, NY] = D.net;

/** One curtain on a net of points: hung by its top, its outer side stays, the ripple grows towards its foot. Origin: its outer top corner. */
class Drape extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private w = 0;
  private h = 0;
  constructor(private readonly shift: number) {
    const uvs = new Float32Array(NX * NY * 2), idx: number[] = [];
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const at = j * NX + i;
        uvs.set([i / (NX - 1), j / (NY - 1)], at * 2);
        if (j < NY - 1 && i < NX - 1) idx.push(at, at + 1, at + NX, at + NX, at + 1, at + NX + 1);
      }
    const geometry = new MeshGeometry({ positions: new Float32Array(NX * NY * 2), uvs, indices: new Uint32Array(idx) });
    super({ geometry, texture: tex("sale_drape"), label: "drape" });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
  }
  fit(h: number): void {
    this.h = h;
    this.w = (h * this.texture.width) / this.texture.height;
  }
  step(t: number): void {
    const { pos, w, h, shift } = this, wide = w * (1 + D.breath * Math.sin((t * D.breathHz + shift) * TAU));
    for (let j = 0, o = 0; j < NY; j++)
      for (let i = 0; i < NX; i++, o += 2) {
        const u = i / (NX - 1), v = j / (NY - 1), way = v * D.folds + u * D.across - (t * D.hz + shift) * TAU;
        pos[o] = u * (wide + D.ripple * v * Math.sin(way));
        pos[o + 1] = v * h + D.lift * v * u * Math.cos(way);
      }
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy({ children: true });
    g.destroy(true);
  }
}

interface Twinkle { s: Sprite; phase: number; hz: number }
interface Mote { s: Sprite; x: number; y: number; dx: number; dy: number; phase: number; period: number }

export class SaleBack extends Container {
  private readonly hall = new Sprite(tex("sale_hall"));
  private readonly heart = new Sprite(glow());
  private readonly lamps: Twinkle[] = [];
  private readonly motes: Mote[] = [];
  private readonly drapes = [new Drape(0), new Drape(0.5)]; // not-look: the two never move alike
  private light = 1;
  /** how far the curtains have come in, 0..1 */
  drawn = 0;
  private left = 0;
  private right = 0;
  constructor(private readonly lay: SaleLayout, private readonly W: number, private readonly H: number) {
    super({ label: "saleBack" });
    const { hall, heart } = this;
    this.eventMode = "none";
    hall.anchor.set(0.5, B.hall.floor);
    heart.anchor.set(0.5);
    heart.blendMode = "add";
    heart.tint = palette[B.heart.tint];
    this.addChild(hall, heart);
    const spark = (size: number, tint: number): Sprite => {
      const s = new Sprite(glow());
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.tint = tint;
      s.setSize(size);
      return this.addChild(s);
    };
    for (const side of [-1, 1]) for (let i = 0; i < P.at.length; i++) this.lamps.push({ s: spark(P.size, palette[P.tint]), phase: side * i + Math.random(), hz: rnd(P.hz[0], P.hz[1]) });
    for (let i = 0; i < U.n; i++)
      this.motes.push({ s: spark(rnd(U.size[0], U.size[1]), palette[U.tint]), x: rnd(U.x[0], U.x[1]) * W, y: rnd(U.y[0], U.y[1]) * H, dx: U.drift[0], dy: U.drift[1], phase: Math.random(), period: rnd(U.period[0], U.period[1]) });
    this.drapes[1].scale.x *= -1;
    this.addChild(...this.drapes);
  }
  /** Laid over the whole window `l`, whose safe zone holds the page (`W` × `H`): in the page's own px. */
  place(l: Layout): void {
    const { hall, heart, lay, W, H } = this, at = stageIn(l.zone, W, H), y = lay.podium.y + B.hall.under * lay.u, F = B.hall.floor, C = B.heart;
    const x0 = -at.x / at.s, y0 = -at.y / at.s, w = l.width / at.s, h = l.height / at.s, pw = hall.texture.width, ph = hall.texture.height;
    const k = Math.max(w / pw, (y - y0) / (F * ph), (y0 + h - y) / ((1 - F) * ph));
    hall.scale.set(k);
    hall.position.set(x0 + w / 2, y);
    const px = (sx: number): number => hall.x + (sx - 0.5) * pw * k, py = (sy: number): number => y + (sy - F) * ph * k;
    heart.position.set(px(C.x), py(C.y));
    heart.setSize(C.w * pw * k, C.h * ph * k);
    this.lamps.forEach(({ s }, i) => {
      const n = P.at.length, [sx, sy] = P.at[i % n];
      s.position.set(px(i < n ? sx : 1 - sx), py(sy));
    });
    for (const d of this.drapes) {
      d.fit(y + D.foot * lay.u - y0 + D.over);
      d.y = y0 - D.over;
    }
    this.left = x0;
    this.right = x0 + w;
  }
  /** the curtains come in from the sides */
  enter(): gsap.core.Tween {
    return gsap.fromTo(this, { drawn: 0 }, { drawn: 1, duration: D.inS, ease: ease.out });
  }
  /** 1: the hall is lit; 0: every light of it is out */
  get lit(): number {
    return this.light;
  }
  set lit(v: number) {
    this.light = v;
    const tint = mixTint(palette[saleLook.burn.lamps.tint], palette.white, v);
    this.hall.tint = tint;
    for (const d of this.drapes) d.tint = tint;
  }
  update(t: number): void {
    const { light, drapes } = this, C = B.heart, away = (1 - this.drawn) * D.from;
    this.heart.alpha = light * C.alpha * (1 + C.sway * Math.sin(t * C.hz * TAU));
    for (const { s, phase, hz } of this.lamps) s.alpha = light * P.alpha * (1 - P.dip * (0.5 + 0.5 * Math.sin((t * hz + phase) * TAU)) ** 2);
    for (const m of this.motes) {
      const a = (t / m.period + m.phase) * TAU;
      m.s.position.set(m.x + Math.sin(a) * m.dx, m.y + Math.cos(a) * m.dy);
      m.s.alpha = light * U.alpha * (0.5 + 0.5 * Math.sin(a * 2 + m.phase));
    }
    drapes[0].x = this.left - away * drapes[0].width;
    drapes[1].x = this.right + away * drapes[1].width;
    drapes[0].step(t);
    drapes[1].step(t);
  }
}
