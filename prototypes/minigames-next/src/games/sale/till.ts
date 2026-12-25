// The capsule of the discount's stage, the same as the counters of the main screen: violet glass in a thick gold rim. It holds one thing at a time (the price,
// what is missing for it, how many attempts are left), is as wide as that and springs to each new width; a blow makes it jump. And the tickets that are
// paid: they leap out of it one by one, turn in the air and fall into the chests. All of it is made ahead; a frame writes only places and sizes.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { abcLook } from "../../design/parts/reelsAbc";
import { prizeLook } from "../../design/parts/reelsPrize";
import { clamp01, springStep } from "../../fx/curves";
import { ATLAS_RES } from "../../ui/pixi/atlas";
import { capsule, type Frame } from "../../ui/pixi/frames";
import { smooth } from "../../ui/pixi/smooth";
import { middle } from "../reels/parts";

const T = prizeLook.till, F = T.fare, PX = reelsLook.sale.px, NEAR = 0.05; // not-look: units that nobody sees

const tickets = new Map<number, Texture>();
/** The app's ticket for a place where it stands no bigger than `px` of the screen: from its big picture at once its edge is all steps. As sharp on a weak phone. */
export function ticket(px: number, x: number, k: number): Sprite {
  let t = tickets.get(px);
  if (!t) {
    const [w, h] = reelsLook.size.ic_ticket!, fine = (px * 2) / ATLAS_RES, p = smooth("ic_ticket", fine, fine); // not-look: two dots of the picture a px at every level
    tickets.set(px, (t = new Texture({ source: p.source, frame: p.frame, orig: new Rectangle(0, 0, w, h) })));
  }
  return middle(t, x, 0, k);
}

/** its pictures at every size the capsule and what stands in it ask for, one a step */
export const ticketBakes = (): (() => void)[] => [F.px, prizeLook.price.ticket.px, prizeLook.lack.head.px, abcLook.ticket.px].map((px) => () => void ticket(px, 0, 1)); // not-look: only the picture is wanted

/** what may stand in it, how wide that is, units */
export interface Held extends Container { readonly wide: number }

export class Till extends Container {
  private readonly body = new Container();
  private frame: Frame | null = null;
  private held: readonly Held[] = [];
  /** how wide it is, how quickly that changes */
  private w = 0;
  private v = 0;
  /** how it gives under a blow: units down, units a second */
  private y0 = 0;
  private vy = 0;
  constructor() {
    super({ label: "till" });
    this.eventMode = "none";
    this.addChild(this.body);
  }
  /** its glass and rim, drawn once */
  make(): void {
    this.frame = capsule(T.least / PX, T.h / PX);
    this.frame.scale.set(PX);
    this.body.addChildAt(this.frame, 0);
  }
  /** what may stand in it; of those that are seen the first one says how wide it is */
  hold(...held: Held[]): void {
    this.held = held;
    this.body.addChild(...held);
    this.still();
  }
  private get goal(): number {
    for (const c of this.held) if (c.visible) return Math.max(T.least, c.wide + 2 * T.pad);
    return this.w;
  }
  get wide(): number {
    return this.w;
  }
  /** as wide as it is to be, at once */
  still(): void {
    this.w = this.goal;
    this.v = this.y0 = this.vy = 0;
    this.lay();
    this.bend();
  }
  /** a blow from above, units a second (below 0: from under it) */
  jolt(v: number): void {
    this.vy += v;
  }
  private lay(): void {
    this.frame?.resize(this.w / PX, T.h / PX);
    this.frame?.position.set(-this.w / 2, -T.h / 2);
  }
  private bend(): void {
    const k = (this.y0 / T.h) * T.dip.squash;
    this.body.y = this.y0;
    this.body.scale.set(1 + k, 1 - k); // not-look: its own size and what the blow does to it
  }
  step(real: number): void {
    const dt = springStep(real), to = this.goal, S = T.spring, D = T.dip;
    if (to !== this.w || this.v) {
      this.v += ((to - this.w) * S[0] - this.v * S[1]) * dt;
      this.w += this.v * dt;
      if (Math.abs(to - this.w) < NEAR && Math.abs(this.v) < 1) {
        this.w = to;
        this.v = 0;
      }
      this.lay();
    }
    if (!this.y0 && !this.vy) return;
    this.vy -= (this.y0 * D.pull + this.vy * D.drag) * dt;
    this.y0 = Math.max(-D.most, Math.min(D.most, this.y0 + this.vy * dt));
    if (Math.abs(this.y0) < NEAR && Math.abs(this.vy) < 1) this.y0 = this.vy = 0;
    this.bend();
  }
}

/** a ticket's way: when it leaves, from where, how quick, how it turns */
interface Way { t: number; x: number; y: number; vx: number; vy: number; turn: number; s: number }

/** The paid tickets in the air. */
export class Fare extends Container {
  private readonly all: Sprite[];
  private readonly ways: Way[];
  private n = 0;
  constructor(private readonly fell: (x: number, y: number) => void) {
    super({ label: "fare" });
    this.eventMode = "none";
    this.all = Array.from({ length: F.most }, () => this.addChild(ticket(F.px, 0, F.k)));
    this.ways = this.all.map(() => ({ t: 0, x: 0, y: 0, vx: 0, vy: 0, turn: 0, s: 1 }));
    this.away();
  }
  /** One more leaps from (x, y) after `wait` s and falls to (tx, ty) in `s`. */
  go(wait: number, x: number, y: number, tx: number, ty: number, s: number): void {
    if (this.n >= this.all.length) return;
    const w = this.ways[this.n], sp = this.all[this.n++];
    w.t = -wait;
    w.s = s;
    w.x = x;
    w.y = y;
    w.vx = (tx - x) / s;
    w.vy = (ty - y) / s - (F.g * s) / 2;
    w.turn = this.n % 2 ? 1 : -1;
    sp.visible = false;
    this.visible = true;
  }
  /** none is in the air any more */
  away(): void {
    this.n = 0;
    this.visible = false;
    for (const s of this.all) s.visible = false;
  }
  step(dt: number): void {
    if (!this.visible) return;
    let live = false;
    for (let i = 0; i < this.n; i++) {
      const w = this.ways[i], s = this.all[i], was = w.t;
      if (was >= w.s) continue;
      const t = (w.t += dt), u = clamp01(t / w.s);
      live = true;
      s.visible = t > 0 && t < w.s;
      if (was < w.s && t >= w.s) this.fell(w.x + w.vx * w.s, w.y + w.vy * w.s + (F.g * w.s * w.s) / 2);
      if (!s.visible) continue;
      // out of the counter's own ticket: as big as that at first; it grows to the middle of its way and is small as it falls in
      const k = F.k * (u < F.top ? 1 + (F.grow - 1) * (u / F.top) : F.grow + (F.end - F.grow) * ((u - F.top) / (1 - F.top)) ** 2);
      s.position.set(w.x + w.vx * t, w.y + w.vy * t + (F.g * t * t) / 2);
      s.rotation = w.turn * F.lean * Math.sin(u * Math.PI);
      s.scale.set(k * Math.cos(u * F.turns * 2 * Math.PI), k);
    }
    if (!live) this.away();
  }
}
