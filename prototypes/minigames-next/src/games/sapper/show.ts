// The prize shown to the player: from over its hat it flies up to him into the middle of the screen, the room goes a little darker,
// it hits its moment there (its own motion, a burst of light behind it), then dives into its nest. The prizes of its kind that are
// out already come up to it from their nests: two touch like glasses and go down together; three stand round the middle, jump one
// after another and whirl into one, which the win window takes over (`gather`). The prizes themselves fly: nothing stays over the
// hat or in the nest. Its lights are made once, ahead (`Board.ready`); a flight only moves them.
import { Container } from "pixi.js";
import { warm } from "../../core/assets";
import { cue } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { D2R } from "../../fx/curves";
import { glow, rays } from "../../fx/textures";
import type { Prize } from "../../design/catalog";
import { ease, palette } from "../../design/tokens";
import { sapperLook } from "../../design/parts/sapper";
import { sapperArt } from "../../design/parts/sapperArt";
import { mote, stars, type Field } from "./field";
import { Body, glint, light, move, play } from "./parts";
import { PrizeView } from "./prize";

const L = sapperLook, S = L.show, C = S.center, PLATE = L.prize.plate;
/** as big as a prize of the nests is, of one that flies */
const NEST = L.nests.icon / L.prize.size;
export interface Point { x: number; y: number }
/** One of the kind, out already: it comes up out of its nest; `leave` empties the nest, `home` fills it again. */
export interface Mate { spot: Point; leave(): void; home(): void }
/** Where a flight starts and ends, on the stage; `nth`: how many prizes were found before it; the others of its kind; `last`: it ends the
 *  game and stays in the middle. */
export interface Flight { from: Point; to: Point; nth: number; prize: Prize; shown: number; mates: readonly Mate[]; last: boolean; home(): void }
interface Place { readonly x: number; readonly y: number; readonly k: number }
/** a carrier with the prize in it */
interface Flier { body: Body; view: PrizeView | null; at: Place; from: Point }

export class Show extends Container {
  /** the lights behind the prize, brightest in the middle */
  private back = new Body({ label: "showBack" });
  private core = light(glow(), S.core.size, S.core.size, palette[S.core.color]);
  private fans = S.fans.list.map((f) => light(rays("sapperShow", "white", 1, S.fans.on, S.fans.period, S.fans.tex), f.size, f.size, palette[f.color]));
  private rings = sapperArt.rings.map((r) => glint(r, S.rings.size));
  /** what flies: the prize stands in it, so the end of its jump out of the hat goes on inside the flight */
  private hero: Flier = { body: new Body({ label: "hero" }), view: null, at: S.stand[0][0], from: { x: 0, y: 0 } };
  /** the ones of its kind that come up from the nests, with prizes of their own */
  private mates: Flier[] = [1, 2].map(() => ({ body: new Body({ label: "mate" }), view: new PrizeView(L.prize.size, PLATE, true), at: S.stand[0][0], from: { x: 0, y: 0 } }));
  /** who is in the middle now, the new one last */
  private out: Flier[] = [];
  /** takes the new one back into its hat */
  private home: (() => void) | null = null;
  constructor(private field: Field) {
    super({ label: "show" });
    this.back.stand(C.x, C.y).addChild(this.core, ...this.fans, ...this.rings);
    this.back.visible = false;
    for (const m of this.mates) {
      m.body.addChild(m.view!.stand(0, 0));
      m.body.visible = false;
    }
    this.addChild(this.back, ...this.mates.map((m) => m.body), this.hero.body);
    // drawn from the first burst on: on the graphics card before it
    warm([this.core, ...this.fans, ...this.rings].map((p) => p.texture.source));
  }

  /** The prize `z` goes from its hat to the middle and on to its nest. Returns when it leaves the middle (the next hat may be
   *  picked; of the last one: its moment, `gather` goes on from there) and when it is in the nest. */
  fly(tl: gsap.core.Timeline, z: PrizeView, f: Flight): { leave: number; land: number } {
    const n = f.mates.length, places = S.stand[n], hero = this.hero, leave = S.hit + S.hold[n], land = leave + S.wind.time + S.dive.time;
    hero.view = z;
    hero.at = places[n];
    hero.from = f.from;
    this.out = [...this.mates.slice(0, n), hero];
    f.mates.forEach((m, i) => {
      const u = this.mates[i];
      u.at = places[i];
      u.from = m.spot;
      u.body.visible = false;
      u.view!.show(f.prize, f.shown);
      u.view!.plain();
    });
    this.home = f.home;
    tl.call(() => {
      hero.body.rest();
      hero.body.stand(f.from.x, f.from.y).addChild(z);
      z.stand(0, 0);
    }, [], S.at);
    this.come(tl, hero);
    f.mates.forEach((m, i) => this.rise(tl, this.mates[i], m, S.at + i * S.rise.step));
    if (n === 1) this.touch(tl);
    this.moment(tl, leave, f.last, f.nth);
    if (f.last) return { leave: S.hit, land: S.hit };
    for (const u of this.out) this.dive(tl, u, u === hero ? f.to : u.from, leave);
    tl.call(() => {
      this.clear();
      for (const m of f.mates) m.home();
    }, [], land);
    return { leave, land };
  }

