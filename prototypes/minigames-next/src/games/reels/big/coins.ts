// The coins of a big win: thrown up from the lower corners, falling from above, a few thrown past the player at a blow. A coin turns in
// space: eight painted pictures of a half turn, the other half is the same (it has a star on both sides). A pool made once; a frame only moves it.
import { Container, Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { D2R, lerp, mod, TAU } from "../../../fx/curves";
import { scaled } from "../../../fx/particles";
import { part } from "../parts";

const C = bigLook.coins, W = reelsLook.stage.w, HALF = Math.PI / 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** the angles from which on the next picture is nearer */
const edges = C.at.map((a, i) => ((a + (C.at[i + 1] ?? 180)) / 2) * D2R); // not-look: a half turn ends where it began

class Coin {
  on = false;
  x = 0; y = 0; vx = 0; vy = 0; g = 0;
  size = 1; grow = 0; spin = 0; vs = 0; tilt = 0; vt = 0;
  star = false;
  constructor(readonly s: Sprite, readonly behind: boolean) {}
}

export class Coins {
  /** what flies behind the title and the plate, what flies over the whole machine */
  readonly back = new Container({ label: "bigCoinsBack" });
  readonly front = new Container({ label: "bigCoins" });
  private readonly all: Coin[] = [];
  private readonly faces: Texture[] = C.faces.map((n) => part(n));
  private readonly star = part("rb_star");
  /** what is owed of each kind: they come by the time, not by the frame */
  private readonly owed = { jet: 0, rain: 0 };
  private side = 1;
  private flown = 0;
  /** how much of them is seen: in the hush they go out */
  private seen = 1;
  /** half the field's height */
  half = 1;
  /** what must be read: from where to where nothing flies before it */
  private top = 0;
  private bottom = 0;
  private wide = 0;
  constructor() {
    this.back.eventMode = this.front.eventMode = "none";
    for (let i = 0; i < C.most; i++) {
      const s = new Sprite(this.faces[0]), behind = i % 2 === 0;
      s.anchor.set(0.5);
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
    c.spin = Math.random() * TAU;
    c.vs = rnd(C.spin, C.spinMax) * (Math.random() < 0.5 ? -1 : 1);
    c.tilt = rnd(-C.tilt, C.tilt);
    c.vt = rnd(-C.turn, C.turn);
    c.star = this.flown++ % C.starEvery === 0;
    c.s.tint = c.behind ? C.back.tint : 0xffffff; // not-look: no tint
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
  /** a few that fly past the player: they start at the title's edge, away from it */
  close(y: number, n: number, rx: number, ry: number): void {
    const N = C.close;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const a = (i / m) * TAU + Math.random(), v = rnd(N.v, N.vMax), c = this.put(false, Math.cos(a) * rx * N.r * 2, y + Math.sin(a) * ry * 2, Math.cos(a) * v, Math.sin(a) * v, rnd(N.size, N.sizeMax), C.g / 4, N.grow);
      if (!c || c.behind) continue;
      c.vs *= N.spin;
      c.star = false;
    }
  }
  /** a beat: a handful out of both lower corners */
  jump(n: number): void {
    const B = C.beat;
    for (let i = 0, m = scaled(n * 2); i < m; i++) {
      const d = i % 2 ? 1 : -1, a = -HALF - d * (B.lean + rnd(-B.spread, B.spread)), v = rnd(B.v, B.vMax);
      this.put(false, d * B.x, this.half + B.y, Math.cos(a) * v, Math.sin(a) * v, rnd(B.size, B.sizeMax), C.g);
    }
  }
  /** they come all the time; `tier`: how many */
  pour(dt: number, tier: number, k: number): void {
    const { owed } = this, J = C.jet, R = C.rain, few = scaled(100) / 100;
    owed.jet += dt * J.rate[tier] * few * k;
    owed.rain += dt * R.rate[tier] * few * k;
    for (; owed.jet >= 1; owed.jet--) {
      this.side = -this.side;
      const behind = Math.random() < C.back.share;
      this.put(behind, this.side * J.x, this.half + J.y * Math.random(), -this.side * rnd(J.vx, behind ? J.vxMax : J.side), -rnd(J.vy, J.vyMax), rnd(J.size, J.sizeMax), C.g);
    }
    for (; owed.rain >= 1; owed.rain--) {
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
  /** `out`: how far they have gone into a point, 0..1 (the end of it all) */
  step(dt: number, out: number, px: number, py: number): void {
    const low = this.half + C.foot, u = 1 - Math.exp(-bigLook.gather.coinPull * out * dt);
    for (let i = 0; i < this.all.length; i++) {
      const c = this.all[i], { s } = c;
      if (!c.on) continue;
      c.vy += c.g * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (out > 0) {
        c.x = lerp(c.x, px, u);
        c.y = lerp(c.y, py, u);
      }
      c.size *= 1 + c.grow * dt;
      if ((c.y > low + c.size && c.vy > 0) || c.size > C.close.most || Math.abs(c.x) > W / 2 + c.size) {
        c.on = s.visible = false;
        continue;
      }
      c.spin += c.vs * dt;
      c.tilt += c.vt * dt;
      s.visible = true;
      s.position.set(c.x, c.y);
      s.rotation = c.tilt;
      this.turn(c, 1 - out);
    }
  }
  /** the picture of this moment of its turn, drawn out to the width the coin has just now */
  private turn(c: Coin, left: number): void {
    const { s } = c, k = (c.size * left) / C.unit;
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
    this.owed.jet = this.owed.rain = 0;
  }
}
