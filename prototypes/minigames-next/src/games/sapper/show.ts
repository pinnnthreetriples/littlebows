// The prize shown to the player: from over its hat it flies up to him into the middle of the screen, the room goes a little darker,
// it hits its moment there (its own motion, a burst of light behind it), then dives into its nest. The prize itself flies: nothing
// stays over the hat. Its lights are made once, ahead (`Board.ready`); a flight only moves them.
import { Container } from "pixi.js";
import { warm } from "../../core/assets";
import { settings } from "../../core/quality";
import { haptic } from "../../core/telegram";
import { glow, rays } from "../../fx/textures";
import { ease, palette } from "../../design/tokens";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { mote, stars, type Field } from "./field";
import { Body, glint, light, move, play } from "./parts";
import type { PrizeView } from "./prize";

const L = sapperLook, S = L.show, C = S.center;
export interface Point { x: number; y: number }
/** where a flight starts and ends, on the stage; how many of the kind are out with it (three: the game is won) */
export interface Flight { from: Point; to: Point; same: number }

export class Show extends Container {
  /** the lights behind the prize, brightest in the middle */
  private back = new Body({ label: "showBack" });
  private core = light(glow(), S.core.size, S.core.size, palette[S.core.color]);
  private fans = S.fans.list.map((f) => light(rays("sapperShow", "white", 1, S.fans.on, S.fans.period, S.fans.tex), f.size, f.size, palette[f.color]));
  private rings = sapperArt.rings.map((r) => glint(r, S.rings.size));
  /** what flies: the prize stands in it, so the end of its jump out of the hat goes on inside the flight */
  private hero = new Body({ label: "hero" });
  constructor(private field: Field) {
    super({ label: "show" });
    this.back.stand(C.x, C.y).addChild(this.core, ...this.fans, ...this.rings);
    this.back.visible = false;
    this.addChild(this.back, this.hero);
    // drawn from the first burst on: on the graphics card before it
    warm([this.core, ...this.fans, ...this.rings].map((p) => p.texture.source));
  }

  /** The prize `z` goes from its hat to the middle and on to its nest; `home` takes it back when it is there. Returns when it
   *  leaves the middle (the next hat may be picked) and when it is in the nest. */
  fly(tl: gsap.core.Timeline, z: PrizeView, f: Flight, home: () => void): { leave: number; land: number } {
    const h = this.hero, leave = S.hit + S.hold[Math.min(f.same, S.hold.length) - 1], land = leave + S.wind.time + S.dive.time;
    tl.call(() => {
      h.rest();
      h.stand(f.from.x, f.from.y).addChild(z);
      z.stand(0, 0);
    }, [], S.at);
    this.come(tl, z, f);
    this.moment(tl, z, f, leave);
    this.dive(tl, z, f, leave);
    tl.call(home, [], land);
    return { leave, land };
  }

  /** up to the player: a throw that grows, leans into its turn and stops with a swing */
  private come(tl: gsap.core.Timeline, z: PrizeView, f: Flight): void {
    const h = this.hero, F = S.come, at = S.at, dx = C.x - f.from.x, dy = C.y - f.from.y, up = Math.min(0, dy) - F.lift, side = Math.sign(dx) || 1;
    move(tl, h, at, F.time, { dx }, ease.wave);
    move(tl, h, at, F.up, { dy: up }, ease.out);
    move(tl, h, at + F.up, F.time - F.up, { dy }, ease.wave);
    move(tl, h, at, F.time, { k: C.k * F.over }, ease.wave);
    move(tl, h, at + F.time, F.settle, { k: C.k }, ease.wave);
    move(tl, h, at, F.time / 2, { deg: side * F.lean }, ease.wave);
    move(tl, h, at + F.time / 2, F.time / 2 + F.settle, { deg: 0 }, ease.wave);
    move(tl, z.plate ?? undefined, at + F.up, F.time - F.up, { dx: -L.prize.plate.x, dy: S.foot.y - L.prize.plate.y, k: S.foot.k }, ease.wave);
    this.trail(tl, at, F.time, F.motes);
  }

