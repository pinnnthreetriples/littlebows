// The nests under the field: a gold ring for every hat a game may open. What came out of a hat flies into the next one
// (show.ts); the nests of one kind light up together.
import { Container, Graphics } from "pixi.js";
import { tex } from "../../core/assets";
import { cue } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { ring } from "../../fx/textures";
import type { Prize } from "../../design/catalog";
import { ease, palette } from "../../design/tokens";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { mote, stars, type Field } from "./field";
import { Body, light, move, Part, play } from "./parts";
import { PrizeView } from "./prize";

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
  /** the smoke of a bomb on its way */
  private flier = new Part(tex("ic_video"), 0, 0, L.prize.size, L.prize.size);
  /** it flies over everything: the field puts it on its upper layer */
  readonly above = new Container({ label: "flier" });
  constructor(private field: Field) {
    super({ label: "nests" });
    for (let i = 0; i < N.n; i++) this.list.push(new Nest().stand(L.stage.w / 2 + (i - (N.n - 1) / 2) * N.step, N.y));
    this.addChild(...this.list);
    this.flier.visible = false;
    this.above.addChild(this.flier);
  }

  /** where the prize of nest `i` stands */
  spot(i: number): { x: number; y: number } {
    const n = this.list[i];
    return { x: n.x, y: n.y - N.up };
  }
  /** A round that waited: nest `i` holds its prize, or the bomb's smoke. */
  put(p: Prize, i: number): void {
    this.list[i].prize.show(p, this.field.shown());
  }
  soot(i: number): void {
    this.list[i].smoke.visible = true;
  }
  /** The prize has come down into nest `i`. */
  land(tl: gsap.core.Timeline, at: number, p: Prize, i: number): void {
    const n = this.list[i];
    cue(tl, "take", at, 1, 1 + i * L.sound.nest);
    tl.call(() => {
      n.prize.show(p, this.field.shown());
      haptic("tick");
    }, [], at);
    play(tl, n.prize, T.land, at);
    this.greet(tl, at, n);
  }
  /** its prize leaves the nest: it goes up to one of its kind */
  lend(i: number): void {
    this.list[i].prize.visible = false;
    this.greet(this.field.timeline(), 0, this.list[i]);
  }
  /** and is back in it */
  back(i: number): void {
    const n = this.list[i], tl = this.field.timeline();
    n.prize.visible = true;
    play(tl, n.prize, T.land);
    this.greet(tl, 0, n);
  }
  /** a nest of the three of a kind lights up */
  shine(tl: gsap.core.Timeline, at: number, i: number): void {
    play(tl, this.list[i], T.nest, at);
    play(tl, this.list[i].ringS, T.ring, at);
  }
  private greet(tl: gsap.core.Timeline, at: number, n: Nest): void {
    tl.call(() => stars(this.field, n.x, n.y, T.sparks), [], at);
    play(tl, n.ringS, T.ring, at);
    play(tl, n, T.nest, at);
  }
  /** The smoke of a bomb leaves (x, y) and lands in nest `i`. */
  smoke(tl: gsap.core.Timeline, at: number, i: number, from: { x: number; y: number }): void {
    const n = this.list[i], f = this.flier, end = at + T.time, peak = Math.min(from.y, n.y) - T.lift;
    tl.call(() => {
      f.show(tex(sapperArt.smoke[i % sapperArt.smoke.length]), L.prize.size);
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
      n.smoke.visible = true;
    }, [], end);
    play(tl, n.smoke, T.pop, end);
    this.greet(tl, end, n);
  }
  /** These nests hold the same: they call to each other. */
  call(tl: gsap.core.Timeline, at: number, same: readonly number[]): void {
    for (const [t, k] of L.pair.beats) {
      const n = this.list[same[k]];
      if (!n) continue;
      play(tl, n, L.pair.nest, at + t);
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
