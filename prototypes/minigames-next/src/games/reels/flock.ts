// What was won in flight: stars and coins that pour out of the winning symbols into the arch's counter while it counts, then the stars from
// the counter to the wallet, volley after volley down the gap between the first two reels, each a blow on the wallet. A pool of sprites on bowed paths, each with a tail of light, each a function of the time since its start.
import { Container, type Sprite } from "pixi.js";
import { tex } from "../../core/assets";
import { reelsLook } from "../../design/parts/reels";
import { seamsLook } from "../../design/parts/reelsSeams";
import { winLook } from "../../design/parts/reelsWin";
import { clamp01, lerp, outCubic, smooth } from "../../fx/curves";
import type { Emitter } from "../../fx/particles";
import { smooth as small } from "../../ui/pixi/smooth";
import { blink, burst, middle } from "./parts";
import { light } from "./win/lights";

const P = winLook.pour, H = winLook.home, STAR = reelsLook.size.rl_star![0], C = reelsLook.arch.counter, D = reelsLook.console;
/** the middle of the wallet's window */
const WELL = ((D.drums.stars.left + D.drums.stars.right) / 2) * D.k; // not-look: halfway
interface Point { readonly x: number; readonly y: number }
type Kind = "none" | "pour" | "home";
/** the first of its volley strikes the wallet for all of it, the last volley's one hardest */
type Lead = "no" | "volley" | "last";
/** `t`: s since it left (below 0: it waits); its way is a bow through `mx`, `my`, on the way home then through `nx`, `ny` */
interface Item { s: Sprite; tail: Sprite; kind: Kind; lead: Lead; t: number; n: number; coin: boolean; k: number; x0: number; y0: number; mx: number; my: number; nx: number; ny: number; x1: number; y1: number }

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
  /** how long one flies home now, s */
  private homeS: number = H.s;
  /** the ring that runs out of the wallet as the last one strikes it, s since then */
  private readonly ring = middle(light("hoop"));
  private rang = Infinity;
  /** drawn small: whole pixels at its edge */
  private readonly star = small("rl_star", P.star, P.star);
  constructor(private readonly sparks: Emitter) {
    super({ label: "flock" });
    this.eventMode = this.tails.eventMode = "none";
    this.visible = this.tails.visible = false;
    for (let i = 0; i < winLook.flock.pool; i++) {
      const s = blink(this.star), tail = blink("rl_fm_streak");
      tail.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
      tail.blendMode = "add";
      s.visible = tail.visible = false;
      this.items.push({ s, tail, kind: "none", lead: "no", t: 0, n: 0, coin: false, k: 1, x0: 0, y0: 0, mx: 0, my: 0, nx: 0, ny: 0, x1: 0, y1: 0 });
      this.tails.addChild(tail);
      // the first of a volley over all that follow it
      this.addChildAt(s, 0);
    }
    this.ring.blendMode = "add";
    this.ring.tint = H.ring.tint;
    this.ring.visible = false;
    this.tails.addChild(this.ring);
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
  /** the first of a volley is a star, never a coin. `first`: called when the first of them has come; `stars`: how many were won: the more, the more volleys and the fuller; a few of them are as many as they are */
  fly(x: number, y: number, toX: number, toY: number, first: () => void, stars: number, quick = false): void {
    this.first?.();
    this.first = first;
    this.swift = 1;
    let row: (typeof H.by)[number] = H.by[0];
    for (const b of H.by) if (stars >= b[0]) row = b;
    const [, volleys, each, size, coins, gap] = row, [quickS, quickK] = H.quick, k = quick ? quickK : 1, n = Math.min(volleys * each, stars), last = Math.ceil(n / each) - 1, [slow, brisk] = H.hasten;
    this.homeS = quick ? quickS : H.s;
    for (let i = 0; i < n; i++) {
      // quicker and quicker: a pause is so much of `gap`, all of them together as long as before
      const v = Math.floor(i / each), m = i % each, late = v * gap * (last > 1 ? lerp(slow, (slow + brisk) / 2, (v - 1) / (last - 1)) : 1), o = this.take("home", -(late + (v === last && v ? H.hold : 0) + m * H.lag) * k, v, coins > 0 && m > 0 && i % coins === coins - 1);
      if (!o) break;
      // across the way they lie side by side, in no order; the first one is the biggest and flies in the middle, each behind it is smaller
      const side = m ? (((m * H.scatter) % 1) * 2 - 1) * H.wide : 0; // not-look: to both sides
      o.lead = m ? "no" : v === last ? "last" : "volley";
      if (o.coin) o.k *= H.coin / P.coin;
      o.k *= size * (m ? lerp(H.sizes[1] * H.next, H.sizes[0], (m - 1) / Math.max(1, each - 2)) : H.sizes[1]); // not-look: from the second one to the last
      o.x0 = x + H.aside + side * H.spread;
      o.y0 = y + H.low;
      o.x1 = toX;
      o.y1 = toY;
      o.mx = H.bend[0] + side;
      o.my = y + H.under;
      o.nx = H.bend[1] + side;
      o.ny = toY - H.over;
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
    for (const o of this.items) if (o.kind === "home") s = Math.max(s, this.homeS - o.t);
    return s;
  }
  private swift = 1;
  /** those on their way home are hurried */
  hasten(): void {
    this.swift = seamsLook.stars;
  }
  /** the counter is hurried: what has not left stays, what flies comes sooner */
  rush(): void {
    this.fast = P.fast;
    for (const o of this.items) if (o.kind === "pour" && o.t < 0) o.kind = "none";
  }
  step(dt: number): void {
    if (!this.busy) return;
    this.busy = this.ripple(dt);
    for (let i = 0; i < this.items.length; i++) {
      const o = this.items[i];
      if (o.kind === "none") continue;
      this.busy = true;
      const was = o.t;
      o.t += dt * (o.kind === "pour" ? this.fast : this.swift);
      if (o.t < 0) continue;
      if (was < 0 && o.kind === "pour") this.leave(o);
      this.move(o);
    }
    this.visible = this.tails.visible = this.busy;
  }
  private leave(o: Item): void {
    const at = this.from!(o.n), side = o.n % 2 ? 1 : -1;
    o.x0 = at.x;
    o.y0 = at.y;
    o.x1 = this.to.x + side * (this.spread - P.vary * Math.random());
    o.y1 = this.to.y;
    o.mx = lerp(o.x0, o.x1, 0.3) + side * P.side * (0.4 + Math.random()); // not-look: they differ
    o.my = o.y0 + lerp(P.lift[0], P.lift[1], Math.random()) * (o.y0 - o.y1 > P.lift[1] ? 1 : -1);
  }
  /** the ring of the last one; is it still there? */
  private ripple(dt: number): boolean {
    const { ring } = this, R = H.ring;
    this.rang += dt;
    const u = this.rang / R.s;
    ring.visible = u < 1;
    if (!ring.visible) return false;
    ring.scale.set(lerp(R.from, R.to, outCubic(u)));
    ring.alpha = R.a * (1 - u) ** 2;
    return true;
  }
  private move(o: Item): void {
    const pour = o.kind === "pour", Q = pour ? P : H, u = clamp01(o.t / (pour ? P.s : this.homeS)), { s, tail } = o;
    if (u >= 1) return this.come(o);
    const e = Math.pow(u, Q.rush), f = 1 - e;
    s.visible = tail.visible = true;
    let vx = 0, vy = 0;
    if (pour) {
      s.position.set(f * f * o.x0 + 2 * f * e * o.mx + e * e * o.x1, f * f * o.y0 + 2 * f * e * o.my + e * e * o.y1);
      vx = f * (o.mx - o.x0) + e * (o.x1 - o.mx);
      vy = f * (o.my - o.y0) + e * (o.y1 - o.my);
    } else {
      const a = f * f * f, b = 3 * f * f * e, c = 3 * f * e * e, d = e * e * e; // not-look: a bow with two bends
      s.position.set(a * o.x0 + b * o.mx + c * o.nx + d * o.x1, a * o.y0 + b * o.my + c * o.ny + d * o.y1);
      vx = f * f * (o.mx - o.x0) + 2 * f * e * (o.nx - o.mx) + e * e * (o.x1 - o.nx);
      vy = f * f * (o.my - o.y0) + 2 * f * e * (o.ny - o.my) + e * e * (o.y1 - o.ny);
    }
    const born = smooth(0, Q.born, u), k = Q.k * o.k * lerp(1, Q.end, Math.pow(e, Q.thin)) * born, go = Math.min(1, 2 * e), out = pour ? 0 : clamp01((e - H.tailOut[0]) / (H.tailOut[1] - H.tailOut[0])); // not-look: the first moments
    const c = Math.cos(o.t * P.flip + o.n);
    s.scale.set(o.coin ? k * (c < 0 ? Math.min(c, -P.edge) : Math.max(c, P.edge)) : k, k);
    s.rotation = o.coin ? 0 : o.n + P.spin * o.t;
    tail.position.copyFrom(s.position);
    tail.rotation = Math.atan2(vy, vx);
    tail.scale.set(Q.tail * go, Q.tailH * (0.5 + go / 2) * lerp(1, H.tailThin, out));
    tail.alpha = Q.tailA * go * (1 - out * out) * (pour || o.lead !== "no" ? 1 : H.tailRest);
    tail.visible = out < 1;
  }
  private come(o: Item): void {
    const pour = o.kind === "pour";
    o.kind = "none";
    o.s.visible = o.tail.visible = false;
    if (pour) return this.came?.();
    this.first?.();
    this.first = null;
    if (o.lead === "no") return;
    const last = o.lead === "last";
    burst(this.sparks, o.x1, o.y1, last ? H.last : H.sparks);
    if (last) {
      this.rang = 0;
      this.ring.position.set(WELL, o.y1);
    }
    this.landed?.(last);
  }
  /** a volley has struck the wallet; is it the last one? */
  landed: ((last: boolean) => void) | null = null;
}
