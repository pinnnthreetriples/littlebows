// The circus of «СУПЕРПРИЗ!»: a white glove in a spot of light that gives the sign, the horses of a carousel that go round the frame, the crown that falls on
// the title, the ribbon of magic with cards in it. Each is a function of the time since it came; they go into the hat with all the rest.
import { Container, Mesh, MeshGeometry, Sprite, type Texture } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, inCubic, lerp, mixTint, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { beam } from "../cut";
import { middle, part, spr, whiteLight } from "../parts";
import { CardFace } from "./flying";

const G = bigLook.glove, H = bigLook.horses, X = bigLook.crown, R = bigLook.ribbon, V = bigLook.drape;

/** the magician's hand: it rises into the light from behind the plate, gathers itself and snaps its fingers */
export class Glove {
  readonly body = spr("rl_bw_g0");
  private readonly before = part("rl_bw_g0");
  private readonly after = part("rl_bw_g1");
  readonly shine = new Container({ label: "bigSpot" });
  private readonly spot = beam();
  private readonly pool = middle(whiteLight());
  private readonly lamp = middle(whiteLight());
  constructor() {
    for (const s of [this.spot, this.pool, this.lamp]) {
      s.blendMode = "add";
      s.tint = G.spot.tint;
    }
    this.shine.addChild(this.spot, this.pool, this.lamp);
    this.hide();
  }
  hide(): void {
    this.body.visible = this.shine.visible = false;
  }
  /** `t`: s since the light was lit; `strike`: when it gives the sign; `top`: the field's upper edge; `y`: where it stands */
  step(t: number, strike: number, top: number, y: number): void {
    const { body, spot, pool } = this;
    body.visible = this.shine.visible = t >= 0;
    if (t < 0) return;
    const come = outBack(t / G.inS, G.over), back = smooth(strike - G.backS, strike, t), hit = t < strike ? 0 : outBack((t - strike) / G.hitS, G.over);
    body.texture = t < strike ? this.before : this.after;
    body.position.set(G.x, y + G.from * (1 - come) + G.down * back - G.down * 2 * hit);
    body.rotation = G.back * back + (G.hit - G.back) * hit;
    body.scale.set(G.k * (1 + 0.06 * back), G.k * (1 - 0.06 * (back - 2 * hit))); // not-look: it is pressed, then drawn up
    const lit = clamp01(t / (G.inS / 2));
    spot.position.set(0, top + G.spot.drop);
    spot.scale.set(G.spot.k, ((y - top) / spot.texture.height) * G.spot.tall * 1.4); // not-look: the light ends under the hand
    spot.alpha = G.spot.a * lit;
    this.lamp.position.set(0, top + G.spot.drop);
    this.lamp.scale.set(G.spot.lamp * 2, G.spot.lamp); // not-look: as flat as the arch's edge
    this.lamp.alpha = G.spot.lampA * lit;
    pool.position.set(G.x, y);
    pool.scale.set(G.spot.pool);
    pool.alpha = G.spot.poolA * lit;
  }
}

/** the tent's curtain in the upper corners of the last show */
export class Drapes {
  readonly body = new Container({ label: "bigDrapes" });
  private readonly pair = [spr("rl_bw_drape"), spr("rl_bw_drape")] as const;
  private clock = 0;
  private top = 0;
  constructor() {
    for (const s of this.pair) s.anchor.set(0);
    this.body.addChild(...this.pair);
    this.body.visible = false;
  }
  /** `half`: half the field's height; `wide`: half the screen's width */
  place(half: number, wide: number): void {
    this.pair.forEach((s, i) => void (s.x = (i ? 1 : -1) * (wide + V.side)));
    this.top = -half - V.up;
  }
  open(): void {
    this.body.visible = true;
    this.clock = 0;
  }
  /** `gone`: how far they have been drawn up again, 0..1 */
  step(dt: number, beat: number, gone: number): void {
    if (!this.body.visible) return;
    this.clock += dt;
    const come = lerp(V.from, 1, outBack(this.clock / V.inS));
    for (let i = 0; i < 2; i++) {
      const s = this.pair[i], d = i ? -1 : 1;
      s.y = this.top - s.texture.height * V.k * 1.1 * gone; // not-look: out of sight
      s.scale.set(d * V.k * come, V.k * (come + beat * V.sway));
      s.rotation = d * V.sway * Math.sin(this.clock * V.hz + i);
    }
  }
}

