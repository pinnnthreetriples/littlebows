// What was won in flight: stars and coins that pour out of the winning symbols into the arch's counter while it counts, then the stars from
// the counter to the wallet. A pool of sprites on bowed paths, each with a tail of light, each a function of the time since its start.
import { Container, type Sprite, Texture } from "pixi.js";
import { tex } from "../../core/assets";
import { reelsLook } from "../../design/parts/reels";
import { winLook } from "../../design/parts/reelsWin";
import { clamp01, lerp, smooth } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import { smooth as small } from "../../ui/pixi/smooth";
import { burst, middle, spr } from "./parts";

const P = winLook.pour, H = winLook.home, STAR = reelsLook.size.rl_star![0], C = reelsLook.arch.counter;
interface Point { readonly x: number; readonly y: number }
type Kind = "none" | "pour" | "home";
/** `t`: s since it left (below 0: it waits); its way is a bow through `mx`, `my` */
interface Item { s: Sprite; tail: Sprite; kind: Kind; t: number; n: number; coin: boolean; k: number; x0: number; y0: number; mx: number; my: number; x1: number; y1: number }

export class Flock extends Container {
  private readonly items: Item[] = [];
  /** their tails, for the layer of light under them */
  readonly tails = new Container({ label: "flockTails" });
  private first: (() => void) | null = null;
  private from: ((n: number) => Point) | null = null;
  private came: (() => void) | null = null;
  /** where what the winners give falls, how wide */
  private to: Point = C;
  private spread: number = P.endX;
  private fast = 1;
  private busy = false;
  /** drawn small: whole pixels at its edge */
  private readonly star = small("rl_star", P.star, P.star);
  constructor(private readonly sparks: Emitter) {
    super({ label: "flock" });
    this.eventMode = this.tails.eventMode = "none";
    for (let i = 0; i < winLook.flock.pool; i++) {
      const s = middle(Texture.EMPTY), tail = spr("rl_fm_streak");
      tail.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
      tail.blendMode = "add";
      s.visible = tail.visible = false;
      this.items.push({ s, tail, kind: "none", t: 0, n: 0, coin: false, k: 1, x0: 0, y0: 0, mx: 0, my: 0, x1: 0, y1: 0 });
      this.tails.addChild(tail);
      this.addChild(s);
    }
  }
  private take(kind: Kind, t: number, n: number, coin: boolean): Item | null {
    for (const o of this.items) {
      if (o.kind !== "none") continue;
      o.kind = kind;
      o.t = t;
      o.n = n;
      o.coin = coin;
      o.s.texture = coin ? tex("fx_coin") : this.star;
      o.k = (coin ? P.coin : STAR) / o.s.texture.orig.width;
      this.busy = this.visible = this.tails.visible = true;
      return o;
    }
    return null;
  }
  /** `first`: called when the first of them has come; `stars`: how many were won */
  fly(x: number, y: number, toX: number, toY: number, first: () => void, stars: number): void {
    this.first?.();
    this.first = first;
    const [, n, size, lag] = H.by[Math.max(0, H.by.filter((b) => stars >= b[0]).length - 1)];
    for (let i = 0; i < n; i++) {
      const o = this.take("home", -H.wait - i * lag, i, false);
      if (!o) break;
      // out of the plate's two ends, never over its digits, then in two arcs that meet in the wallet
      const down = toY > y, right = i % 2;
      o.x0 = x + (Math.random() - 0.5) * 2 * H.spread + (down ? (right ? H.aside : -H.aside) : 0);
      o.y0 = y + (down ? H.low : 0);
      o.k *= size * lerp(1 - H.differ, 1 + H.differ, Math.random());
      o.x1 = toX;
      o.y1 = toY;
      o.mx = down ? H.edge[right] + H.vary * (Math.random() - 0.5) : lerp(o.x0, toX, 0.5) + (i % 2 ? 1 : -0.5) * H.bow * Math.random();
      o.my = down ? y + lerp(H.under[0], H.under[1], Math.random()) : lerp(y, toY, 0.5) - H.bow / 2;
    }
  }
  /** `n` of them leave the winners; the last one is there in `s` seconds, with the last number of the sum; `from`: where the next one is; `came`: one has fallen into the counter, or where `to` says, so far from its middle, on either side; `quick`: how much sooner */
  pour(n: number, s: number, from: (n: number) => Point, came: () => void, to: Point = C, spread: number = P.endX, quick = 1): void {
    this.from = from;
    this.to = to;
    this.spread = spread;
    this.came = came;
    this.fast = quick;
    const all = Math.max(P.leaveS, s * quick - P.s);
    for (let i = 0; i < n; i++) this.take("pour", (-i * all) / n, i, i % 2 === 1);
  }
  /** s until the last of them is in the wallet */
  get left(): number {
    let s = 0;
    for (const o of this.items) if (o.kind === "home") s = Math.max(s, H.s - o.t);
    return s;
  }
  /** the counter is hurried: what has not left stays, what flies comes sooner */
  rush(): void {
    this.fast = P.fast;
    for (const o of this.items) if (o.kind === "pour" && o.t < 0) o.kind = "none";
  }
  step(dt: number): void {
    if (!this.busy) return;
    this.busy = false;
    for (let i = 0; i < this.items.length; i++) {
      const o = this.items[i];
      if (o.kind === "none") continue;
      this.busy = true;
      const was = o.t;
      o.t += dt * (o.kind === "pour" ? this.fast : 1);
      if (o.t < 0) continue;
      if (was < 0 && o.kind === "pour") this.leave(o);
      this.move(o);
    }
    this.visible = this.tails.visible = this.busy;
  }
  private leave(o: Item): void {
    const at = this.from!(o.n), side = o.n % 2 ? 1 : -1;
    o.x0 = at.x;
    o.y0 = at.y - P.from;
    o.x1 = this.to.x + side * (this.spread - P.vary * Math.random());
    o.y1 = this.to.y;
    o.mx = lerp(o.x0, o.x1, 0.3) + side * P.side * (0.4 + Math.random()); // not-look: they differ
    o.my = o.y0 + lerp(P.lift[0], P.lift[1], Math.random()) * (o.y0 - o.y1 > P.lift[1] ? 1 : -1);
  }
  private move(o: Item): void {
    const pour = o.kind === "pour", Q = pour ? P : H, u = clamp01(o.t / Q.s), { s, tail } = o;
    if (u >= 1) return this.come(o);
    const e = Math.pow(u, Q.rush), a = (1 - e) * (1 - e), b = 2 * e * (1 - e), c = e * e;
    s.visible = tail.visible = true;
    s.position.set(a * o.x0 + b * o.mx + c * o.x1, a * o.y0 + b * o.my + c * o.y1);
    const vx = (1 - e) * (o.mx - o.x0) + e * (o.x1 - o.mx), vy = (1 - e) * (o.my - o.y0) + e * (o.y1 - o.my), born = smooth(0, Q.born, u), k = Q.k * o.k * lerp(1, Q.end, Math.pow(e, Q.thin)) * born, go = Math.min(1, 2 * e); // not-look: the first moments
    s.scale.set(o.coin ? k * Math.cos(o.t * P.flip + o.n) : k, k);
    s.rotation = o.coin ? 0 : o.n + P.spin * o.t;
    tail.position.copyFrom(s.position);
    tail.rotation = Math.atan2(vy, vx);
    tail.scale.set(Q.tail * go, Q.tailH * (0.5 + go / 2));
    tail.alpha = Q.tailA * go;
  }
  private come(o: Item): void {
    const pour = o.kind === "pour";
    o.kind = "none";
    o.s.visible = o.tail.visible = false;
    if (pour) return this.came?.();
    burst(this.sparks, o.x1, o.y1, H.sparks);
    this.first?.();
    this.first = null;
    this.landed?.();
  }
  /** a star has come to the wallet */
  landed: (() => void) | null = null;
}