  /** the middle: the burst behind it, stars, its plate jumps */
  private moment(tl: gsap.core.Timeline, z: PrizeView, f: Flight, leave: number): void {
    const at = S.hit, near = at + S.near.at, end = leave + S.wind.time, n = Math.min(f.same, S.stars.length) - 1;
    tl.call(() => {
      this.back.visible = true;
      // the weak phones draw one fan, the others two that turn against each other
      this.fans.forEach((s, i) => (s.visible = i === 0 || settings().rays > S.fans.both));
    }, [], at - S.core.before);
    play(tl, this.core, S.core.track, at - S.core.before);
    move(tl, this.core, end, S.out, { alpha: 0, k: S.core.end }, ease.in);
    this.fans.forEach((s, i) => {
      const F = S.fans.list[i];
      play(tl, s, S.fans.track, at);
      tl.fromTo(s, { deg: 0 }, { deg: F.turn, duration: end + S.out - at, ease: ease.linear, immediateRender: false }, at);
      move(tl, s, end, S.out, { alpha: 0, k: S.fans.end }, ease.in);
    });
    this.rings.forEach((r, i) => play(tl, r, S.rings.track, at + i * S.rings.step));
    play(tl, z, S.punch, at);
    move(tl, this.hero, near, leave - near, { k: C.k * S.near.k }, ease.wave);
    play(tl, z.plate ?? undefined, S.plate, at);
    tl.call(() => {
      haptic(n === S.stars.length - 1 ? "big" : "tap");
      stars(this.field, C.x, C.y, S.stars[n], "show");
    }, [], at);
    tl.call(() => void (this.back.visible = false), [], end + S.out);
  }

  /** a breath up, then down into the nest; it comes there as the nest shows it: its size, its plate under it */
  private dive(tl: gsap.core.Timeline, z: PrizeView, f: Flight, leave: number): void {
    const h = this.hero, W = S.wind, D = S.dive, at = leave + W.time, k = L.nests.icon / L.prize.size, dx = f.to.x - f.from.x, dy = f.to.y - f.from.y;
    const side = Math.sign(f.to.x - C.x) || 1, mid = C.y - f.from.y;
    move(tl, h, leave, W.time, { dy: mid - W.lift, k: C.k * W.k, deg: -side * W.deg }, ease.wave);
    move(tl, h, at, D.time, { dx }, ease.wave);
    move(tl, h, at, D.time, { dy, k }, ease.inOut);
    move(tl, h, at, D.time / 2, { deg: side * D.deg }, ease.wave);
    move(tl, h, at + D.time / 2, D.time / 2, { deg: 0 }, ease.wave);
    const P = L.nests.plate, O = L.prize.plate;
    move(tl, z.plate ?? undefined, at, D.time, { dy: P.y / k - O.y, k: 1 / k }, ease.inOut);
    this.trail(tl, at, D.time, D.motes);
  }
  private trail(tl: gsap.core.Timeline, at: number, time: number, n: number): void {
    for (let i = 1; i <= n; i++) tl.call(() => mote(this.field, this.hero.x, this.hero.y), [], at + (time * i) / (n + 1));
  }

  /** Less motion: it goes out over the hat, stands in the middle, goes out there. Returns as `fly`. */
  appear(tl: gsap.core.Timeline, z: PrizeView, home: () => void): { leave: number; land: number } {
    const Q = S.still, h = this.hero, there = Q.at + Q.time, leave = there + Q.time + Q.hold, land = leave + Q.time;
    move(tl, z, Q.at, Q.time, { alpha: 0 }, ease.out);
    tl.call(() => {
      h.rest();
      h.stand(C.x, C.y).addChild(z);
      z.stand(0, 0);
      h.k = C.k;
      if (z.plate) {
        z.plate.stand(0, S.foot.y);
        z.plate.k = S.foot.k;
      }
      haptic("tap");
    }, [], there);
    move(tl, z, there, Q.time, { alpha: 1 }, ease.out);
    move(tl, z, leave, Q.time, { alpha: 0 }, ease.out);
    tl.call(home, [], land);
    return { leave, land };
  }
}
