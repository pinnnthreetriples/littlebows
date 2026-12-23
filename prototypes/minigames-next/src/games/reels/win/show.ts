// A win on the lines: a beam of light leaps from one winning symbol to the next, each turns over under its strike like a card and comes back in a gold
// frame, a blow of all of them together lights the whole room in their colour, and they live on while the sum counts. In a great win they vanish before
// that blow and fall back with it. Here is the order of it, what a blow does round itself (the room's light, lightning, a wave through the neighbours, the
// lamps, the quake, the eye) and the layers it is drawn in: the room and the light under the winners, the winners, the light over them. Built once with the reels.
import { Container } from "pixi.js";
import { haptic } from "../../../core/telegram";
import type { ArtName } from "../../../design/art";
import { reelsLook } from "../../../design/parts/reels";
import { actLook } from "../../../design/parts/reelsRigs";
import { winLook } from "../../../design/parts/reelsWin";
import { clamp01, hump, lerp } from "../../../fx/curves";
import { type Emitter, fly, scaled } from "../../../fx/particles";
import type { ReelsLine } from "../../../services/reels";
import { WinLine } from "../line";
import type { Cell, Reel } from "../reel";
import { Actor } from "./actor";
import { Forks } from "./forks";
import { Room } from "./room";
import { Trace } from "./trace";

const V = winLook, R = reelsLook, B = V.beat, A = V.wave, S = V.streaks, J = V.jump, X = V.trick, W = R.stage.w;
export type Prize = "stars" | "video" | "sale";
const between = (a: number, b: number): number => a + Math.random() * (b - a);

export interface WinHost {
  sparks: Emitter; coins: Emitter; reels: readonly Reel[];
  /** the field on which it all stands: the light over the winners moves with it */
  field: Container;
  camera: (k: number, x: number, y: number) => void; lamps: (k: number) => void;
  /** a blow the whole theatre feels, units */
  quake: (k: number) => void;
  /** the beam has struck this one: what lit it before goes out */
  pass: (cell: Cell) => void;
}