/** the horses go round: the far ones behind the frame, the near ones before it */
export class Horses {
  readonly far = new Container({ label: "bigHorsesFar" });
  readonly near = new Container({ label: "bigHorses" });
  private readonly all: readonly (readonly [Sprite, Sprite])[];
  private turn = 0;
  constructor() {
    this.all = Array.from({ length: H.n }, () => {
      const pair = [spr("rl_bw_horse"), spr("rl_bw_horse")] as const;
      this.far.addChild(pair[0]);
      this.near.addChild(pair[1]);
      return pair;
    });
    this.hide();
  }
  hide(): void {
    this.far.visible = this.near.visible = false;
    this.turn = 0;
  }
  /** `t`: s since they came; `rear`: s since they reared; `y`: the middle of their ring */
  step(dt: number, t: number, rear: number, y: number): void {
    this.far.visible = this.near.visible = t >= 0;
    if (t < 0) return;
    this.turn += dt * H.w;
    const up = rear < 0 ? 0 : bell(rear / H.rear.s);
    for (let i = 0; i < H.n; i++) {
      const a = this.turn + (i / H.n) * TAU, z = Math.cos(a), near = z > 0, s = this.all[i][near ? 1 : 0], way = Math.cos(a), come = outBack((t - i * H.lag) / H.inS), k = lerp(H.k[0], H.k[1], (z + 1) / 2);
      this.all[i][near ? 0 : 1].visible = false;
      s.visible = t > i * H.lag;
      // it looks where it runs; at the ends of the ring it is seen from its head or its tail
      const thin = Math.sign(way || 1) * Math.max(H.thin, Math.min(1, Math.abs(way) * 1.6)); // not-look: for most of its way it is seen whole
      s.position.set(H.rx * Math.sin(a), y + H.ry * z + H.leap * Math.sin(t * H.leapHz + i * 2) * k - H.rear.y * up * k + H.from * (1 - come));
      s.scale.set(k * thin, k);
      s.rotation = H.rear.turn * up * Math.sign(way || 1);
      s.tint = mixTint(H.tint, 0xffffff, clamp01((z + 1) * 0.8)); // not-look: no tint for the near ones
    }
  }
}

/** the crown: it sinks into sight, hangs a moment drawn up a little, falls and rings */
export class Crown {
  readonly body = spr("rl_bw_crown");
  static readonly whole = X.sink + X.hang + X.s;
  constructor() {
    this.body.visible = false;
  }
  /** `t`: s since it set off; `x`, `y`, `turn`, `k`: the word it falls on */
  step(t: number, x: number, y: number, turn: number, k: number): void {
    const c = this.body;
    c.visible = t >= 0;
    if (t < 0) return;
    const u = clamp01((t - X.sink - X.hang) / X.s), since = Math.max(0, t - Crown.whole), ring = X.ring * Math.sin(since * X.ringHz) * Math.exp(-since * X.ringDamp), up = X.up * k * (1 + ring / 2), near = lerp(X.near, 1, inCubic(u));
    const drawn = smooth(X.sink, X.sink + X.hang, t) * X.drawn, over = y - Math.cos(turn) * up, hung = lerp(X.from + y, over - X.hover, outCubic(t / X.sink)) - drawn;
    c.position.set(x + Math.sin(turn) * up, lerp(hung, over, inCubic(u)));
    c.scale.set(k * X.k * near * (1 - ring), k * X.k * near * (1 + ring));
    c.rotation = X.turn * (1 - outCubic(u)) + turn;
  }
}