  /** up to the player: a throw that grows, leans into its turn and stops */
  private come(tl: gsap.core.Timeline, u: Flier): void {
    const h = u.body, F = S.come, at = S.at, dx = u.at.x - u.from.x, dy = u.at.y - u.from.y, up = Math.min(0, dy) - F.lift, side = Math.sign(dx) || 1;
    move(tl, h, at, F.time, { dx }, ease.wave);
    move(tl, h, at, F.up, { dy: up }, ease.out);
    move(tl, h, at + F.up, F.time - F.up, { dy }, ease.wave);
    move(tl, h, at, F.time, { k: u.at.k * F.over }, ease.wave);
    move(tl, h, at + F.time, F.settle, { k: u.at.k }, ease.wave);
    move(tl, h, at, F.time / 2, { deg: side * F.lean }, ease.wave);
    move(tl, h, at + F.time / 2, F.time / 2 + F.settle, { deg: 0 }, ease.wave);
    move(tl, u.view!.plate ?? undefined, at + F.up, F.time - F.up, { dx: -PLATE.x, dy: S.foot.y - PLATE.y, k: S.foot.k }, ease.wave);
    this.trail(tl, h, at, F.time, F.motes);
  }
  /** out of its nest, as the nest showed it, up to the new one */
  private rise(tl: gsap.core.Timeline, u: Flier, m: Mate, at: number): void {
    const h = u.body, F = S.rise, time = S.hit - at - F.before, side = Math.sign(u.at.x - m.spot.x) || 1, plate = u.view!.plate;
    tl.call(() => {
      h.rest();
      h.stand(m.spot.x, m.spot.y);
      h.k = NEST;
      if (plate) {
        plate.stand(0, 0);
        plate.dy = L.nests.plate.y / NEST;
        plate.k = 1 / NEST;
      }
      h.visible = true;
      m.leave();
    }, [], at);
    move(tl, h, at, time, { dx: u.at.x - m.spot.x }, ease.wave);
    move(tl, h, at, time, { dy: u.at.y - m.spot.y, k: u.at.k }, ease.inOut);
    move(tl, h, at, time / 2, { deg: side * F.lean }, ease.wave);
    move(tl, h, at + time / 2, time / 2, { deg: 0 }, ease.wave);
    move(tl, plate ?? undefined, at, time, { dy: S.foot.y, k: S.foot.k }, ease.inOut);
    this.trail(tl, h, at, time, F.motes);
  }
  /** two of a kind touch like glasses at the moment, spring apart and stay side by side */
  private touch(tl: gsap.core.Timeline): void {
    const T = S.touch;
    for (const u of this.out) {
      const side = Math.sign(u.at.x - C.x), x0 = u.at.x - u.from.x, h = u.body;
      move(tl, h, S.hit - T.in, T.in, { dx: x0 - side * T.by, deg: -side * T.deg }, ease.in);
      move(tl, h, S.hit, T.out, { dx: x0, deg: 0 }, T.ease);
    }
  }

  /** the middle: the burst behind it, stars, the plates jump */
  private moment(tl: gsap.core.Timeline, leave: number, last: boolean, nth: number): void {
    const at = S.hit, near = at + S.near.at, end = leave + S.wind.time, n = this.out.length - 1;
    // the last one's lights burn until the three are one
    const burn = last ? L.win.meet.at + L.win.meet.time : end - at;
    tl.call(() => {
      this.back.visible = true;
    }, [], at - S.core.before);
    play(tl, this.core, S.core.track, at - S.core.before);
    this.fans.forEach((s, i) => {
      play(tl, s, S.fans.track, at);
      tl.fromTo(s, { deg: 0 }, { deg: (S.fans.list[i].turn * burn) / (S.hold[0] + S.wind.time), duration: burn + S.out, ease: ease.linear, immediateRender: false }, at);
    });
    this.rings.forEach((r, i) => play(tl, r, S.rings.track, at + i * S.rings.step));
    for (const u of this.out) {
      play(tl, u.view!, S.punch, at);
      play(tl, u.view!.plate ?? undefined, S.plate, at);
      if (u !== this.hero) u.view!.beat(tl, at);
      if (!last) move(tl, u.body, near, leave - near, { k: u.at.k * S.near.k }, ease.wave);
    }
    cue(tl, "reveal", at, L.sound.reveal.level[n], 1 + n * L.sound.reveal.higher + nth * L.sound.reveal.next);
    tl.call(() => {
      haptic(n ? "big" : "tap");
      stars(this.field, C.x, C.y, S.stars[n], "show");
    }, [], at);
    if (!last) this.dark(tl, end);
  }
  /** the lights go out */
  private dark(tl: gsap.core.Timeline, at: number): void {
    move(tl, this.core, at, S.out, { alpha: 0, k: S.core.end }, ease.in);
    for (const s of this.fans) move(tl, s, at, S.out, { alpha: 0, k: S.fans.end }, ease.in);
    tl.call(() => void (this.back.visible = false), [], at + S.out);
  }

