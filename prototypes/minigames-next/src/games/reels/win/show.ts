// A win on the lines: a beam of light leaps from one winning symbol to the next, each turns over under its strike like a card and comes back in a gold
// frame, a blow of all of them together lights the whole room in their colour, and they live on while the sum counts. In a great win they vanish before
// that blow and fall back with it. Here is the order of it, what a blow does round itself (the room's light, lightning, a wave through the neighbours, the
// lamps, the quake, the eye) and the layers it is drawn in: the room and the light under the winners, the winners, the light over them. Built once with the reels.
import { Container } from "pixi.js";
import { Fold } from "../../../core/fold";
import { accent } from "../sound";
import { haptic } from "../../../core/telegram";
import type { ArtName } from "../../../design/art";
import { reelsLook, type Sym } from "../../../design/parts/reels";
import { actLook } from "../../../design/parts/reelsRigs";
import { ticketsLook } from "../../../design/parts/reelsTickets";
import { winLook } from "../../../design/parts/reelsWin";
import { approach, clamp01, hump, lerp, mixTint, smooth, TAU } from "../../../fx/curves";
import { type Emitter, scaled } from "../../../fx/particles";
import type { ReelsLine } from "../../../services/reels";
import { WinLine } from "../line";
import { burst } from "../parts";
import type { Cell, Reel } from "../reel";
import { Actor } from "./actor";
import { Forks } from "./forks";
import { main } from "./pose";
import { Room } from "./room";
import type { Tally } from "./tally";
import { Trace } from "./trace";

const V = winLook, R = reelsLook, B = V.beat, A = V.wave, S = V.streaks, J = V.jump, X = V.trick, G = V.grand, F = V.flies, W = R.stage.w;
/** `tries`: won attempts: a win like one of stars (`stars` says how big), but it is lit by its watches' own blue, throws gears in place of coins, and each watch throws a ticket */
export type Prize = "stars" | "video" | "sale" | "tries" | "coupon";
const WHITE: readonly number[] = [V.colors.white];
const between = (a: number, b: number): number => a + Math.random() * (b - a);

export interface WinHost {
  sparks: Emitter; coins: Emitter; reels: readonly Reel[];
  /** the field on which it all stands: the light over the winners moves with it */
  field: Container;
  camera: (k: number, x: number, y: number) => void; lamps: (k: number) => void;
  /** a blow the whole theatre feels, units */
  quake: (k: number) => void;
  /** the eye leaps nearer, 0..1 how far */
  leap: (k: number) => void;
  /** the drums are lit for a moment, `k` how far, 0..1 */
  glare: (tint: number, k: number) => void;
  /** the beam has struck this one: what lit it before goes out */
  pass: (cell: Cell) => void;
  /** a watch has rung: its ticket leaps out of its dial */
  ticket: (x: number, y: number) => void;
  /** a coupon: the winner `i` has done its act and throws a piece of it out of itself */
  throws: (i: number, x: number, y: number) => void;
}

