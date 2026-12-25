// What flies about in a big win besides the coins: cards that turn over in the air, and what goes by right before the eye, a coin or a card out of
// focus. Pools made once; a frame only moves them.
import type { Container, Sprite, Texture } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { clamp01, lerp, mixTint, TAU } from "../../../fx/curves";
import { Flickers } from "../../../fx/flicker";
import { scaled } from "../../../fx/particles";
import { bake, blink, part } from "../parts";

const K = bigLook.cards, E = K.edge, N = bigLook.close;
export const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const side = (): number => (Math.random() < 0.5 ? -1 : 1);

class Flyer {
  on = false;
  x = 0; y = 0; vx = 0; vy = 0; size = 1; flip = 0; vf = 0; vr = 0; phase = 0; age = 0;
  constructor(readonly s: Sprite) {}
}
function pool(n: number, t: Texture, to: Container): Flyer[] {
  return Array.from({ length: n }, () => {
    const s = blink(t);
    s.visible = false;
    to.addChild(s);
    return new Flyer(s);
  });
}

/** a card's gold edge, a line of light along it */
const edge = (): Texture => bake("rl:cardEdge", E.w, E.h, (c) => {
  const g = c.createLinearGradient(0, 0, E.w, 0);
  for (const [o, color] of E.stops) g.addColorStop(o, color);
  c.fillStyle = g;
  c.fillRect(0, 0, E.w, E.h);
}, 1); // not-look: a unit left off the picture's edge

/** shows a card as it stands `flip` rad turned: its face or its back, darker as it turns from the light; nearly edge on: its edge */
export class CardFace {
  private readonly faces: Texture[] = K.faces.map((n) => part(n));
  private readonly back = part(K.back);
  private readonly rim = edge();
  turn(s: Sprite, face: number, flip: number, size: number): void {
    const c = Math.cos(flip), wide = Math.abs(c);
    if (wide < E.under) {
      s.texture = this.rim;
      s.scale.set((size * this.back.orig.width * Math.max(E.least, wide)) / E.w, (size * this.back.orig.height) / E.h);
      s.tint = 0xffffff; // not-look: no tint
      return;
    }
    s.texture = c > 0 ? this.faces[face % this.faces.length] : this.back;
    s.scale.set(size * wide, size);
    s.tint = mixTint(K.dark, 0xffffff, Math.min(1, wide * 1.2)); // not-look: no tint in full light, a little before it is flat
  }
}

export class Cards {
  readonly body = new Flickers({ label: "bigCards" });
  private readonly face = new CardFace();
  private readonly all = pool(K.most, part(K.back), this.body);
  private clock = 0;
  clear(): void {
    for (const c of this.all) c.on = c.s.visible = false;
  }
  /** a handful thrown out of a point; `g`: how much more up than to the sides */
  blow(x: number, y: number, n: number): void {
    for (let i = 0, m = scaled(n); i < m; i++) {
      const c = this.all.find((o) => !o.on), a = ((i + Math.random()) / m) * TAU, v = rnd(K.v, K.vMax);
      if (!c) return;
      c.on = true;
      c.x = x;
      c.y = y;
      c.vx = Math.cos(a) * v;
      c.vy = Math.sin(a) * v - K.up;
      c.size = rnd(K.size, K.sizeMax);
      c.flip = Math.random() * TAU;
      c.vf = side() * rnd(K.flip, K.flipMax);
      c.vr = rnd(-K.turn, K.turn);
      c.phase = Math.random() * TAU;
      c.s.rotation = c.phase;
    }
  }
  /** `low`: under it they are gone */
  step(dt: number, low: number): void {
    this.clock += dt;
    const drag = Math.exp(-K.drag * dt);
    for (let i = 0; i < this.all.length; i++) {
      const c = this.all[i], { s } = c;
      if (!c.on) continue;
      c.vx *= drag;
      c.vy = c.vy * drag + K.g * dt;
      c.x += (c.vx + K.sway * Math.sin(this.clock * K.swayHz + c.phase)) * dt;
      c.y += c.vy * dt;
      c.flip += c.vf * dt;
      s.rotation += c.vr * dt;
      s.position.set(c.x, c.y);
      this.face.turn(s, i, c.flip, c.size);
      c.on = s.visible = c.y < low + s.height;
    }
  }
}

export class Close {
  readonly body = new Flickers({ label: "bigClose" });
  private readonly coin = part("rl_bw_n0");
  private readonly card = part("rl_bw_n1");
  private readonly all = pool(N.most, this.coin, this.body);
  private owed = 0;
  private next = 0;
  clear(): void {
    this.owed = 0;
    for (const c of this.all) c.on = c.s.visible = false;
  }
  private take(card: boolean): Flyer | null {
    const c = this.all[this.next++ % this.all.length];
    if (c.on) return null;
    c.on = true;
    c.s.texture = card ? this.card : this.coin;
    c.size = card ? rnd(N.card[0], N.card[1]) : rnd(N.coin[0], N.coin[1]);
    c.s.rotation = Math.random() * TAU;
    c.vr = rnd(-N.turn, N.turn);
    c.age = 0;
    return c;
  }
  /** a blow throws a few past the eye: they grow as they come */
  blow(y: number, n: number, cards: boolean): void {
    for (let i = 0; i < scaled(n); i++) {
      const c = this.take(cards && i % 2 === 1), d = i % 4 < 2 ? 1 : -1, v = rnd(N.v, N.vMax), a = rnd(N.lean[0], N.lean[1]);
      if (!c) continue;
      c.x = d * N.x;
      c.y = y + a * N.y;
      c.vx = d * v * Math.cos(a);
      c.vy = v * Math.sin(a) - N.g / 4;
      c.phase = N.grow;
      c.size /= 2;
    }
  }
  /** now and then one falls past, at a side: never before what is read */
  rain(dt: number, every: number, high: number, cards: boolean): void {
    this.owed += dt;
    if (this.owed < every) return;
    this.owed = 0;
    const c = this.take(cards && Math.random() < 0.5);
    if (!c) return;
    c.x = side() * rnd(N.fall.x[0], N.fall.x[1]);
    c.y = -high - c.s.texture.height * c.size;
    c.vx = 0;
    c.vy = rnd(N.fall.vy, N.fall.vyMax);
    c.phase = 0;
  }
  /** `half`: half the height of what is seen; `left`: how much of them is seen; `crest`: the console's upper edge: they go out before it, its numbers stay clear */
  step(dt: number, half: number, left: number, crest: number): void {
    for (let i = 0; i < this.all.length; i++) {
      const c = this.all[i], { s } = c;
      if (!c.on) continue;
      c.vy += N.g * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.size *= Math.exp(c.phase * dt);
      s.position.set(c.x, c.y);
      s.scale.set(c.size);
      s.rotation += c.vr * dt;
      c.age += dt;
      // one that comes nearer and nearer is past the eye soon
      const past = c.phase ? clamp01((N.life - c.age) * N.fade) : 1;
      const r = s.texture.height * c.size;
      s.alpha = N.a * left * past * clamp01((crest - c.y - r / 4) / N.clear); // not-look: its middle is still over the edge
      c.on = s.visible = past > 0 && c.y < half + r && Math.abs(c.x) < lerp(half, half + r, 0.5);
    }
  }
}
