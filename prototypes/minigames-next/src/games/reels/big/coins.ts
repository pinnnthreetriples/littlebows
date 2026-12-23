// The coins of a big win: thrown up from the lower corners, falling from above, a few so near that the eye does not see them sharp. A coin
// turns in space: eight pictures of a quarter turn, the rest are the same ones mirrored. A pool made once; a frame only moves it.
import { Container, Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { lerp, TAU } from "../../../fx/curves";
import { scaled } from "../../../fx/particles";
import { part } from "../parts";

const C = bigLook.coins, W = reelsLook.stage.w, HALF = Math.PI / 2, STEPS = C.faces.length - 1;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

class Coin {
  on = false;
  x = 0; y = 0; vx = 0; vy = 0; g = 0;
  size = 1; spin = 0; vs = 0; tilt = 0; vt = 0;
  star = false;
  constructor(readonly s: Sprite, readonly behind: boolean, readonly near: boolean) {}
}

export class Coins {
  /** what flies behind the plate, what flies over the whole machine */
  readonly back = new Container({ label: "bigCoinsBack" });
  readonly front = new Container({ label: "bigCoins" });
  private readonly all: Coin[] = [];
  private readonly faces: Texture[] = C.faces.map((n) => part(n));
  private readonly blurred: Texture[] = C.near.map((n) => part(n));
  private readonly star = part("rb_star");
  /** what is owed of each kind: they come by the time, not by the frame */
  private readonly owed = { jet: 0, rain: 0, close: 0 };
  private side = 1;
  private flown = 0;
  /** half the field's height */
  half = 1;
  constructor() {
    this.back.eventMode = this.front.eventMode = "none";
    const nears = Math.ceil(C.close.rate[C.close.rate.length - 1]) * 2;
    for (let i = 0; i < C.most; i++) {
      const s = new Sprite(this.faces[0]), near = i >= C.most - nears, behind = !near && i < C.most * C.back.share;
      s.anchor.set(0.5);
      s.visible = false;
      (behind ? this.back : this.front).addChild(s);
      this.all.push(new Coin(s, behind, near));
    }
  }
  private take(behind: boolean, near = false): Coin | null {
    for (const c of this.all) if (!c.on && c.behind === behind && c.near === near) return c;
    return null;
  }
  private put(c: Coin | null, x: number, y: number, vx: number, vy: number, size: number, g: number): void {
    if (!c) return;
    c.on = true;
    c.x = x;
    c.y = y;
    c.vx = vx;
    c.vy = vy;
    c.g = g;
    c.size = size * (c.behind ? C.back.k : 1);
    c.spin = Math.random() * TAU;
    c.vs = rnd(C.spin, C.spinMax) * (Math.random() < 0.5 ? -1 : 1);
    c.tilt = rnd(-C.tilt, C.tilt);
    c.vt = rnd(-C.turn, C.turn);
    c.star = !c.near && this.flown++ % C.starEvery === 0;
    c.s.tint = c.behind ? C.back.tint : 0xffffff; // not-look: no tint
    c.s.alpha = c.near ? C.close.a : 1;
  }
  /** a handful thrown out of a point */
  burst(x: number, y: number, n: number, behind = false): void {
    const B = C.burst;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const a = rnd(-B.spread, B.spread) - HALF, v = rnd(B.v, B.vMax);
      this.put(this.take(behind || i % 2 === 0), x + Math.cos(a) * B.r, y + Math.sin(a) * B.r, Math.cos(a) * v, Math.sin(a) * v, rnd(B.size, B.sizeMax), C.g);
    }
  }
  /** they come all the time; `tier`: how many */
  pour(dt: number, tier: number, k: number): void {
    const { owed } = this, J = C.jet, R = C.rain, N = C.close, few = scaled(100) / 100;
    owed.jet += dt * J.rate[tier] * few * k;
    owed.rain += dt * R.rate[tier] * few * k;
    owed.close += dt * N.rate[tier] * k;
    for (; owed.jet >= 1; owed.jet--) {
      this.side = -this.side;
      const behind = Math.random() < C.back.share;
      this.put(this.take(behind), this.side * J.x, this.half + J.y * Math.random(), -this.side * rnd(J.vx, behind ? J.vxMax : J.side), -rnd(J.vy, J.vyMax), rnd(J.size, J.sizeMax), C.g);
    }
    for (; owed.rain >= 1; owed.rain--) {
      const u = Math.random(), x = rnd(-W / 2, W / 2);
      this.put(this.take(Math.abs(x) < C.clear), x, -this.half - C.over, rnd(-R.vx, R.vx), lerp(R.vy, R.vyMax, u), lerp(R.size, R.sizeMax, u), C.g / 4);
    }
    for (; owed.close >= 1; owed.close--) {
      const d = Math.random() < 0.5 ? -1 : 1;
      this.put(this.take(false, true), d * rnd(N.x, N.xMax), -this.half - C.over - N.size, -d * R.vx, rnd(N.vy, N.vyMax), rnd(N.size, N.sizeMax), C.g / 4);
    }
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
      if (c.y > low + c.size && c.vy > 0) {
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
  /** the picture of this moment of its turn */
  private turn(c: Coin, left: number): void {
    const cos = Math.cos(c.spin), flat = Math.abs(cos), { s } = c, k = (c.size * left) / C.unit;
    if (c.star) {
      s.texture = this.star;
      s.scale.set(k * C.starK * cos, k * C.starK);
      return;
    }
    const side = cos * Math.sin(c.spin) < 0 ? -1 : 1;
    if (c.near) {
      s.texture = this.blurred[flat > 0.5 ? 0 : 1];
      s.scale.set(k * side, k);
      return;
    }
    const a = Math.acos(flat), i = Math.round((a / HALF) * STEPS);
    s.texture = this.faces[i];
    // between two pictures it narrows by itself, as long as its face is seen
    const own = Math.cos((i / STEPS) * HALF);
    s.scale.set(k * side * (own > 0.5 ? flat / own : 1), k);
  }
  clear(): void {
    for (const c of this.all) c.on = c.s.visible = false;
    this.owed.jet = this.owed.rain = this.owed.close = 0;
  }
}
