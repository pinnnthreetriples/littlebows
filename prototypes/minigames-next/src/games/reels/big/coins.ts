// The coins of a big win: a fountain out of the hat, handfuls out of the lower corners, a rain from above. A coin turns in space (eight painted pictures of a half turn, the
// other half is the same: it has a star on both sides), takes the light as it turns, and jumps off the console's edge. A pool made once; a frame only moves it.
import type { Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { bell, clamp01, D2R, lerp, mixTint, mod, TAU } from "../../../fx/curves";
import { Flickers } from "../../../fx/flicker";
import { scaled } from "../../../fx/particles";
import { blink, part } from "../parts";
import { rnd } from "./flying";

const C = bigLook.coins, W = reelsLook.stage.w, HALF = Math.PI / 2;
/** the angles from which on the next picture is nearer */
const edges = C.at.map((a, i) => ((a + (C.at[i + 1] ?? 180)) / 2) * D2R); // not-look: a half turn ends where it began

class Coin {
  on = false;
  x = 0; y = 0; vx = 0; vy = 0; g = 0;
  size = 1; grow = 0; /** it came out of the hat at this height: it is small there at first, and may fall back into it */ born = Infinity; spin = 0; vs = 0; tilt = 0; vt = 0;
  star = false;
  /** how many times it has jumped off the console; its colour in full light, out of it */
  hops = 0; lit = 0; dark = 0;
  constructor(readonly s: Sprite, readonly behind: boolean) {}
}

export class Coins {
  /** what flies behind the title and the plate; what flies before them, but behind the arch and the console: it falls behind the console's crest and hides no number on it */
  readonly back = new Flickers({ label: "bigCoinsBack" });
  readonly front = new Flickers({ label: "bigCoins" });
  private readonly all: Coin[] = [];
  private readonly faces: Texture[] = C.faces.map((n) => part(n));
  private readonly star = part("rb_star");
  /** what is owed of each kind: they come by the time, not by the frame */
  private readonly owed = { jet: 0, rain: 0 };
  private flown = 0;
  /** how much of them is seen: in the hush they go out */
  private seen = 1;
  /** half the field's height */
  half = 1;
  /** what must be read: from where to where nothing flies before it */
  private top = 0;
  private bottom = 0;
  private wide = 0;
  /** the show's colour on those behind */
  hue: number = C.back.tints[0];
  /** the hat's mouth while the hat stands: what falls into it is gone */
  mouth = Infinity;
  /** the hat has come for the show: its mouth draws those near to it in */
  lure = Infinity;
  /** those behind are darker round this height: the title is read there; half as high as it is */
  dusk = 0;
  deep = 0;
  constructor() {
    this.back.eventMode = this.front.eventMode = "none";
    for (let i = 0; i < C.most; i++) {
      const s = blink(this.faces[0]), behind = i % 5 > 1; // not-look: three of five, the fountain is there
      s.visible = false;
      (behind ? this.back : this.front).addChild(s);
      this.all.push(new Coin(s, behind));
    }
  }
  keep(top: number, bottom: number, k: number): void {
    this.top = top;
    this.bottom = bottom;
    this.wide = C.clear.x * k;
  }
  /** would it fly before what must be read */
  private crosses(x: number, y: number, vx: number, vy: number, g: number, size: number, grow: number): boolean {
    const { ahead, steps } = C.clear;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * ahead, px = x + vx * t, py = y + vy * t + (g * t * t) / 2, r = (size / 2) * Math.exp(grow * t);
      if (Math.abs(px) < this.wide + r && py > this.top - r && py < this.bottom + r) return true;
    }
    return false;
  }
  private take(behind: boolean): Coin | null {
    for (const c of this.all) if (!c.on && c.behind === behind) return c;
    return null;
  }
  private put(behind: boolean, x: number, y: number, vx: number, vy: number, size: number, g: number, grow = 0): Coin | null {
    const c = this.take(behind || this.crosses(x, y, vx, vy, g, size, grow));
    if (!c) return null;
    c.on = true;
    c.x = x;
    c.y = y;
    c.vx = vx;
    c.vy = vy;
    c.g = g;
    c.grow = grow;
    c.size = size * (c.behind ? C.back.k : 1);
    c.born = Infinity;
    c.spin = Math.random() * TAU;
    c.vs = rnd(C.spin, C.spinMax) * (Math.random() < 0.5 ? -1 : 1);
    c.tilt = rnd(-C.tilt, C.tilt);
    c.vt = rnd(-C.turn, C.turn);
    c.star = this.flown++ % C.starEvery === 0;
    c.hops = 0;
    c.lit = c.behind ? this.hue : 0xffffff; // not-look: no tint
    c.dark = mixTint(C.shade, c.lit, c.behind ? C.back.flat : 0);
    return c;
  }
  /** a handful thrown out of a point */
  burst(x: number, y: number, n: number, behind = false): void {
    const B = C.burst;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const a = rnd(-B.spread, B.spread) - HALF, v = rnd(B.v, B.vMax);
      this.put(behind || i % 2 === 0, x + Math.cos(a) * B.r, y + Math.sin(a) * B.r, Math.cos(a) * v, Math.sin(a) * v, rnd(B.size, B.sizeMax), C.g);
    }
  }
  /** the fountain out of the hat's mouth at `y`: `n` coins at once, in streams that open to both sides; `k`: how high; `ahead`: they are on their way already, up to so many s */
  jet(y: number, n: number, k: number, ahead = 0): void {
    const J = C.jet;
    for (; n >= 1; n--) {
      let way = 0;
      for (let u = Math.random() - J.ways[0].n; u > 0 && way < J.ways.length - 1; u -= J.ways[way].n) way++;
      const { lean, v: speed } = J.ways[way], side = this.flown % 2 ? 1 : -1, a = side * rnd(lean[0], lean[1]) - HALF, v = rnd(speed[0], speed[1]) * k, t = Math.random() * ahead;
      // it leaves the mouth on the side it flies to
      const c = this.put(true, side * rnd(-J.wide / 4, J.wide), y, Math.cos(a) * v, Math.sin(a) * v, rnd(J.size, J.sizeMax), C.g); // not-look: a few cross the middle
      if (!c) return;
      c.born = y;
      c.x += c.vx * t;
      c.y += c.vy * t;
    }
  }
  /** a beat: a handful out of both lower corners */
  jump(n: number): void {
    const B = C.beat;
    for (let i = 0, m = scaled(n * 2); i < m; i++) {
      const d = i % 2 ? 1 : -1, a = -HALF - d * (B.lean + rnd(-B.spread, B.spread)), v = rnd(B.v, B.vMax);
      this.put(false, d * (B.x + rnd(-B.wide, B.wide)), this.half + B.y + rnd(0, B.deep), Math.cos(a) * v, Math.sin(a) * v, rnd(B.size, B.sizeMax), C.g);
    }
  }
  /** the fountain runs on; `rate`: coins a second */
  stream(dt: number, y: number, rate: number, k: number): void {
    this.owed.jet += (dt * rate * scaled(100)) / 100;
    this.jet(y, Math.floor(this.owed.jet), k);
    this.owed.jet %= 1;
  }
  /** they come from above all the time; `rate`: how many a second */
  rain(dt: number, rate: number): void {
    const R = C.rain;
    for (this.owed.rain += (dt * rate * scaled(100)) / 100; this.owed.rain >= 1; this.owed.rain--) {
      const u = Math.random();
      this.put(false, rnd(-W / 2, W / 2), -this.half - C.over, rnd(-R.vx, R.vx), lerp(R.vy, R.vyMax, u), lerp(R.size, R.sizeMax, u), C.g / 4);
    }
  }
  /** the light is held back (or no longer): those in the air go out, and are gone when it comes back */
  hush(dt: number, on: boolean): void {
    if (!on && this.seen === 1) return;
    if (on) this.seen *= Math.exp(-dt * C.hush);
    else {
      this.seen = 1;
      this.clear();
    }
    this.back.alpha = this.front.alpha = this.seen;
  }
  /** the console's upper edge under `x` */
  private edge(x: number): number {
    return this.half + C.floor.y + C.floor.side * Math.pow(Math.min(1, Math.abs(x) / (W / 2)), C.floor.pow);
  }
  step(dt: number): void {
    const low = this.half + C.foot, E = C.floor;
    for (let i = 0; i < this.all.length; i++) {
      const c = this.all[i], { s } = c;
      if (!c.on) continue;
      c.vy += c.g * dt;
      if (this.lure < Infinity && this.drawn(c, dt)) {
        c.on = s.visible = false;
        continue;
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (!c.behind && c.vy > 0 && c.hops < E.n) {
        const y = this.edge(c.x) - c.size / 2;
        if (c.y > y && c.y - c.vy * dt <= y) {
          // it jumps off to the side, the second time lower
          c.hops++;
          c.y = y;
          c.vy *= -E.up * (0.7 + 0.6 * Math.random()); // not-look: not all alike
          c.vx = Math.sign(c.x || 1) * rnd(E.vx[0], E.vx[1]) + c.vx / 2;
          c.g = C.g;
          c.vs *= E.spin;
        }
      }
      c.size *= 1 + c.grow * dt;
      const back = c.behind && c.vy > 0 && c.y - c.vy * dt <= this.mouth + C.well.y && c.y > this.mouth + C.well.y && Math.abs(c.x) < C.well.x;
      if (back || (c.y > low + c.size && c.vy > 0) || Math.abs(c.x) > W / 2 + c.size) {
        c.on = s.visible = false;
        continue;
      }
      c.spin += c.vs * dt;
      c.tilt += c.vt * dt;
      s.visible = true;
      s.position.set(c.x, c.y);
      s.rotation = c.tilt;
      this.turn(c);
    }
  }
  /** bent towards the hat's mouth, smaller on the way; says whether it is in */
  private drawn(c: Coin, dt: number): boolean {
    const L = C.lure, dy = this.lure - c.y, d = Math.hypot(c.x, dy);
    if (d > L.reach) return false;
    c.vx -= (c.x / d) * L.a * dt;
    c.vy += (dy / d) * L.a * dt;
    c.size *= Math.exp(-dt * L.shrink);
    return d < L.gone;
  }
  /** the picture of this moment of its turn, drawn out to the width the coin has just now */
  private turn(c: Coin): void {
    const { s } = c, J = C.jet, k = (c.size / C.unit) * (c.born < Infinity ? lerp(J.young, 1, clamp01((c.born - c.y) / J.grown)) : 1), facing = Math.abs(Math.cos(c.spin - C.from));
    const lit = mixTint(c.dark, c.lit, facing);
    s.tint = !c.behind || !this.deep ? lit : mixTint(lit, C.back.night, C.back.dim * bell((c.y - this.dusk) / this.deep / 2 + 0.5)); // not-look: half of it over the title's middle
    if (c.star) {
      s.texture = this.star;
      s.scale.set(k * C.starK * Math.cos(c.spin), k * C.starK);
      return;
    }
    const a = mod(c.spin, Math.PI);
    let i = 0;
    while (i < edges.length && a > edges[i]) i++;
    i %= edges.length;
    s.texture = this.faces[i];
    const wide = (Math.abs(Math.cos(a)) + C.thick * Math.sin(a)) / C.wide[i];
    s.scale.set(k * Math.min(C.stretch[1], Math.max(C.stretch[0], wide)), k);
  }
  clear(): void {
    for (const c of this.all) c.on = c.s.visible = false;
    this.owed.jet = this.owed.rain = this.deep = 0;
    this.mouth = this.lure = Infinity;
  }
}