export class WinShow {
  /** the room's light and what each card throws, on the drums under all the symbols */
  readonly ground = new Container({ label: "winGround" });
  /** the velvet of the winning places; the ribbons and the lightning on it; the winners; the light over them */
  readonly dark = new Container({ label: "winDark" });
  private readonly room = new Room();
  readonly under = new Container({ label: "winLightUnder" });
  readonly mid = new Container({ label: "winners" });
  readonly over = new Container({ label: "winLightOver" });
  readonly lines: WinLine[];
  private readonly actors: Actor[];
  private readonly forks = new Forks();
  private readonly traces: Trace[];
  private readonly cells: readonly Cell[];
  private readonly free: Cell[] = [];
  private live = 0;
  private on = false;
  private t = 0;
  /** when all of them are struck together; the lines of the win, the colour of each */
  private all = 0;
  private many = 0;
  private readonly hues: number[] = [];
  private tier: (typeof V.tiers)[number] = V.tiers[0];
  private tricky = false;
  /** the lines are shown one by one: s since then (below 0: they stand together); which one is alone, -1 all; the lines each winner is on, a bit a line */
  private touring = -1;
  private lead = 0;
  private alone = -1;
  private readonly owners: number[] = [];
  private power = 1;
  /** how big the win is, 0..1; `power` is what is made of it */
  share = 1;
  private struckAll = false;
  /** struck without a blow round itself: a tap was in a hurry, or it is only shown once more */
  private hasty = false;
  private again = false;
  /** what the last win was made of */
  private kept: Parameters<WinShow["begin"]> | null = null;
  private going = false;
  private readonly heart = { x: 0, y: 0 };
  /** the waves that run through the neighbours */
  private readonly waves = Array.from({ length: A.most }, () => ({ x: 0, y: 0, k: 0, t: Infinity }));
  private wave = 0;
  private waving = false;
  private near = false;
  constructor(private readonly h: WinHost) {
    this.cells = h.reels.flatMap((r) => r.cells);
    this.lines = Array.from({ length: R.win.lines }, (_, i) => new WinLine(V.line.paler[i]));
    const host = { struck: (a: Actor): void => this.struck(a), beat: (a: Actor): void => this.beat(a), born: (a: Actor): void => this.born(a), gone: (a: Actor): void => this.gone(a) };
    this.actors = Array.from({ length: R.win.lines * R.cols.length }, () => new Actor(host));
    this.traces = Array.from({ length: R.cols.length }, () => new Trace());
    this.ground.addChild(this.room.back, ...this.actors.map((a) => a.ring.halo));
    this.dark.addChild(...this.actors.map((a) => a.ring.back), ...this.actors.map((a) => a.burst));
    this.under.addChild(...this.lines, this.forks);
    this.mid.addChild(...this.actors.map((a) => a.ring.face), ...this.actors.map((a) => a.ring.lights), ...this.traces, ...this.actors.map((a) => a.shadow), ...this.actors.map((a) => a.body));
    this.over.addChild(this.room.wave, ...this.actors.map((a) => a.over), ...this.lines.map((l) => l.head));
    for (const c of [this.ground, this.dark, this.under, this.mid, this.over]) {
      c.eventMode = "none";
      c.visible = false;
    }
  }
  /** Off it goes; `stars`: how big it is. When (s from now) the counter may begin. */
  begin(lines: readonly ReelsLine[], stars: number, prize: Prize, size: number, quick = false): number {
    const P = V.power, some = lines.slice(0, R.win.lines), small = prize === "stars" ? clamp01(Math.log(stars / P.from) / Math.log(P.full / P.from)) ** P.bend : P.prize;
    this.rest();
    this.power = lerp(P.least, 1, small);
    this.share = small;
    const paid = prize === "stars", brisk = quick && paid, pace = brisk ? B.quick : 1;
    this.tier = V.tiers[0];
    for (const o of V.tiers) if (!paid || stars >= o.from) this.tier = o;
    this.tricky = this.tier.trick && paid && !quick && stars < R.flow.big;
    this.many = some.length;
    this.hues.length = this.live = 0;
    const hits = new Map<Cell, number>(), owns = new Map<Cell, number>(), rests = new Map<Cell, number>();
    let last = 0;
    some.forEach((l, i) => {
      const at = i * B.next * pace, beats = B.hits.map((s) => s * pace), ys = this.h.reels.map((r, c) => r.rest(l.path[c])), hue = V.hues[this.h.reels[0].row(l.path[0]).id].light;
      this.hues.push(hue);
      this.lines[i].lay(R.cols, ys, l.n, beats, at, hue);
      for (let c = 0; c < l.n; c++) {
        const cell = this.h.reels[c].row(l.path[c]);
        if (!hits.has(cell)) hits.set(cell, at + beats[c]);
        rests.set(cell, ys[c]);
        owns.set(cell, (owns.get(cell) ?? 0) | (1 << i));
      }
      last = Math.max(last, at + beats[l.n - 1]);
    });
    this.all = last + B.all * pace + (this.tricky ? X.outS + X.gapS + X.inS : 0);
    let x = 0, y = 0;
    for (const [cell, s] of hits) {
      const a = this.actors[this.live], order = this.live++, rest = rests.get(cell)!;
      this.owners[order] = owns.get(cell)!;
      x += cell.x / hits.size;
      y += rest / hits.size;
      a.start({ cell, wait: s, all: this.all - s, prize: prize === "stars" ? null : V.prize.art[prize], at: this.all - s + V.prize.at + order * V.prize.lag, power: this.power, few: hits.size > V.frame.few, order, rest, trick: this.tricky, hue: V.hues[cell.id].light, w: R.edges[1] - R.edges[0], h: size, dx: J.in.x * Math.sign(W / 2 - cell.x) * (Math.abs(cell.x - W / 2) > W / 4 ? 1 : 0), dy: J.in.y * this.high(cell), hoop: true });
    }
    this.heart.x = x;
    this.heart.y = y;
    this.free.length = 0;
    for (const c of this.cells) if (!hits.has(c)) this.free.push(c);
    this.t = 0;
    this.on = this.going = true;
    this.struckAll = this.hasty = this.again = false;
    this.kept = [lines, stars, prize, size, quick];
    this.over.alpha = 1;
    this.ground.visible = this.dark.visible = this.under.visible = this.mid.visible = this.over.visible = true;
    return this.all + B.count * pace;
  }
  /** A tap while the beam still runs: the line stands at once, all are struck together, and their one blow follows. */
  hurry(): void {
    if (!this.going || this.struckAll) return;
    this.hasty = true;
    // the trick has begun: it is over in a moment by itself
    if (this.tricky && this.t >= this.all - X.outS - X.gapS - X.inS) return;
    this.tricky = false;
    this.all = this.t + B.rush;
    for (const l of this.lines) l.hurry();
    for (const a of this.actors) if (a.on) a.hurry(B.rush);
  }
  /** The reels are back after a big win: the winners stand in their frames again, all at once and without a blow. */
  recall(): void {
    if (!this.kept) return;
    const [lines, stars, prize, size] = this.kept;
    this.begin(lines, stars, prize, size, true);
    this.hasty = this.again = this.struckAll = true;
    for (const l of this.lines) l.stand();
    for (const a of this.actors) if (a.on) a.stand();
    this.room.open(this.heart.x, this.heart.y, this.hue, this.tier.room, true);
  }
  /** the colour of the win: its first line's */
  get hue(): number {
    return this.hues[0] ?? V.colors.warm;
  }
  /** how much of the room's light there is, 0..1; how low the lamps are in the breath of the trick, 0..1 */
  get glory(): number {
    return this.on ? this.room.level : 0;
  }
  get hush(): number {
    const t = this.t - this.all + X.gapS + X.inS;
    return this.on && this.tricky && t > -X.outS && t < X.gapS + X.inS ? X.lamps * clamp01(1 + t / X.outS) : 0;
  }
  /** the middle of the winners */
  get middle(): { readonly x: number; readonly y: number } {
    return this.heart;
  }
  /** Nobody spins on and there are several lines: all of them stand, then each alone, then all again. How long that takes, s; 0: there is one line. */
  /** (`late`: s until the won stars are home: they are looked at first) */
  tour(late: number): number {
    const Q = V.tour;
    if (!this.going || this.many < 2) return 0;
    this.touring = 0;
    this.lead = late + Q.all;
    return this.lead + this.many * Q.each + Q.last;
  }
  /** any press: they stand together again */
  together(): void {
    if (this.touring < 0) return;
    this.touring = -1;
    this.single(-1);
  }
  /** the line `n` alone, or all of them */
  private single(n: number): void {
    if (n === this.alone) return;
    this.alone = n;
    for (let i = 0; i < this.many; i++) this.lines[i].hide(n >= 0 && i !== n);
    if (n >= 0) this.lines[n].swell();
    this.light(n);
    for (let i = 0, k = 0; i < this.live; i++) {
      const mine = n < 0 || (this.owners[i] & (1 << n)) > 0;
      this.actors[i].show(mine, mine && n >= 0 ? k++ * V.tour.lag : -1);
    }
  }
  /** the room's light over the line `n`, or over all of them */
  private light(n: number): void {
    let x = 0, y = 0, m = 0;
    for (let i = 0; i < this.live; i++) {
      const { cell } = this.actors[i];
      if (!cell || (n >= 0 && !(this.owners[i] & (1 << n)))) continue;
      x += cell.x;
      y += this.actors[i].ring.back.y;
      m++;
    }
    if (m) this.room.move(x / m, y / m, n < 0 ? this.hue : this.hues[n]);
  }
  /** how long the sum counts, s */
  get counts(): number {
    return lerp(V.count.least, V.count.full, this.share ** V.count.bend);
  }
  /** 1 in the top row, under the arch's edge, else 0 */
  private high(cell: Cell): number {
    for (const r of this.h.reels) if (r.row(0) === cell) return 1;
    return 0;
  }
  /** s since the beam has set off */
  get since(): number {
    return this.t;
  }
  get winners(): number {
    return this.live;
  }
  /** a star leaves the winner `i`: where from */
  give(i: number): Actor {
    const a = this.actors[i % Math.max(1, this.live)];
    a.give();
    return a;
  }
  get strength(): number {
    return this.power;
  }
  /** The winners go back into their places, the light goes out. `slow`: nobody spins on: it runs out along the line, the cards turn back one after another. */
  leave(slow = false): void {
    if (!this.on) return;
    const Q = V.rest, was = this.going;
    this.going = false;
    this.touring = -1;
    for (const l of this.lines) l.fade(slow ? Q.lineS : 0);
    let n = 0;
    for (const a of this.actors) if (a.on) a.leave(slow ? Q.wait + Q.lag * n++ : -1);
    if (was || !slow) this.room.sink(slow ? V.room.sinkS : V.room.outS);
    this.calm();
  }
  /** where each prize stands now; how many there are */
  prizes(tell: (i: number, x: number, y: number, k: number, turn: number) => void): number {
    let n = 0;
    for (const a of this.actors) if (a.on) tell(n++, a.body.x, a.body.y, a.prizeK, a.prizeTurn);
    return n;
  }
  /** at once: what they have become is somebody else's now */
  hand(): void {
    this.going = false;
    for (const l of this.lines) l.fade();
    this.room.sink(V.room.sinkS);
    let n = 0;
    for (const a of this.actors) {
      if (!a.on || !a.cell) continue;
      if (n < this.traces.length) this.traces[n].start(a.cell, n);
      n++;
      a.hand();
    }
    this.calm();
  }
  private rest(): void {
    for (const a of this.actors) a.stop();
    for (const l of this.lines) l.stop();
    for (const c of this.traces) c.stop();
    this.touring = this.alone = -1;
    this.forks.still();
    this.room.still();
    this.calm();
  }
  private calm(): void {
    for (const w of this.waves) w.t = Infinity;
    this.sway();
    if (this.near) this.h.camera(0, 0, 0);
    this.near = false;
  }