  /** a breath up, then down into the nest; it comes there as the nest shows it: its size, its plate under it */
  private dive(tl: gsap.core.Timeline, u: Flier, to: Point, leave: number): void {
    const h = u.body, W = S.wind, D = S.dive, at = leave + W.time, dx = to.x - u.from.x, dy = to.y - u.from.y;
    const side = Math.sign(to.x - u.at.x) || 1, mid = u.at.y - u.from.y, plate = u.view!.plate ?? undefined;
    move(tl, h, leave, W.time, { dy: mid - W.lift, k: u.at.k * W.k, deg: -side * W.deg }, ease.wave);
    move(tl, h, at, D.time, { dx }, ease.wave);
    move(tl, h, at, D.time, { dy, k: NEST }, ease.inOut);
    move(tl, h, at, D.time / 2, { deg: side * D.deg }, ease.wave);
    move(tl, h, at + D.time / 2, D.time / 2, { deg: 0 }, ease.wave);
    // (the plate of one from a nest stands on the middle of its prize, the other's where the hat's prize has it)
    move(tl, plate, at, D.time, { dy: L.nests.plate.y / NEST - (u === this.hero ? PLATE.y : 0), k: 1 / NEST }, ease.inOut);
    this.trail(tl, h, at, D.time, D.motes);
  }
  private trail(tl: gsap.core.Timeline, h: Body, at: number, time: number, n: number): void {
    for (let i = 1; i <= n; i++) tl.call(() => mote(this.field, h.x, h.y), [], at + (time * i) / (n + 1));
  }

  // ---- three of a kind ----
  /** One of the three jumps, its picture plays, sparks fly from it. */
  jump(tl: gsap.core.Timeline, at: number, i: number): void {
    const u = this.out[i];
    if (!u?.view) return;
    play(tl, u.view, L.win.jump, at);
    u.view.beat(tl, at + L.win.beatAt);
    cue(tl, "hat", at + L.win.beatAt, 1, 1 + i * L.sound.jump);
    tl.call(() => {
      stars(this.field, u.body.x, u.body.y, L.win.jumpStars, "up");
      haptic("tick");
    }, [], at + L.win.beatAt);
  }
  /** They whirl round the middle, closer and closer, into one. Returns when they are one (it stays for the win window, `clear`). */
  gather(tl: gsap.core.Timeline): number {
    const M = L.win.meet, met = M.at + M.time;
    for (const u of this.out) move(tl, u.view?.plate ?? undefined, M.at, M.plate, { alpha: 0 }, ease.out);
    tl.call(() => this.out.forEach((u, i) => {
      const x = u.body.x - C.x, y = u.body.y - C.y, w = this.whirls[i];
      w.r = Math.hypot(x, y);
      w.a = Math.atan2(y, x);
      w.k = u.body.k;
    }), [], M.at);
    tl.fromTo(this, { whirl: 0 }, { whirl: 1, duration: M.time, ease: M.ease, immediateRender: false }, M.at + M.first);
    // their light draws in with them and bursts once more
    move(tl, this.core, met - M.flash, M.flash, { alpha: 1, k: M.core }, ease.in);
    this.rings.forEach((r, i) => play(tl, r, S.rings.track, met + i * S.rings.step));
    this.dark(tl, met);
    return met + M.first;
  }
  private whirls = [0, 1, 2].map(() => ({ r: 0, a: 0, k: 1 }));
  private turned = 0;
  /** how far the whirl is: 0, where they stood; 1, all in one point */
  get whirl(): number { return this.turned; }
  set whirl(u: number) {
    const M = L.win.meet;
    this.turned = u;
    for (let i = 0; i < this.out.length; i++) {
      const w = this.whirls[i], h = this.out[i].body, a = w.a + M.turn * D2R * u, r = w.r * (1 - u) * (1 + M.wide * Math.sin(Math.PI * u));
      h.position.set(C.x + (M.x - C.x) * u + Math.cos(a) * r, C.y + (M.y - C.y) * u + Math.sin(a) * r);
      h.k = w.k + (M.k - w.k) * u;
      h.deg = M.lean * Math.sin(Math.PI * u);
    }
  }

  /** nobody is in the middle: the new prize is back in its hat, hidden */
  clear(): void {
    for (const m of this.mates) {
      m.body.visible = false;
      m.view!.hide();
    }
    this.home?.();
    this.home = null;
    this.hero.view = null;
    this.out = [];
  }
}
