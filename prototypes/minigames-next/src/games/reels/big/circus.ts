// The circus of «СУПЕРПРИЗ!»: a white glove in a spot of light that gives the sign, the horses of a carousel that go round the frame, the crown that falls on
// the title, the ribbon of magic with cards in it. Each is a function of the time since it came; they go into the hat with all the rest.
import { Container, type Sprite, type Texture } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { clamp01, inCubic, lerp, mixTint, outBack, outCubic, smooth, TAU } from "../../../fx/curves";
import { beam } from "../cut";
import { bake, middle, part, spr, whiteLight } from "../parts";
import { Ribbon as Band, Way } from "../ribbon";
import { CardFace } from "./flying";

const G = bigLook.glove, H = bigLook.horses, X = bigLook.crown, R = bigLook.ribbon, V = bigLook.drape, K = R.silk;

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
  /** `t`: s since they came; `rear`: s since they reared; `y`: the middle of their ring; `part`: how far they have made room for the hat, 0..1 */
  step(dt: number, t: number, rear: number, y: number, part = 0): void {
    this.far.visible = this.near.visible = t >= 0;
    if (t < 0) return;
    // they rear all together: the ring rises with them, nearly stands, and comes down again
    const E = H.rear, up = rear < 0 ? 0 : outBack(rear / E.inS, E.over) * (1 - smooth(E.s - E.outS, E.s, rear));
    this.turn += dt * H.w * lerp(1, E.slow, clamp01(up));
    for (let i = 0; i < H.n; i++) {
      const a = this.turn + (i / H.n) * TAU, z = Math.cos(a), near = z > 0, s = this.all[i][near ? 1 : 0], way = Math.cos(a), come = outBack((t - i * H.lag) / H.inS), k = lerp(H.k[0], H.k[1], (z + 1) / 2) * (1 + E.near * up);
      this.all[i][near ? 0 : 1].visible = false;
      s.visible = t > i * H.lag && Math.abs(way) * H.round > H.thin;
      // it looks where it runs; at the ends of the ring it turns quickly: edge on it would be a thin noisy stick, and is not drawn
      const thin = Math.sign(way || 1) * Math.min(1, Math.abs(way) * H.round);
      const x = H.rx * Math.sin(a);
      s.position.set(x + part * H.part[0] * Math.max(-1, Math.min(1, x / H.part[1])), y + H.ry * z + H.leap * Math.sin(t * H.leapHz + i * 2) * k - E.y * up * (1 + i * E.apart) + H.from * (1 - come));
      s.scale.set(k * thin, k);
      s.rotation = E.turn * up * Math.sign(way || 1);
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

/** the ribbon's own body, from its lower edge to the upper one; its tail thins out into nothing */
const silk = (): Texture => bake("rl:bigSilk", K.w, K.h, (c) => {
  const g = c.createLinearGradient(0, 0, K.w, 0);
  for (const [o, color] of K.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  for (let y = 0; y < K.h; y++) {
    c.globalAlpha = smooth(0, K.tail, y / K.h);
    c.fillRect(0, y, K.w, 1);
  }
}, 1); // not-look: a unit left off the picture's edge

/** The ribbon of magic, the one that leaves the ruby at a spin (../ribbon): broad, with threads of gold, and a thin one that winds about it; cards fly in it. It goes before the frame and behind the letters. */
export class Ribbon {
  readonly body = new Container({ label: "bigRibbon" });
  private readonly way = new Way(R.fine);
  private readonly bands = R.wear.map(() => new Band(R.n));
  /** it lies under the broad one and turns with it */
  private readonly silk = new Band(R.n, silk());
  private readonly worn = { ...R.wear[1], wide: K.wide };
  private readonly cards: Sprite[];
  private readonly face = new CardFace();
  /** where its head is */
  readonly at = { x: 0, y: 0 };
  constructor() {
    const points: number[] = [];
    for (let i = 0; i <= R.points; i++) points.push(this.x(i / R.points), this.y(i / R.points));
    this.way.lay(points);
    this.cards = Array.from({ length: R.cards }, () => middle(part("rl_bw_k2")));
    this.body.addChild(this.silk, ...this.bands, ...this.cards);
    this.hide();
  }
  hide(): void {
    this.body.visible = false;
  }
  /** a round way made more like a frame's: it keeps off the letters at the corners */
  private bent(s: number): number {
    return s * (1 + R.box * (1 - s * s));
  }
  /** its way at the share `u`: once round the frame from its foot, then once round the title: it never crosses the number, and passes behind the words */
  private x(u: number): number {
    return lerp(R.rx[0], R.rx[1], smooth(R.climb[0], R.climb[1], u)) * this.bent(Math.sin(u * R.turns * TAU));
  }
  private y(u: number): number {
    const c = this.bent(Math.cos(u * R.turns * TAU)), v = smooth(R.climb[0], R.climb[1], u);
    return lerp(R.y[0], R.y[1], v) + c * (c > 0 ? lerp(R.low[0], R.low[1], v) : lerp(R.high[0], R.high[1], v));
  }
  /** `t`: s since it set off; says whether its head still flies */
  step(t: number): boolean {
    const u = t / R.s, on = t >= 0 && u < 1 + R.long, { way, at, bands } = this;
    this.body.visible = on;
    if (!on) return false;
    const head = clamp01(u), tail = clamp01(u - R.long * Math.min(1, u * 2)), left = clamp01((1 + R.long - u) * 3); // not-look: it grows out of its place, and goes out as its tail comes home
    for (let i = 0; i < bands.length; i++) {
      const W = R.wear[i], r = bands[i];
      r.visible = head > tail;
      r.alpha = W.a * left;
      r.lay(way, tail, head, W, W.turnW * t, smooth(0, R.swell, u));
    }
    this.silk.visible = head > tail;
    this.silk.alpha = K.a * left;
    this.silk.lay(way, tail, head, this.worn, R.wear[1].turnW * t, smooth(0, R.swell, u));
    way.at(head);
    at.x = way.x;
    at.y = way.y;
    for (let i = 0; i < R.cards; i++) {
      const v = u - 0.05 - i * 0.075, c = this.cards[i]; // not-look: one after another behind its head
      c.visible = v > 0 && v < 1;
      if (!c.visible) continue;
      way.at(v);
      c.position.set(way.x, way.y);
      c.rotation = v * TAU + i;
      this.face.turn(c, i, t * 8 + i, R.card * Math.min(1, v * 8) * clamp01((1 - v) * 6)); // not-look: they turn over and over; they grow in and go out
    }
    return u < 1;
  }
}