  // ---- what a strike does ----
  private struck(a: Actor): void {
    const { h, power } = this, { x, y } = a.cell!;
    h.pass(a.cell!);
    // struck all at once: what a blow does round itself is left to the one of them all
    if (this.hasty) return;
    haptic("tick");
    fly(h.sparks, V.streak, x, y, S.hit * power);
    this.forks.strike(x, y, lerp(0.7, 1, power), V.hues[a.id].light); // not-look: the smallest win's share
    this.ripple(x, y, A.push * power);
    h.lamps(V.lamps.hit * power);
  }
  private blow(): void {
    const { h, power, tier } = this;
    haptic(power < V.power.heavy ? "spinStart" : "big");
    this.struckAll = true;
    for (let i = 0; i < this.live; i++) {
      const a = this.actors[i];
      if (!a.cell) continue;
      fly(h.sparks, V.streak, a.x, a.y, tier.sparks);
      this.coins(a.x, a.y, tier.coins);
    }
    for (let i = 0; i < this.many; i++) {
      this.lines[i].dim(false);
      this.lines[i].swell();
    }
    this.room.open(this.heart.x, this.heart.y, this.hue, tier.room);
    this.ripple(this.heart.x, this.heart.y, A.all * power);
    h.lamps(V.lamps.all);
    h.quake(tier.quake);
  }
  /** the trick: it is not there any more */
  private gone(a: Actor): void {
    fly(this.h.sparks, V.streak, a.x, a.y, X.sparks);
    this.glint(a.x, a.y);
    if (a.order === 0) haptic("tick");
  }
  /** `side`: how far from `x` they start, on either side, and then they fly away from it: a number there stays readable */
  coins(x: number, y: number, n: number, side = 0): void {
    const C = V.coin;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const d = i % 2 ? 1 : -1, a = -Math.PI / 2 + (side ? d * between(0, C.fan) : between(-C.spread, C.spread)), v = side ? between(C.v, C.vMax) : Math.min(between(C.v, C.vMax), Math.sqrt(2 * C.g * Math.max(C.sizeMax, y - C.ceil)));
      this.h.coins.add({ art: "fx_coin", x: x + (side ? d * side : C.ring * Math.cos(a)), y: y + (side ? 0 : C.ring * Math.sin(a)), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: C.g, drag: C.drag, size: between(C.size, C.sizeMax), life: C.life, fade: C.fade, vf: between(C.flip, C.flipMax), vr: 0 });
    }
  }
  /** lights that fly away to both sides of a number `side` wide each way: it stays readable */
  lights(x: number, y: number, n: number, side: number): void {
    const S = V.streak;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const d = i % 2 ? 1 : -1, a = between(-V.fan, V.fan), v = between(S.vMin, S.vMax);
      this.h.sparks.add({ art: S.arts[0], x: x + d * side, y, vx: d * Math.cos(a) * v, vy: Math.sin(a) * v, g: S.g, drag: S.drag, size: between(S.sizeMin, S.sizeMax), life: between(S.lifeMin, S.lifeMax), fade: S.fade, align: true });
    }
  }
  /** it has turned over into what was won */
  private born(a: Actor): void {
    haptic("tick");
    fly(this.h.sparks, V.streak, a.x, a.y, V.prize.streaks);
    this.glint(a.x, a.y);
  }
  private glint(x: number, y: number): void {
    const Q = V.glint;
    this.h.sparks.add({ art: "fx_glint", x, y, vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow, life: Q.life, fade: Q.fade, vr: Q.turn });
  }
  /** the blow of a symbol's own act */
  private beat(a: Actor): void {
    // shown once more it only lives: the stars on their way to the wallet are the news
    if (this.again) return;
    const { h } = this, X = actLook, k = a.body.scale.x, first = a.beats === 1, F = V.flies, at = (p: readonly [number, number], n = 0): void => {
      const x = a.x + p[0] * k, y = a.y + p[1] * k;
      if (n) fly(h.sparks, V.streak, x, y, n);
      else this.glint(x, y);
    }; // frame-ok: once a beat
    const some = (of: readonly (readonly [number, number])[]): void => at(of[Math.floor(Math.random() * of.length)]);
    switch (a.id) {
      case "hat":
        this.coins(a.x + X.hat.mouth[0] * k, a.y + X.hat.mouth[1] * k, first ? F.coins : 1);
        if (first) at(X.hat.mouth, S.beat);
        return;
      case "seven":
        at([0, X.seven.foot], first ? S.hit : S.beat);
        for (let i = 0; i < 3; i++) some(X.seven.gems);
        return;
      case "cards": return some(F.tips);
      case "orb":
        at(X.orb.mid);
        if (first) for (let i = 0; i < 3; i++) this.forks.strike(a.x + X.orb.mid[0] * k, a.y + X.orb.mid[1] * k, F.fork, V.hues.orb.light);
        return;
      case "horse": return at(X.horse.hoof, first ? S.hit : 2);
      case "watch": return some(X.watch.gems);
      case "heart": return this.bits(a.x, a.y, "rl_w_love", first ? F.hearts : 2, F.pinks);
      case "jester":
        some(X.jester.bells);
        if (first) this.bits(a.x, a.y, "rl_w_bit", F.bits, F.colours);
    }
  }
  /** small light things thrown up that turn and sway down: hearts, confetti */
  private bits(x: number, y: number, art: ArtName, n: number, tints: readonly number[]): void {
    const P = V.bit;
    for (let i = 0; i < n; i++)
      this.h.coins.add({ art, x: x + between(-P.wide, P.wide), y, vx: between(-P.v, P.v), vy: -between(P.up / 2, P.up), g: P.g, drag: P.drag, size: between(P.size, P.sizeMax), life: P.life, fade: P.fade, sway: P.sway, vf: between(P.flip, P.flipMax), tint: tints[i % tints.length] });
  }

  // ---- the wave through the neighbours ----
  private ripple(x: number, y: number, k: number): void {
    const w = this.waves[this.wave++ % A.most];
    w.x = x;
    w.y = y;
    w.k = k;
    w.t = 0;
    this.waving = true;
  }
  private sway(): void {
    if (!this.waving) return;
    this.waving = false;
    for (let i = 0; i < this.free.length; i++) {
      const c = this.free[i];
      let px = 0, py = 0, turn = 0;
      for (let j = 0; j < A.most; j++) {
        const w = this.waves[j];
        if (w.t === Infinity) continue;
        const dx = c.x - w.x, dy = c.y - w.y, r = Math.hypot(dx, dy) || 1, t = w.t - r / A.speed;
        if (t < 0) continue;
        const v = w.k * Math.exp(-t * A.damp) * Math.sin(t * A.hz) * Math.max(0, 1 - r / A.reach);
        px -= (dx / r) * v;
        py -= (dy / r) * v;
        turn += (dx / r) * v * A.turn;
      }
      c.pivot.set(px, py);
      c.rotation = turn;
    }
    for (let j = 0; j < A.most; j++) if (this.waves[j].t < Infinity) this.waving = true;
  }

  // ---- every frame ----
  step(dt: number): void {
    if (!this.on) return;
    this.t += dt;
    const { t, h, over } = this;
    if (this.going && !this.struckAll) {
      if (t >= this.all) this.blow();
      else if (this.tricky && t >= this.all - X.gapS - X.inS - X.outS) for (let i = 0; i < this.many; i++) this.lines[i].dim(true);
    }
    if (this.touring >= 0) {
      this.touring += dt;
      const n = Math.floor((this.touring - this.lead) / V.tour.each);
      this.single(n < this.many ? n : -1);
    }
    for (let i = 0; i < this.lines.length; i++) this.lines[i].step(dt);
    for (let i = 0; i < this.actors.length; i++) this.actors[i].step(dt);
    for (let i = 0; i < this.traces.length; i++) this.traces[i].step(dt);
    this.forks.step(dt);
    this.room.step(dt);
    for (let j = 0; j < A.most; j++) {
      const w = this.waves[j];
      w.t += dt;
      if (w.t > 1) w.t = Infinity;
    }
    this.sway();
    this.eye();
    over.position.copyFrom(h.field.position);
    over.scale.copyFrom(h.field.scale);
    over.pivot.copyFrom(h.field.pivot);
    if (!this.going && this.room.level <= 0 && !this.busy()) this.end();
  }
  private eye(): void {
    const C = V.camera, u = (this.t - this.all) / C.s;
    if (!this.going || this.again || u <= 0 || (u >= 1 && !this.near)) return;
    this.near = u < 1;
    this.h.camera(C.k * this.power * hump(u), this.heart.x, this.heart.y);
  }
  private busy(): boolean {
    for (let i = 0; i < this.actors.length; i++) if (this.actors[i].on) return true;
    for (let i = 0; i < this.lines.length; i++) if (this.lines[i].visible) return true;
    for (let i = 0; i < this.traces.length; i++) if (this.traces[i].visible) return true;
    return false;
  }
  private end(): void {
    this.on = false;
    this.ground.visible = this.dark.visible = this.under.visible = this.mid.visible = this.over.visible = false;
  }
}