/** a band of light along a way through the air: its points are laid anew every frame, nothing is made */
class Band extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  constructor(t: Texture) {
    const n = R.n, uvs = new Float32Array(4 * n), idx: number[] = [];
    for (let i = 0; i < n; i++) {
      // across the light's middle: soft at both edges, as bright all along
      uvs[4 * i] = uvs[4 * i + 2] = 0.5;
      uvs[4 * i + 3] = 1;
      if (i < n - 1) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 2, 2 * i + 3);
    }
    const geometry = new MeshGeometry({ positions: new Float32Array(4 * n), uvs, indices: new Uint32Array(idx) });
    geometry.batchMode = "batch";
    super({ geometry, texture: t });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.blendMode = "add";
    this.eventMode = "none";
  }
  point(i: number, x: number, y: number, nx: number, ny: number): void {
    const o = 4 * i, p = this.pos;
    p[o] = x + nx;
    p[o + 1] = y + ny;
    p[o + 2] = x - nx;
    p[o + 3] = y - ny;
  }
  laid(): void {
    this.geometry.getBuffer("aPosition").update();
  }
  override destroy(): void {
    const g = this.geometry;
    super.destroy();
    g.destroy(true);
  }
}

export class Ribbon {
  readonly shine = new Container({ label: "bigRibbon" });
  /** the cards that fly in it, with the frame */
  readonly body = new Container({ label: "bigRibbonCards" });
  private readonly wide = new Band(whiteLight());
  private readonly core = new Band(whiteLight());
  private readonly cards: Sprite[];
  private readonly face = new CardFace();
  /** where its head is */
  readonly at = { x: 0, y: 0 };
  constructor() {
    this.wide.tint = R.tint;
    this.core.tint = R.core;
    this.shine.addChild(this.wide, this.core);
    this.cards = Array.from({ length: R.cards }, () => middle(part("rl_bw_k2")));
    this.body.addChild(...this.cards);
    this.hide();
  }
  hide(): void {
    this.shine.visible = this.body.visible = false;
  }
  /** a round way made more like a frame's: it keeps off the letters at the corners */
  private bent(s: number): number {
    return s * (1 + R.box * (1 - s * s));
  }
  /** its way at the share `u`: once round the frame from its foot, then once round the title: it crosses neither the number nor a word */
  private x(u: number): number {
    return lerp(R.rx[0], R.rx[1], smooth(R.climb[0], R.climb[1], u)) * this.bent(Math.sin(u * R.turns * TAU));
  }
  private y(u: number): number {
    const c = this.bent(Math.cos(u * R.turns * TAU)), v = smooth(R.climb[0], R.climb[1], u);
    return lerp(R.y[0], R.y[1], v) + c * (c > 0 ? lerp(R.low[0], R.low[1], v) : lerp(R.high[0], R.high[1], v));
  }
  /** `t`: s since it set off */
  step(t: number): boolean {
    const u = t / R.s, on = t >= 0 && u < 1 + R.long, { wide, core, at } = this;
    this.shine.visible = this.body.visible = on;
    if (!on) return false;
    const len = R.long;
    for (let i = 0; i < R.n; i++) {
      const v = clamp01(u - (i / (R.n - 1)) * len * Math.min(1, u * 2)), x = this.x(v), y = this.y(v), dx = this.x(v + bigLook.faint) - x, dy = this.y(v + bigLook.faint) - y, d = Math.hypot(dx, dy) || 1, q = i / (R.n - 1), w = (lerp(R.w[0], R.w[1], q) * Math.min(1, i / 3) * (u < 1 ? 1 : 1 - clamp01((u - 1) / len))) / 2;
      wide.point(i, x, y, (-dy / d) * w, (dx / d) * w);
      core.point(i, x, y, (-dy / d) * w * R.coreK, (dx / d) * w * R.coreK);
      if (!i) {
        at.x = x;
        at.y = y;
      }
    }
    wide.laid();
    core.laid();
    this.shine.alpha = R.a * clamp01((1 + len - u) * 3);
    for (let i = 0; i < R.cards; i++) {
      const v = u - 0.05 - i * 0.075, c = this.cards[i]; // not-look: one after another behind its head
      c.visible = v > 0 && v < 1;
      if (!c.visible) continue;
      c.position.set(this.x(v), this.y(v));
      c.rotation = v * TAU + i;
      this.face.turn(c, i, t * 8 + i, R.card * Math.min(1, v * 8) * clamp01((1 - v) * 6)); // not-look: they turn over and over; they grow in and go out
    }
    return u < 1;
  }
}