export class WinShow {
  /** the room's light and what each card throws, on the drums under all the symbols */
  readonly ground = new Fold({ label: "winGround" });
  /** the velvet of the winning places; the ribbons and the lightning on it; the winners; the light over them */
  readonly dark = new Fold({ label: "winDark" });
  private readonly room = new Room();
  readonly under = new Fold({ label: "winLightUnder" });
  readonly mid = new Fold({ label: "winners" });
  readonly over = new Container({ label: "winLightOver" });
  /** the bolts from ball to ball */
  private readonly bolts = new Forks(true);
  readonly lines: WinLine[];
  private readonly actors: Actor[] = [];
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
  private readonly ids: Sym[] = [];
  private tier: (typeof V.tiers)[number] = V.tiers[0];
  private tricky = false;
  /** a big win: the line has its moment before the show: when all of them slam, how the light holds its breath, they have */
  private grand = false;
  private slam = 0;
  private held = false;
  private slammed = false;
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
  /** the won stars are on their way: the winners' light steps back, so far, 0..1 */
  private spent = false;
  private away = 0;
  /** what the last win was made of */
  private kept: Parameters<WinShow["begin"]> | null = null;
  private going = false;
  private readonly heart = { x: 0, y: 0 };
  /** a wide screen's columns stand before the edges of the field: the frames beside them are so much narrower there */
  private edge = 0;
  /** how high a place is */
  private tall = 1;
  /** the waves that run through the neighbours */
  private readonly waves = Array.from({ length: A.most }, () => ({ x: 0, y: 0, k: 0, t: Infinity }));
  private wave = 0;
  private waving = false;
  private near = false;
  /** `sum`: what the room's light goes with. Nobody plays in it until `cast` is through. */
  constructor(private readonly h: WinHost, private readonly sum: Tally) {
    this.cells = h.reels.flatMap((r) => r.cells);
    this.lines = Array.from({ length: R.win.lines }, (_, i) => new WinLine(V.line.paler[i]));
    this.traces = Array.from({ length: R.cols.length }, () => new Trace());
    for (const c of [this.ground, this.dark, this.under, this.mid, this.over]) c.eventMode = "none";
  }
  /** The winners, a line's a step (all of them in one frame took 35 ms of it on a slow phone), then all of it is laid in its order. */
  *cast(): Generator<void, void> {
    const host = { struck: (a: Actor): void => this.struck(a), beat: (a: Actor): void => this.beat(a), born: (a: Actor): void => this.born(a), gone: (a: Actor): void => this.gone(a) };
    for (let i = 0; i < R.win.lines * R.cols.length; i++) {
      if (i && i % R.cols.length === 0) yield;
      this.actors.push(new Actor(host));
    }
    this.ground.addChild(this.room.back, ...this.actors.map((a) => a.ring.halo));
    this.dark.addChild(...this.actors.map((a) => a.ring.back), ...this.actors.map((a) => a.burst));
    this.under.addChild(...this.lines, this.forks);
    this.mid.addChild(...this.actors.map((a) => a.ring.face), ...this.actors.map((a) => a.ring.lights), ...this.traces, ...this.actors.map((a) => a.shadow), ...this.actors.map((a) => a.body));
    this.over.addChild(this.room.wave, ...this.actors.map((a) => a.over), this.bolts, ...this.lines.map((l) => l.head));
    this.end();
  }
  /** Off it goes; `stars`: how big it is. When (s from now) the counter may begin. */
  begin(lines: readonly ReelsLine[], stars: number, prize: Prize, size: number, quick = false): number {
    const P = V.power, some = lines.slice(0, R.win.lines), turns = prize === "video" || prize === "sale" ? prize : null, paid = !turns && prize !== "coupon", small = paid ? clamp01(Math.log(stars / P.from) / Math.log(P.full / P.from)) ** P.bend : P.prize;
    this.rest();
    this.power = lerp(P.least, 1, small);
    this.share = small;
    this.treat = prize === "tries" ? "rl_gear_g" : "fx_coin";
    this.gives = prize === "tries" ? (1 << (some.length * R.cols.length)) - 1 : 0; // not-look: a bit a winner
    const brisk = quick && !turns, pace = brisk ? B.quick : 1;
    this.tier = V.tiers[0];
    for (const o of V.tiers) if (!paid || stars >= o.from) this.tier = o;
    this.tricky = this.tier.trick && paid && !quick && stars < R.flow.big;
    this.grand = paid && !quick && stars >= R.flow.big;
    this.tall = size;
    this.many = some.length;
    this.ids.length = this.live = 0;
    const hits = new Map<Cell, number>(), cols = new Map<Cell, number>(), owns = new Map<Cell, number>(), rests = new Map<Cell, number>();
    let last = 0;
    some.forEach((l, i) => {
      const at = i * B.next * pace, beats = B.hits.map((s) => s * pace), ys = this.h.reels.map((r, c) => r.rest(l.path[c])), id = this.h.reels[0].row(l.path[0]).id, hue = V.hues[id].light;
      this.ids.push(id);
      this.lines[i].lay(R.cols, ys, l.n, beats, at, hue);
      for (let c = 0; c < l.n; c++) {
        const cell = this.h.reels[c].row(l.path[c]);
        if (!hits.has(cell)) hits.set(cell, at + beats[c]);
        rests.set(cell, ys[c]);
        cols.set(cell, c);
        owns.set(cell, (owns.get(cell) ?? 0) | (1 << i));
      }
      last = Math.max(last, at + beats[l.n - 1]);
    });
    // a sum worth it is lit by gold whatever has won it: the light says how much, not what
    this.rich = prize === "stars" && stars >= V.gilt.sum[0] ? lerp(V.gilt.more[0], V.gilt.more[1], clamp01(Math.log(stars / V.gilt.sum[0]) / Math.log(V.gilt.sum[1] / V.gilt.sum[0]))) : 0;
    this.sum.gilt = this.gilt;
    this.all = last + B.all * pace + (this.tricky ? X.outS + X.gapS + X.inS : 0);
    this.slam = Math.max(G.slam, actLook[this.ids[0]].win.hit + (R.cols.length - 1) * G.lag);
    this.held = this.slammed = false;
    let x = 0, y = 0;
    for (const [cell, s] of hits) {
      const a = this.actors[this.live], order = this.live++, rest = rests.get(cell)!, col = cols.get(cell)!, side = col === 0 ? 1 : col === R.cols.length - 1 ? -1 : 0, mid = R.cols[col] + (side * this.edge) / 2, low = this.inRow(cell, R.cols.length - 1);
      this.owners[order] = owns.get(cell)!;
      x += mid / hits.size;
      y += rest / hits.size;
      a.start({ cell, wait: s, all: this.all - s, prize: turns && V.prize.art[turns], size: turns ? V.prize.k[turns] : 1, at: this.all - s + V.prize.at + order * V.prize.lag, power: this.power, few: hits.size > V.frame.few, order, lag: this.grand ? col * G.lag : order * V.prize.lag, slam: this.grand ? this.slam : 0, rest, mid, pace: brisk ? B.act : prize === "tries" ? ticketsLook.act : 1, trick: this.tricky, hue: V.hues[cell.id].light, gilt: this.rich > 0 || V.gilt.of.includes(cell.id), w: R.edges[1] - R.edges[0] - Math.abs(side) * this.edge, h: size, dx: side * (J.in.x + this.edge / 2), dy: J.in.y * this.inRow(cell, 0) - (J.in.cut / 2) * low, cut: J.in.cut * low, cap: Math.max(0, J.in.cap - rest + size / 2) * this.inRow(cell, 0), hoop: true });
    }
    this.heart.x = x;
    this.heart.y = y;
    this.free.length = 0;
    for (const c of this.cells) if (!hits.has(c)) this.free.push(c);
    this.t = 0;
    this.on = this.going = true;
    this.struckAll = this.hasty = this.again = this.spent = this.dimmed = false;
    this.kept = [lines, stars, prize, size, quick];
    this.leapt = this.word = Infinity;
    this.over.alpha = this.under.alpha = 1;
    this.away = 0;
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
    this.room.open(this.heart.x, this.heart.y, this.ids[0], this.tier.room, this.rich, true);
  }
  /** The reels have another height, `posts`: columns stand beside them. The winners that stood on them stand up again where their places are now. */
  place(size: number, posts: boolean): void {
    this.edge = posts ? J.in.post : 0;
    // there the wave of the room and the beam's head go behind the pillars and the cloth beside them, as all of the field does
    const { wave } = this.room, to = posts ? this.h.field : this.over;
    if (wave.parent !== to) {
      to.addChildAt(wave, posts ? to.children.length : 0);
      to.addChild(...this.lines.map((l) => l.head));
    }
    const { kept, spent } = this;
    if (!kept || kept[3] === size) return;
    kept[3] = size;
    // what turns into a prize is in the hands of that prize's own show
    if (!this.going || kept[2] === "video" || kept[2] === "sale") return;
    this.recall();
    if (spent) this.aside();
  }
  /** the colour of the win: its first line's */
  get hue(): number {
    return this.ids.length ? V.hues[this.ids[0]].light : V.colors.warm;
  }
  /** how much of its light the drums take */
  get dye(): number {
    return this.gilt ? V.gilt.dusk : V.dusk.hue;
  }
  /** it is lit by gold: its symbol's own light, or it is a great sum (`rich`: how much greater its fire is, 0: it is none) */
  private get gilt(): boolean {
    return this.rich > 0 || V.gilt.of.includes(this.ids[0]);
  }
  private rich = 0;
  /** the light of the ring that its sum strikes */
  get ring(): number {
    return V.hues[this.rich > 0 ? "horse" : (this.ids[0] ?? "horse")].ring;
  }
  /** from the count's moment on a big win's line has so many s of its own before its show */
  get finale(): number {
    return this.grand ? this.slam + G.after - B.count : B.big;
  }
  /** the won stars fly to the wallet: the room steps back */
  aside(on = true): void {
    this.spent ||= on;
    this.dimmed = on;
    this.room.aside(on);
  }
  private dimmed = false;
  /** how much of the room's light there is, 0..1; how low the lamps are in the breath of the trick, 0..1 */
  get glory(): number {
    return this.on ? this.room.level : 0;
  }
  get hush(): number {
    if (this.held) return X.lamps * smooth(0, G.hush, this.t - this.all - this.slam + G.hush);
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
    if (n >= 0) {
      this.lines[n].swell();
      this.aside(false);
    }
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
      x += this.actors[i].ring.back.x;
      y += this.actors[i].ring.back.y;
      m++;
    }
    if (m) this.room.move(x / m, y / m, this.ids[Math.max(0, n)]);
  }
  /** 1 in the row `n` from the top, else 0: the top one lies under the arch's edge, the last one stands behind the console's */
  private inRow(cell: Cell, n: number): number {
    for (const r of this.h.reels) if (r.row(n) === cell) return 1;
    return 0;
  }
  /** s since the beam has set off */
  get since(): number {
    return this.t;
  }
  get winners(): number {
    return this.live;
  }
  /** a star leaves the winner `i` on its way to the height `toY`: where from: the edge of its frame on that side, its figure stays clear; out of a hat it comes by its mouth */
  give(i: number, toY: number): { readonly x: number; readonly y: number } {
    const a = this.actors[i % Math.max(1, this.live)], P = this.given;
    a.give();
    P.x = a.x;
    P.y = a.y + (toY > a.y && a.id !== "hat" ? V.pour.from : -V.pour.from);
    return P;
  }
  private readonly given = { x: 0, y: 0 };
  /** the winners that have a ticket yet, a bit each; what flies where coins do */
  private gives = 0;
  private treat: ArtName = "fx_coin";
  /** the finger, or the quick mode, is in a hurry: every watch throws its ticket now, before it has rung */
  spill(): void {
    for (let i = 0; i < this.live; i++) this.ticket(this.actors[i]);
  }
  private ticket(a: Actor): void {
    const [x, y] = actLook.watch.hub, k = a.body.scale.x, mine = 1 << a.order;
    if (!(this.gives & mine)) return;
    this.gives &= ~mine;
    a.give();
    this.h.ticket(a.x + x * k, a.y + y * k);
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
    const quick = !this.again && (this.kept?.[4] ?? false);
    for (const a of this.actors) if (a.on) a.leave(slow ? Q.wait + (quick ? 0 : Q.lag * n++) : -1, quick ? Q.quick : Q.s);
    if (was || !slow) this.room.sink(slow ? (quick ? V.room.quickS : V.room.sinkS) : V.room.outS);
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
    this.room.sink(V.room.handS);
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
    this.bolts.still();
    this.room.still();
    this.calm();
  }
  private calm(): void {
    this.held = false;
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
    accent("flash");
    haptic("tick");
    this.shoot(x, y, S.hit * power);
    this.forks.strike(x, y, lerp(0.7, 1, power), V.hues[a.id].light); // not-look: the smallest win's share
    this.ripple(x, y, A.push * power);
    h.lamps(V.lamps.hit * power);
  }
  private blow(): void {
    const { h, power, tier, grand } = this;
    accent(power < V.power.heavy ? "line" : "heavy");
    haptic(power < V.power.heavy ? "spinStart" : "big");
    this.struckAll = true;
    for (let i = 0; i < this.live; i++) {
      const a = this.actors[i];
      if (!a.cell) continue;
      this.shoot(a.x, a.y, tier.sparks);
      // a big win keeps its gold for its show; a coupon is paper, not money
      if (!grand && this.kept?.[2] !== "coupon") this.coins(a.x, a.y, tier.coins);
    }
    for (let i = 0; i < this.many; i++) {
      this.lines[i].dim(false);
      this.lines[i].swell();
    }
    this.room.open(this.heart.x, this.heart.y, this.ids[0], tier.room, this.rich);
    this.ripple(this.heart.x, this.heart.y, A.all * power);
    h.lamps(V.lamps.all);
    h.quake(grand ? G.quake[0] : tier.quake);
    h.leap(this.share);
  }
  /** a big win: the light holds its breath, then all that hung over the player has slammed at once */
  private moment(): void {
    const at = this.t - this.all;
    if (!this.held && !this.slammed && at >= this.slam - G.hush) {
      this.held = true;
      for (let i = 0; i < this.many; i++) this.lines[i].dim(true);
    }
    if (this.slammed || at < this.slam) return;
    this.held = false;
    this.slammed = true;
    accent("boom");
    haptic("big");
    for (let i = 0; i < this.many; i++) {
      this.lines[i].dim(false);
      this.lines[i].swell();
    }
    for (let i = 0; i < this.live; i++) this.shoot(this.actors[i].x, this.actors[i].y, G.sparks);
    this.room.open(this.heart.x, this.heart.y, this.ids[0], this.tier.room, this.rich);
    this.ripple(this.heart.x, this.heart.y, A.all);
    this.h.lamps(G.lamps);
    this.h.quake(G.quake[1]);
  }
  /** a good win's crown: its word strikes `s` s from now; `y`: the console's edge; `plain`: the word strikes alone, no fountain, and nobody leaps; `over`: where it stands, the winners under it step back */
  crown(y: number, s: number, plain = false, over = Infinity): void {
    for (let i = 0; i < this.live; i++) if (Math.abs(this.actors[i].y - over) < this.tall / 2) this.actors[i].under(); // not-look: its row
    this.word = s;
    this.plain = plain;
    this.desk = y;
  }
  /** a finger is in a hurry and the word has not struck yet: it does so many times sooner; how many s from now, 0: it has struck */
  hasten(k: number): number {
    if (this.word === Infinity) return 0;
    return (this.word /= k);
  }
  /** the word has struck, and that is the blow of the win: the coins shoot up, then all of them leap together, and slam */
  private crowns(): void {
    const Q = V.leap;
    this.word = Infinity;
    accent("gleam");
    haptic("big");
    if (!this.plain) this.fountain(this.desk);
    this.room.ring();
    this.ripple(this.heart.x, this.heart.y, A.all);
    this.h.lamps(V.lamps.last);
    this.h.quake(this.plain ? Q.quake : Q.word);
    if (this.plain) return;
    this.leapt = -Q.lag;
    for (let i = 0; i < this.live; i++) this.actors[i].leap(Q.lag);
  }
  private word = Infinity;
  private plain = false;
  private desk = 0;
  private leapt = Infinity;
  private slams(dt: number): void {
    const Q = V.leap;
    this.leapt += dt;
    if (this.leapt < Q.s) return;
    this.leapt = Infinity;
    accent("land");
    haptic("big");
    for (let i = 0; i < this.live; i++) this.shoot(this.actors[i].x, this.actors[i].y, Q.sparks);
    for (let i = 0; i < this.many; i++) this.lines[i].swell();
    this.room.ring();
    this.ripple(this.heart.x, this.heart.y, A.push);
    this.h.lamps(V.lamps.all);
    this.h.quake(Q.quake);
  }
  /** coins shoot up out of the two lower corners; `y`: the console's edge */
  fountain(y: number): void {
    const C = V.coin, Q = V.fountain;
    for (let i = 0, m = scaled(2 * Q.n); i < m; i++) { // not-look: both corners
      const d = i % 2 ? 1 : -1;
      this.h.coins.add({ art: this.treat, x: W / 2 - d * (W / 2 - Q.x), y: y + Q.under, vx: d * between(Q.vx, Q.vxMax), vy: -between(Q.v, Q.vMax), g: C.g, drag: C.drag, size: between(Q.size, Q.sizeMax), life: Q.life, fade: C.fade, vf: between(C.flip, C.flipMax), vr: 0, delay: i * Q.lag });
    }
  }
  /** the trick: it is not there any more */
  private gone(a: Actor): void {
    this.shoot(a.x, a.y, X.sparks);
    this.glint(a.x, a.y);
    if (a.order === 0) haptic("tick");
  }
  /** `side`: how far from `x` they start, on either side, and then they fly away from it: a number there stays readable */
  coins(x: number, y: number, n: number, side = 0): void {
    const C = V.coin;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const d = i % 2 ? 1 : -1, a = -Math.PI / 2 + (side ? d * between(0, C.fan) : between(-C.spread, C.spread)), v = side ? between(C.v, C.vMax) : Math.min(between(C.v, C.vMax), Math.sqrt(2 * C.g * Math.max(C.sizeMax, y - C.ceil)));
      this.h.coins.add({ art: this.treat, x: x + (side ? d * side : C.ring * Math.cos(a)), y: y + (side ? 0 : C.ring * Math.sin(a)), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: C.g, drag: C.drag, size: between(C.size, C.sizeMax), life: C.life, fade: C.fade, vf: between(C.flip, C.flipMax), vr: 0 });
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
  /** lights that fly up and down from the edge of a winner's frame: what stands in it stays clear */
  private shoot(x: number, y: number, n: number): void {
    const Q = V.streak, w = ((R.edges[1] - R.edges[0]) / 2) * S.edge, high = (this.tall / 2) * S.edge;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const d = i % 2 ? 1 : -1, a = between(-S.fan, S.fan), dx = Math.sin(a), dy = d * Math.cos(a), r = Math.min(w / Math.max(Math.abs(dx), 1e-3), high / Math.abs(dy)), v = between(Q.vMin, Q.vMax); // not-look: never through nothing
      this.h.sparks.add({ art: Q.arts[0], x: x + dx * r, y: y + dy * r, vx: dx * v, vy: dy * v, g: Q.g, drag: Q.drag, size: between(Q.sizeMin, Q.sizeMax), life: between(Q.lifeMin, Q.lifeMax), fade: Q.fade, align: true });
    }
  }
  /** it has turned over into what was won */
  private born(a: Actor): void {
    accent("tick");
    haptic("tick");
    this.shoot(a.x, a.y, V.prize.streaks);
    this.glint(a.x, a.y);
  }
  private glint(x: number, y: number): void {
    const Q = V.glint;
    this.h.sparks.add({ art: "fx_glint", x, y, vx: 0, vy: 0, g: 0, size: Q.size, grow: Q.grow, life: Q.life, fade: Q.fade, vr: Q.turn });
  }
  /** the blow of a symbol's own act: what it is known for flies out of it */
  private beat(a: Actor): void {
    if (this.kept?.[2] === "coupon" && a.beats === main(a.id)) this.h.throws(a.order, a.x, a.y);
    // shown once more, or paid, it only lives: the stars on their way to the wallet are the news, and nothing hangs in the air as the next scene comes
    if (this.again || (this.spent && a.beats !== main(a.id))) return;
    if (a.beats === main(a.id)) this.ticket(a);
    const { h } = this, X = actLook, k = a.body.scale.x, first = a.beats === main(a.id) ? 0 : 1, share = this.live > V.frame.few ? V.jump.crowd : lerp(V.jump.crowd, 1, this.power); // not-look: the place of the act's own blow in each list
    const many = (of: readonly [number, number]): number => Math.max(1, Math.round(of[first] * share)), px = (p: readonly [number, number]): number => a.x + p[0] * k, py = (p: readonly [number, number]): number => a.y + p[1] * k; // frame-ok: once a beat
    const shine = (of: readonly (readonly [number, number])[], n: number): void => { // frame-ok: as above
      for (let i = 0, at = Math.floor(Math.random() * of.length); i < n; i++) this.glint(px(of[(at + i) % of.length]), py(of[(at + i) % of.length]));
    };
    switch (a.id) {
      case "hat": return this.spout(px(X.hat.mouth), py(X.hat.mouth), many(F.coins));
      case "seven":
        this.lumps("stones", px([0, X.seven.foot]), py([0, X.seven.foot]), "rl_w_bit", many(F.stones), F.rubies);
        return shine(X.seven.gems, first || share < 1 ? 1 : 3); // not-look: how many stones flash
      case "cards":
        for (let i = 0, n = scaled(many(F.cards)); i < n; i++) this.lumps("cards", px(F.tips[1]), py(F.tips[1]), F.packs[(a.beats + a.order + i) % F.packs.length], 1); // not-look: another card each time, one at a time
        return shine(F.tips, first ? 1 : F.tips.length);
      case "orb": return this.discharge(a, k);
      case "horse":
        this.lumps("stars", px(X.horse.hoof), py(X.horse.hoof), "rl_star", many(F.stars));
        return burst(h.sparks, px(X.horse.hoof), py(X.horse.hoof), F.dust);
      case "watch":
        this.hours(a.x + X.watch.hub[0] * k, a.y + X.watch.hub[1] * k, F.hours[first]);
        this.lumps("gears", a.x, a.y, "rl_gear_g", many(F.gears), F.brass);
        return shine(X.watch.gems, 1);
      case "heart": return this.lumps("hearts", a.x, a.y, "rl_w_love", many(F.hearts), F.pinks);
      case "jester":
        shine(X.jester.bells, 1);
        this.bits(a.x, a.y, "rl_w_bit", many(F.bits), F.colours);
    }
  }
  /** the hat pours: coins shoot up out of its mouth one after another and fall down round it */
  private spout(x: number, y: number, n: number): void {
    const C = V.coin, P = F.pour;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const a = between(-P.spread, P.spread), v = Math.min(between(P.v, P.vMax), Math.sqrt(2 * C.g * Math.max(C.sizeMax, y - C.ceil))); // not-look: how high it gets
      this.h.coins.add({ art: "fx_coin", x, y, vx: Math.sin(a) * v, vy: -Math.cos(a) * v, g: C.g, drag: C.drag, size: between(P.size, P.sizeMax), life: C.life, fade: C.fade, vf: between(C.flip, C.flipMax), vr: 0, delay: i * P.lag });
    }
  }
  /** the ball strikes: at the next ball of its line over the field, and all round itself */
  private discharge(a: Actor, k: number): void {
    const O = V.line.fork.bolt, [mx, my] = actLook.orb.mid, x = a.x + mx * k, y = a.y + my * k, to = this.actors[(a.order + (a.beats % 2 ? 1 : this.live - 1)) % Math.max(1, this.live)]; // not-look: now the one after it, now the one before
    this.glint(x, y);
    this.forks.strike(x, y, O.own, V.hues.orb.light);
    if (to !== a && to.cell) this.bolts.leap(x, y, to.x + mx * k, to.y + my * k, O.tint);
  }
  /** the light of the hours flies out of the watch */
  private hours(x: number, y: number, n: number): void {
    const Q = F.hour;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const a = (i / m) * TAU, c = Math.cos(a), s = Math.sin(a);
      this.h.sparks.add({ art: V.streak.arts[0], x: x + c * Q.r, y: y + s * Q.r, vx: c * Q.v, vy: s * Q.v, g: 0, drag: Q.drag, size: Q.size, life: Q.life, fade: Q.fade, align: true, tint: Q.tint });
    }
  }
  /** things with a weight thrown up and to both sides: cards, gears, stars, stones, hearts */
  private lumps(what: "cards" | "gears" | "stars" | "stones" | "hearts", x: number, y: number, art: ArtName, n: number, tints: readonly number[] = WHITE): void {
    const Q = V.lump, P = Q[what], love = what === "hearts";
    for (let i = 0, m = scaled(n); i < m; i++)
      this.h.coins.add({
        art, x, y, vx: between(-P.v, P.v), vy: -between(P.up / 2, P.up), g: love ? V.bit.g : Q.g, drag: love ? V.bit.drag : Q.drag, size: between(P.size, P.sizeMax), life: Q.life, fade: Q.fade, tint: tints[i % tints.length], // not-look: the lowest go half as high
        rot: love ? 0 : between(0, TAU), vr: love ? 0 : between(-Q.spin, Q.spin), vf: P.flipMax ? between(P.flip, P.flipMax) : 0, sway: love ? V.bit.sway : 0,
      });
  }
  /** small light things thrown up that turn and sway down: confetti */
  private bits(x: number, y: number, art: ArtName, n: number, tints: readonly number[]): void {
    const P = V.bit;
    for (let i = 0, m = scaled(n); i < m; i++)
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
    if (this.leapt < Infinity && this.going) this.slams(dt);
    if (this.word < Infinity && this.going && (this.word -= dt) <= 0) this.crowns();
    this.shine(dt);
    if (this.touring >= 0) {
      this.touring += dt;
      const n = Math.floor((this.touring - this.lead) / V.tour.each);
      this.single(n < this.many ? n : -1);
    }
    if (this.going && this.grand && this.struckAll && !this.hasty) this.moment();
    for (let i = 0; i < this.lines.length; i++) this.lines[i].step(dt);
    for (let i = 0; i < this.actors.length; i++) this.actors[i].step(dt);
    for (let i = 0; i < this.traces.length; i++) this.traces[i].step(dt);
    this.forks.step(dt);
    this.bolts.step(dt);
    this.room.step(dt);
    for (let j = 0; j < A.most; j++) {
      const w = this.waves[j];
      w.t += dt;
      if (w.t > 1) w.t = Infinity;
    }
    this.sway();
    this.eye();
    this.away = approach(this.away, this.dimmed ? 1 : 0, V.home.dim.rate, dt);
    this.under.alpha = lerp(1, V.home.dim.a, this.away);
    over.position.copyFrom(h.field.position);
    over.scale.copyFrom(h.field.scale);
    over.pivot.copyFrom(h.field.pivot);
    if (!this.going && this.room.level <= 0 && !this.busy()) this.end();
  }
  /** the room's light goes with the sum; its blow lights the drums and those that have not won too, the nearest most */
  private shine(dt: number): void {
    const { sum, free, heart } = this, D = V.dusk, on = this.going && !this.grand, hot = on ? sum.flash : 0, to = on ? sum.climb : 0;
    this.room.with(on ? sum.light : 1, hot, dt);
    if (!hot && !to && !this.lit) return;
    let k = hot || approach(this.lit, to, 1 / V.room.goS, dt);
    if (!to && k < 0.01) k = 0; // not-look: nobody sees less
    this.lit = k;
    // the dark comes back from who has laid it: nobody darkens or lights them while a sum stands
    this.h.glare(D.blow, k);
    if (this.going) for (let i = 0; i < free.length; i++) free[i].mute(mixTint(D.dim, D.blow, k * clamp01(1 - D.far * Math.hypot(free[i].x - heart.x, free[i].y - heart.y))));
  }
  private lit = 0;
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
