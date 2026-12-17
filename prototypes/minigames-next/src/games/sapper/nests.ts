// The nests under the field: a gold ring for every hat a game may open. What came out of a hat flies into the next one; the
// nests of one kind light up together.
import { Container, Graphics } from "pixi.js";
import { tex } from "../../core/assets";
import { ring } from "../../fx/textures";
import type { Prize } from "../../design/catalog";
import { ease, palette } from "../../design/tokens";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { mote, stars, type Field } from "./field";
import { Body, light, move, Part, play } from "./parts";
import { flatOf, PrizeView } from "./prize";

const L = sapperLook, N = L.nests, T = L.toNest;

class Nest extends Body {
  readonly ringS = light(ring(), N.ring, N.ring);
  readonly prize = new PrizeView(N.icon, { x: 0, y: N.plate.y }).stand(0, -N.up);
  /** the smoke of a bomb in place of a prize */
  readonly smoke = new Part(tex(sapperArt.smoke[0]), 0, 0, N.icon, N.icon);
  constructor() {
    super({ label: "nest" });
    const hole = new Graphics().circle(0, 0, N.hole.r).fill({ color: palette[N.hole.color], alpha: N.hole.alpha });
    this.smoke.visible = false;
    this.addChild(new Part(tex(sapperArt.nest), 0, 0, N.size, N.size), hole, this.ringS, this.smoke, this.prize);
  }
}

export class Nests extends Container {
  private list: Nest[] = [];
  /** the copy on its way: one at a time */
  private flier = new Part(tex("ic_video"), 0, 0, L.prize.size, L.prize.size);
  /** the copy flies over everything: the scene puts it on its upper layer */
  readonly above = new Container({ label: "flier" });
  constructor(private field: Field) {
    super({ label: "nests" });
    for (let i = 0; i < N.n; i++) this.list.push(new Nest().stand(L.stage.w / 2 + (i - (N.n - 1) / 2) * N.step, N.y));
    this.addChild(...this.list);
    this.flier.visible = false;
    this.above.addChild(this.flier);
  }

  /** The prize's copy leaves (x, y) and lands in nest `i`. Returns when it is there. */
  take(tl: gsap.core.Timeline, at: number, p: Prize | null, i: number, from: { x: number; y: number }): number {
    const n = this.list[i], f = this.flier, end = at + T.time, peak = Math.min(from.y, n.y) - T.lift;
    if (this.field.still) {
      tl.call(() => this.fill(i, p), [], at);
      tl.fromTo(n.prize, { alpha: 0 }, { alpha: 1, duration: T.up, immediateRender: false }, at);
      return at + T.up;
    }
    tl.call(() => {
      f.show(tex(p ? flatOf(p) : sapperArt.smoke[i % sapperArt.smoke.length]), L.prize.size);
      f.rest();
      f.stand(from.x, from.y);
      f.visible = true;
    }, [], at);
    const to = { dx: n.x - from.x, dy: n.y - from.y };
    move(tl, f, at, T.time, { dx: to.dx }, "power1.inOut");
    move(tl, f, at, T.up, { dy: peak - from.y }, ease.out);
    move(tl, f, at + T.up, T.down, { dy: to.dy }, ease.in);
    move(tl, f, at, T.time, { k: T.k, deg: (i % 2 ? -1 : 1) * T.deg }, ease.wave);
    for (let k = 1; k <= T.trail; k++) tl.call(() => mote(this.field, f.x, f.y), [], at + (T.time * k) / (T.trail + 1));
    tl.call(() => {
      f.visible = false;
      this.fill(i, p);
      stars(this.field, n.x, n.y, T.sparks);
    }, [], end);
    play(tl, p ? n.prize : n.smoke, T.pop, end);
    play(tl, n.ringS, T.ring, end);
    play(tl, n, T.nest, end);
    return end;
  }
  private fill(i: number, p: Prize | null): void {
    const n = this.list[i];
    if (p) n.prize.show(p, this.field.shown());
    else n.smoke.visible = true;
  }
  /** These nests hold the same: they call to each other. */
  call(tl: gsap.core.Timeline, at: number, same: readonly number[]): void {
    for (const [t, k] of L.pair.beats) {
      const n = this.list[same[k]];
      if (!n) continue;
      if (!this.field.still) play(tl, n, L.pair.nest, at + t);
      play(tl, n.ringS, L.pair.ring, at + t);
    }
  }
  /** The nests breathe while the pair waits for its third. */
  breathe(tl: gsap.core.Timeline, at: number): void {
    const H = L.hush.nest;
    this.list.forEach((n, i) => {
      for (const b of L.hush.beats) {
        const t = at + b + i * H.lag;
        move(tl, n, t, H.in, { k: H.k }, ease.wave);
        move(tl, n, t + H.in, H.out, { k: 1 }, ease.wave);
        tl.set(n.ringS, { alpha: H.alpha }, t);
        move(tl, n.ringS, t, H.in + H.out, { alpha: 0 }, ease.out);
      }
    });
  }
  /** Empty for a new game. */
  empty(tl: gsap.core.Timeline, at: number): void {
    this.list.forEach((n) => {
      for (const c of [n.prize, n.smoke]) if (c.visible) play(tl, c, L.fresh.nest, at);
      tl.call(() => {
        n.prize.hide();
        n.smoke.visible = false;
        n.smoke.rest();
      }, [], at + L.fresh.nest[0][1]);
    });
  }
}
