// The light of the discount's stage: the ramp at its foot, the light that pours out between the halves of the velvet, a light that runs over a
// button or a plate, the columns of light out of the opened chests, rings on the podium. All of it is additive and lies in two layers, one
// under the velvet and one over it: two draw calls whatever shines.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { prizeLook } from "../../design/parts/reelsPrize";
import { bell, clamp01, lerp, outCubic, smooth } from "../../fx/curves";
import type { Curtain } from "./curtain";
import { middle, part, spr } from "./parts";
import { shock } from "./win/ring";

const L = prizeLook, N = L.colors, STAGE = reelsLook.stage.w, OFF = Infinity, RING = L.stage.ring, COL = L.joy.column;

interface SheenLook { every: number; s: number; a: number; /** what it stays off the ends */ in: number; kx: number; ky: number; lean: number; tint: number }
/** A soft slanted light that runs under a button's glass, over a plate, now and then: it fades out before the rim. */
export class Sheen {
  readonly gleam = spr("rl_glow");
  private t: number;
  private readonly far: number;
  /** `of`: the picture on the stage that it follows, under `root` */
  constructor(art: ArtName, private readonly of: Container, private readonly how: SheenLook, wait = 0) {
    this.far = part(art).orig.width / 2 - how.in;
    this.gleam.tint = how.tint;
    this.gleam.blendMode = "add";
    this.t = -wait;
  }
  /** `x`, `y`, `k`, `turn`: where the picture stands in the layer of the lights */
  step(dt: number, x: number, y: number, k: number, turn: number, a: number): void {
    const { gleam, how } = this;
    this.t += dt;
    const u = this.t < 0 ? 1 : (this.t % how.every) / how.s, way = this.far * (2 * u - 1) * k;
    gleam.visible = u < 1 && a > 0 && this.of.visible;
    if (!gleam.visible) return;
    gleam.position.set(x + way * Math.cos(turn), y + way * Math.sin(turn));
    gleam.scale.set(how.kx * k, how.ky * k);
    gleam.rotation = turn + how.lean;
    gleam.alpha = how.a * a * Math.sqrt(bell(u)); // not-look: it is there soon and stays till the end
  }
}

export class SaleLight {
  /** on the stage, over its things; over the velvet */
  readonly under = new Container({ label: "saleUnder" });
  readonly over = new Container({ label: "saleOver" });
  private readonly ramp: Sprite[] = [];
  private readonly slit = spr("rl_glow");
  private readonly rings: { s: Sprite; t: number; k: number }[] = [];
  private readonly columns: { s: Sprite; t: number; k: number; a: number; s1: number; x: number }[] = [];
  private t = 0;
  private lit = 0;
  constructor() {
    const R = L.ramp;
    for (let i = 0; i < R.n; i++) {
      const s = spr("rl_glow", ((i + 0.5) / R.n) * STAGE); // not-look: the middle of its share
      s.scale.set(R.k[0], R.k[1]);
      s.tint = R.tint;
      this.ramp.push(s);
    }
    this.slit.tint = L.slit.tint;
    this.over.addChild(...this.ramp, this.slit);
    for (let i = 0; i < reelsLook.sale.n; i++) {
      const r = middle(shock()), c = spr("rl_haze");
      r.tint = N.warm;
      c.tint = COL.tint;
      // the picture's light falls: here it rises
      c.anchor.set(0.5, 0);
      c.rotation = Math.PI;
      this.rings.push({ s: r, t: OFF, k: 1 });
      this.columns.push({ s: c, t: OFF, k: 1, a: COL.a, s1: COL.s, x: 0 });
      this.under.addChild(c, r);
    }
    for (const c of [this.under, this.over]) {
      c.eventMode = "none";
      for (const s of c.children) s.blendMode = "add";
    }
    for (const q of [...this.rings, ...this.columns]) q.s.visible = false;
    this.over.visible = false;
  }
  place(top: number, low: number, foot: number): void {
    for (const s of this.ramp) s.y = foot - L.ramp.y;
    this.slit.position.set(STAGE / 2, (top + low) / 2);
    this.slit.height = (low - top) * L.slit.h;
  }
  /** a ring of light runs over the podium from under the chest `i` */
  ring(i: number, x: number, y: number, k: number): void {
    const q = this.rings[i];
    q.t = 0;
    q.k = k;
    q.s.position.set(x, y + RING.y * k);
  }
  /** light stands up out of the chest `i`, `wait` s from now: so bright, so long */
  column(i: number, x: number, y: number, k: number, wait: number, a: number = COL.a, s: number = COL.s): void {
    const q = this.columns[i];
    q.t = -wait;
    q.a = a;
    q.s1 = s;
    q.x = x;
    q.k = k;
    q.s.position.set(x, y);
  }
  /** its chest slides to `x`: the light goes with it */
  lead(i: number, x: number): void {
    this.columns[i].x = x;
  }
  still(): void {
    for (const q of this.rings) q.s.visible = false;
    for (const q of this.columns) q.s.visible = false;
    for (const q of [...this.rings, ...this.columns]) q.t = OFF;
  }
  step(dt: number, curtain: Curtain, stage: boolean): void {
    this.t += dt;
    const R = L.ramp, S = L.slit, shut = curtain.visible ? curtain.shut : 0, want = stage || curtain.visible ? lerp(R.open, R.shut, shut) : 0;
    this.lit += (want - this.lit) * Math.min(1, dt * 4);
    this.over.visible = this.lit > L.ramp.few;
    if (this.over.visible) for (let i = 0; i < R.n; i++) this.ramp[i].alpha = R.a * this.lit * (1 - R.breath * (0.5 + 0.5 * Math.sin(this.t * R.hz + i * 2))); // not-look: each in its own time
    const gap = curtain.visible && stage ? curtain.gap : 0, u = clamp01(gap / S.most);
    this.slit.visible = gap > 1 && u < 1;
    if (this.slit.visible) {
      this.slit.scale.x = S.w * lerp(0.25, 1, u); // not-look: a narrow light at first
      this.slit.alpha = S.a * smooth(0, 0.12, u) * (1 - u) ** 1.5; // not-look: it comes at once, goes softly
    }
    for (let i = 0; i < this.rings.length; i++) {
      const q = this.rings[i], v = (q.t += dt) / RING.s;
      q.s.visible = q.t >= 0 && v < 1;
      if (q.s.visible) {
        const k = lerp(RING.from, RING.to, outCubic(v)) * q.k;
        q.s.scale.set(k, k * RING.flat);
        q.s.alpha = RING.a * (1 - v) ** 2;
      }
      const c = this.columns[i], w = (c.t += dt) / c.s1;
      c.s.visible = c.t >= 0 && w < 1;
      if (!c.s.visible) continue;
      const on = smooth(0, COL.inS, c.t);
      c.s.scale.set(COL.kx * c.k * lerp(0.4, 1, on) * (1 - w / 3), COL.ky * c.k * lerp(0.3, 1, outCubic(on))); // not-look: thin at first
      c.s.x += (c.x - c.s.x) * Math.min(1, dt * COL.follow);
      c.s.alpha = c.a * on * (1 - smooth(0.45, 1, w)); // not-look: it stands for half of its time
    }
  }
}
