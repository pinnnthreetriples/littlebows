// The theatre of «Барабаны» put together: the paper reels, the arch with the counter, the console, and one layer of light over them all.
// The pictures lie on one or two pages, so what stands under the lights is a draw call or two and the lights another. Placed once a layout.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { ease } from "../../design/tokens";
import { accent } from "./sound";
import { haptic } from "../../core/telegram";
import { reelsLook, type Sym } from "../../design/parts/reels";
import { archLook } from "../../design/parts/reelsArch";
import type { Moment } from "../../design/parts/reelsDeskMoves";
import { Lamps } from "./lamps";
import { Magic } from "./magic";
import { SpinFx } from "./spinFx";
import { TenseFx } from "./tenseFx";
import { fieldLook } from "../../design/parts/reelsField";
import { quakeLook } from "../../design/parts/reelsQuake";
import { rushLook } from "../../design/parts/reelsRush";
import { spinLook } from "../../design/parts/reelsSpin";
import { approach, clamp01, lerp, mixTint, outBack } from "../../fx/curves";
import type { Purchase } from "../../services/reels";
import type { Acts } from "./acts";
import { ArchRig } from "./archRig";
import { Big } from "./big/show";
import { Catch } from "./catch";
import { Counter } from "./counter";
import { Coupon, type CouponHost } from "./coupon";
import { Desk, garland, star, type ButtonName } from "./desk";
import { DeskRig } from "./deskRig";
import { Endings } from "./endings";
import { Eye } from "./eye";
import { Field } from "./field";
import { Film } from "./film";
import { Flock } from "./flock";
import { hoist } from "./hoist";
import { greet } from "./greet";
import { Life } from "./life";
import { Marquee } from "./marquee";
import { WinShow } from "./win/show";
import { Tally } from "./win/tally";
import { Tickets } from "./win/tickets";
import { bake, down, middle } from "./parts";
import { Posts } from "./posts";
import { Quake } from "./quake";
import { Reel } from "./reel";
import { words as reelsWords } from "../../i18n/reels/ru";
import { Sale } from "../sale/page";
import { Hall } from "../sale/hall";
import { Board } from "./states/board";
import { feels } from "./states/boardMoves";
import { Sky } from "./sky";
import { ticketBakes } from "../sale/till";
import { Walled, walls } from "./walled";
import { Wind } from "./wind";
import { Rush } from "./windRush";
import { Watch } from "./windWatch";
import { Works } from "./windWorks";

const R = reelsLook, W = R.stage.w, ROWS = 4;

export interface StageHost {
  press: () => void; touch: () => boolean; button: (b: ButtonName) => void;
  /** a row of spins that the emerald would end */
  rowGoes: () => boolean;
  /** the reel `i` has struck its place; three alike stand and the last one still runs */
  hit: (i: number) => void; tense: () => void;
  /** a blow of a win: the lamps blaze, how much */
  lamps: (k: number) => void;
  /** the velvet of the discount is shut over the reels for the last time */
  hidden: () => void;
  /** a tap on the reels, or on the big win over them, while a win is shown */
  hurry: () => void;
  /** the won video, or the key it was sold for, has flown into the counter */
  landed: (f: "keep" | "sell") => void;
  /** a won coupon */
  coupon: Pick<CouponHost, "blown" | "sealed" | "goes" | "taken">;
  /** nobody chose: it goes up in smoke */
  gone: () => void; topup: (need: number) => Promise<boolean>; buy: (chests: readonly number[], price: number) => Promise<Purchase>; taken: () => readonly number[]; balance: () => number;
}

/** a flat rectangle: one white pixel stretched */
function plain(color: number): Sprite {
  const s = middle(Texture.WHITE);
  s.anchor.set(0);
  s.tint = color;
  return s;
}

/** its parts while it is put together (`Stage.parts`); afterwards nobody may put another thing in their place */
interface Parts {
  tally: Tally; counter: Counter; arch: ArchRig; drums: Field; reels: Reel[]; tickets: Tickets; win: WinShow; desk: Desk; bulbs: Sprite[]; marquee: Marquee; wind: Wind; sale: Sale;
  coupon: Coupon; spin: SpinFx; tense: TenseFx; magic: Magic; lamps: Lamps; flock: Flock; big: Big; gears: Catch; film: Film; life: Life; endings: Endings; board: Board;
}
export class Stage {
  /** A group of its own: a blow moves one matrix on the graphics card, not the 3000 objects under it (Pixi walks the hidden ones too: a quarter
   *  of the time of a great win). What it draws shares no batch with what lies outside of it, so the page's colour stands in it too. */
  readonly root = new Container({ label: "reelsStage", isRenderGroup: true });
  /** a blow the whole theatre feels */
  readonly quake = new Quake(this.root, W / 2, () => this.settle()); // not-look: the middle
  /** the eye that lives with a spin and comes nearer at a win */
  private readonly eyes = new Eye(this.quake);
  /** everything on the paper: it jumps when a reel lands */
  readonly field = new Container({ label: "field" });
  /** a win on the lines: the beam, the winners in their light */
  readonly win!: WinShow;
  readonly reels!: Reel[];
  readonly counter!: Counter;
  readonly desk!: Desk;
  readonly wind!: Wind;
  readonly film!: Film;
  readonly sale!: Sale;
  readonly big!: Big;
  readonly gears!: Catch;
  readonly coupon!: Coupon;
  readonly flock!: Flock;
  /** what the machine says for itself: a prize waits, the prizes are over */
  readonly board!: Board;
  /** the sum of a good win as it grows on the field */
  readonly tally!: Tally;
  /** the attempts of a win: out of the watches, beside their sum, into the console */
  readonly tickets!: Tickets;
  /** the light and the weight of a spin; the wait for the fourth reel */
  readonly spin!: SpinFx;
  readonly tense!: TenseFx;
  /** what the ruby lets out as it is pressed; what the lamps play */
  readonly magic!: Magic;
  readonly lamps!: Lamps;
  /** how much the last reel's paper is kept in the light when the others go dark */
  spot = 0;
  private dusk = 0xffffff; // not-look: no tint
  /** how the theatre lives while nobody spins */
  readonly life!: Life;
  /** what the symbols do when nothing has come */
  readonly endings!: Endings;
  readonly sparks = new Walled(true, true);
  readonly coins = new Walled(false, true);
  /** the arch's eight lamps, then the console's sixteen; what they play at rest */
  readonly bulbs!: Sprite[];
  readonly marquee!: Marquee;
  /** the drums' colour: they go dark round a win */
  set ground(tint: number) {
    this.dusk = tint;
    this.drums.tint = tint;
    if (this.spot > 0) this.lastPaper();
  }
  private lastPaper(): void {
    this.drums.last = mixTint(this.dusk, 0xffffff, this.spot); // not-look: no tint
  }
  readonly drums!: Field;
  /** what is behind the drums until they hang: nothing else is drawn there */
  private readonly shaft = middle(bake("rl:shaft", 8, 256, (c) => { // not-look: a strip to be stretched
    c.fillStyle = down(c, 0, 256, R.entry.shaft); // not-look: all of it
    c.fillRect(0, 0, 8, 256); // not-look: as above
  }, 1)); // not-look: a unit left off the picture's clear edge
  /** the way in: the dark under the drums' feet until the console stands before it */
  private readonly pit = plain(R.entry.pit);
  /** the theatre's dark top behind the arch, up to the screen's edge */
  private sky!: Sky;
  private readonly foot = plain(R.stage.footColor);
  private readonly low = new Container({ label: "low" });
  /** a wide screen's own columns, before the ends of the arch and of the console */
  private readonly posts = new Posts();
  private readonly archBody = new Container({ label: "arch" });
  readonly arch!: ArchRig;
  /** the console stands (0) or has sunk under the screen (1); how far that is */
  private down = 0;
  private depth = 0;
  private hidden = false;
  cell = 1;
  /** where the console begins (its box) */
  deskY = 0;

  constructor(private readonly acts: Acts, private readonly start: readonly (readonly Sym[])[], private readonly on: StageHost) {}
  /** It is put together a part at a time (`yield`: the next frame may be drawn), whole when this is over: all at once it stopped the home for half a second on a slow phone. */
  *parts(this: Stage & Parts): Generator<void, void> {
    const { acts, start, on } = this;
    this.counter = new Counter();
    yield;
    this.tally = new Tally(() => { accent("tick"); haptic("tick"); });
    yield;
    this.arch = new ArchRig(this.counter);
    yield;
    const ground = new Container({ label: "ground" }), cells = new Container({ label: "cells" }), over = new Container({ label: "over" });
    const arch = this.archBody, lights = new Container({ label: "lights" });
    this.drums = new Field(ground, new Container({ label: "cloths" }), new Container({ label: "bars" }));
    yield;
    this.reels = R.cols.map((x, i) => new Reel(x, start.map((r) => r[i]), cells, this.drums.drums[i], { hit: () => {
      this.spin.blow(i);
      // the quick mode's last blow stands for all four
      const chord = this.wind.brisk && i === ROWS - 1, k = chord ? spinLook.blow.chord.quake : this.wind.blow(i);
      this.quake.hit(k, chord ? quakeLook.stop.brief : undefined);
      this.eyes.blow(i, k / quakeLook.at.reels[i]);
      // the console it strikes gives under it, the later the reel the deeper
      if (k) (this.given = 0), (this.giveK = k * spinLook.blow.give);
      // what stands beside it hops, the nearest first
      for (let c = 0; c < i; c++) this.reels[c].feel(i);
      this.wind.struck();
      on.hit(i);
    }, stand: () => this.wind.stand() }));
    this.tickets = new Tickets(this.sparks, this.tally);
    yield;
    this.win = new WinShow({ ticket: (x, y) => this.tickets.leap(x, y), sparks: this.sparks, coins: this.coins, reels: this.reels, field: this.field, camera: (k, x, y) => this.nearer(k, x, y), lamps: (k) => on.lamps(k), quake: (k) => this.quake.hit(k), leap: (k) => this.eyes.leap(k), pass: (cell) => this.spin.pass(cell), throws: (i, x, y) => this.coupon.piece(i, x, y), glare: (tint, k) => void (this.drums.tint = mixTint(this.dusk, tint, k)) }, this.tally);
    yield;
    yield* this.win.cast();
    yield;

    this.sky = new Sky(this.arch.bulbs);
    arch.addChild(this.sky.body, this.arch.body);
    yield;
    star();
    yield;
    const lamps = garland(), rig = new DeskRig(lamps);
    yield;
    this.desk = new Desk(acts, on, lamps, rig);
    yield;
    this.foot.width = W;
    this.low.addChild(this.foot, this.desk);
    this.desk.moves.mate = this.arch.moves;
    this.bulbs = [...this.arch.bulbs, ...this.desk.bulbs];
    this.marquee = new Marquee(R.arch.bulbs.length, this.bulbs.length);
    yield;

    lights.eventMode = "none";
    lights.addChild(this.arch.lights, this.desk.lights, this.win.over, this.counter.light);
    const works = new Works(), rush = new Rush();
    yield;
    const watch = new Watch(this.sparks);
    yield;
    this.wind = new Wind({
      watch, works, rush, acts, desk: this.desk, reels: this.reels, sparks: this.sparks, coins: this.coins, bulbs: this.bulbs, over, lights, quake: (a) => this.quake.hit(a),
      shake: (y, s) => this.shake(y, s), camera: (k, x, y) => this.nearer(k, x, y), rowGoes: on.rowGoes, tense: on.tense, hastened: () => this.tense.hurry(spinLook.tense.hastened.s), hurry: on.hurry,
    });
    yield;
    for (const step of ticketBakes()) {
      step();
      yield;
    }
    const hall = new Hall();
    yield;
    this.sale = new Sale({ hall, exit: () => reelsWords.alone, acts, sparks: this.sparks, coins: this.coins, shake: (y, s) => this.shake(y, s), quake: (a) => this.quake.hit(a), camera: (k, x, y) => this.nearer(k, x, y), lamps: on.lamps, hidden: on.hidden, buy: on.buy, taken: on.taken, topup: on.topup, balance: on.balance, arch: (bare) => this.strip(bare), cloak: (on) => this.cloak(on) });
    yield;
    this.coupon = new Coupon({ sparks: this.sparks, coins: this.coins, quake: (a) => this.quake.hit(a), lamps: on.lamps, camera: (k, x, y) => this.nearer(k, x, y), ...on.coupon });
    yield;
    this.spin = new SpinFx({ reels: this.reels, sparks: this.sparks, bulbs: this.bulbs });
    yield;
    this.tense = new TenseFx({ reel: this.reels[ROWS - 1], sparks: this.sparks, jolt: (y) => this.quake.hit(y), beat: () => {
      accent("pulse");
      haptic("press");
      this.desk.moves.beat();
    }, snapped: () => {
      accent("snap");
      haptic("press");
      this.lamps.flare(1);
    } });
    this.magic = new Magic(this.bulbs);
    this.lamps = new Lamps(this.bulbs);
    yield;
    this.shaft.anchor.set(0);
    this.shaft.visible = this.pit.visible = false;
    this.field.addChild(this.shaft, ground, this.tense.veil, this.win.ground, this.spin.behind, cells, this.spin.over, this.drums.shade, this.pit, this.win.dark, this.win.under, this.win.mid, this.tense.frame, this.tense.glare, this.spin.glare);
    this.flock = new Flock(this.sparks);
    this.board = new Board(feels(this));
    yield;
    this.big = new Big({
      sparks: this.sparks, flakes: this.coins, tap: on.hurry, value: (v) => this.counter.set(v), follow: (v, now) => this.counter.follow(v, now), quake: (a) => this.quake.hit(a), lamps: on.lamps, bulbs: () => this.bulbs, room: (tint) => void (arch.tint = this.low.tint = this.posts.tint = this.sky.wings.tint = tint),
      field: this.field, cells: () => this.reels.flatMap((r) => r.cells), camera: (k, x, y) => this.nearer(k, x, y),
    });
    yield;
    this.gears = new Catch({
      sparks: this.sparks, coins: this.coins, say: (g) => this.counter.say(g), punch: () => this.counter.punch(), lamps: (n) => this.wind.clockwork(n), blaze: on.lamps, laps: () => {
        this.lamps.run(0);
        this.lamps.rise(this.lamps.climb);
      }, shake: (y, s) => this.shake(y, s), quake: (a) => this.quake.hit(a), wake: () => this.desk.wake(), camera: (k, x, y) => this.nearer(k, x, y),
      turn: (by) => void (this.wind.gear += by),
      // the light leaves the emerald and the console sleeps under the gears; their sum strikes it awake
      gem: () => {
        const { desk } = this;
        if (desk.dusk) desk.wake();
        else desk.doze(1);
        desk.go();
      },
    });
    yield;
    this.film = new Film({ acts, sparks: this.sparks, flakes: this.coins, landed: on.landed, gone: on.gone, shake: (y, s) => this.shake(y, s), quake: (a) => this.quake.hit(a), lamps: (k) => this.lamps.flare(k), run: () => this.lamps.run(0), desk: (k) => this.desk.doze(k), camera: (k, x, y) => this.nearer(k, x, y) });
    yield;
    this.life = new Life({ arch: this.arch, reels: this.reels, drums: this.drums.drums, columns: this.drums.columns, bulbs: this.bulbs, marquee: this.marquee, desk: this.desk, wind: this.wind, counter: this.counter, magic: this.magic, lamps: this.lamps, sparks: this.sparks, quake: (k) => this.quake.hit(k), covered: () => !!this.board.says || this.film.visible || this.big.visible || this.sale.on || this.gears.on || this.coupon.on });
    yield;
    this.endings = new Endings({ reels: this.reels, act: (c) => void this.life.act(c, false), solo: () => this.life.shrugOff(), breeze: (at) => this.spin.breeze(at), thud: (k) => this.quake.hit(k), call: (at) => {
      this.pulse(at);
      this.life.toll(at);
    } });
    this.field.addChildAt(this.life.revue.body, this.field.getChildIndex(this.tense.frame) + 1);
    lights.addChildAt(this.life.air, 0);
    lights.addChildAt(this.sky.dust, 0);
    lights.addChildAt(this.sale.runs, 0);
    lights.addChild(this.sale.air.over, this.sale.crownLights, this.sale.reveal.lights, this.coupon.lights, this.spin.air, this.big.over, this.gears.over, this.tally.shine, this.tickets.shine, this.flock.tails, this.sparks, this.life.shine);
    this.root.addChild(this.field, this.wind.zone, over, this.film, this.big, this.gears.veil, arch, this.arch.lamps, this.sale.root, this.sale.curtain, this.sale.crown, this.sale.reveal.back, this.sale.reveal.body, this.tally.back, this.coupon.back, this.low, this.posts, this.gears.root, this.magic.body, this.coins, this.big.near, this.tally.body, this.tickets.body, this.coupon.body, lights, this.gears.front, this.wind.mouth, this.wind.words, this.board, this.flock);
    this.root.boundsArea = new Rectangle(0, 0, W, W);
    this.root.addChildAt(this.sky.wings, this.root.getChildIndex(arch));
  }
  /** The words the machine says for itself, a small piece a step: a prize may wait for him as he comes in. And the clockwork's paints, once it has its place. */
  words(): (() => void)[] {
    return [...this.wind.steps(), ...this.board.steps(this.sale.onScreen)];
  }
  /** The code of a frame, run once before the first one: read and compiled for the first time it took 60 ms of the frame the reels come in with. Nothing moves by it. */
  first(): (() => void)[] {
    const still = 0;
    return [() => this.wind.step(still), () => this.step(still), () => this.counter.step(still), () => this.life.step(still, false), () => this.desk.step(still)];
  }
  /** What the rare shows still need, a small piece a step: the way in does not wait for them. The last step seats them. */
  steps(): (() => void)[] {
    return [...this.sale.steps(), ...this.big.steps(), ...this.gears.steps(), ...this.coupon.steps(), () => {
      this.whole = true;
      this.seats();
    }];
  }
  private whole = false;
  /** the places of the rare shows, for when they are made */
  private seats = (): void => undefined;
  /** the arch with its cloth, the console: each is in its place, nothing behind it is seen (a blow's own give is met by the drums, which go on under the console) */
  get roofed(): boolean {
    return Math.abs(this.up) < 0.001 && this.archBody.visible && this.archBody.alpha === 1; // not-look: no crack, all of it
  }
  get floored(): boolean {
    return Math.abs(this.drop) < 0.001 && this.down === 0 && this.low.visible; // not-look: as above
  }
  /** where the reels stand from edge to edge and nothing behind them is seen: from the arch's foot to the console, units */
  get solid(): { from: number; to: number } {
    return { from: R.top, to: this.deskY };
  }
  /** What only the way in shows, a moment after it began: what the drums fall through, and the end of one (all have the same picture). Drawn ahead with the rest,
   *  or the page of small pictures they stand on may go to the graphics card in the middle of their fall. */
  get falling(): Container[] {
    return [this.shaft, this.drums.drums[0].end];
  }
  /** `h`: the stage's height, units; `foot`: how much lies under the console; `over`: how much lies over the arch; `wide`: the screen's width */
  place(h: number, foot: number, over: number, wide: number): void {
    for (const _ of this.seating(h, foot, over, wide));
  }
  /** the same a part at a time (`yield`), for the first time: everything finds its place and is drawn for its size then */
  *seating(h: number, foot: number, over: number, wide: number): Generator<void, void> {
    const C = R.console, F = R.field, top = R.top;
    this.deskY = h - C.h * C.k;
    this.cell = (this.deskY + C.over - top) / ROWS;
    const low = this.deskY + F.down;
    this.drums.place(top, low, this.deskY, this.cell);
    this.life.place(top, low, this.deskY);
    yield;
    for (const r of this.reels) r.place(top, this.cell);
    yield;
    // down to the console's edge where it hangs before it claps shut
    this.shaft.y = top - R.paper.above;
    this.shaft.setSize(R.stage.w, low + R.entry.desk - this.shaft.y);
    this.pit.y = this.deskY + fieldLook.shadeDown - 1; // not-look: no crack
    this.pit.setSize(R.stage.w, R.entry.desk + F.down);
    this.sky.place(over, h + foot, wide);
    this.posts.place(h + foot, top, this.deskY, wide);
    this.drums.columns.ends = !walls(this.posts.visible);
    this.depth = h + foot - this.deskY + R.sink.more;
    this.quake.tall = h;
    this.room = quakeLook.foot.room + foot;
    this.sunk = this.down;
    this.foot.y = C.h * C.k - 1;
    this.foot.height = foot + quakeLook.foot.more;
    yield;
    this.wind.place(top, this.deskY + C.over - top);
    this.coupon.place(top, this.deskY);
    this.seats = () => {
      this.gears.place(top, this.deskY, h);
      if (!this.whole) return;
      this.sale.place(top, h, foot, over);
      this.big.place(top, this.deskY + C.over, wide);
    };
    this.seats();
    yield;
    this.film.place(this.deskY + F.floor);
    this.board.place(top, this.deskY);
    this.spin.place(top, this.deskY);
    this.tense.place(top, this.deskY, low, this.posts.visible);
    this.win.place(this.cell, this.posts.visible);
    this.tally.place(top, this.cell);
    this.magic.place(top, this.deskY, C.gem.x * C.k, this.deskY + C.gem.y * C.k);
  }
  /** the discount's own sign stands in the arch's place; when it goes the console comes back */
  private strip(bare: boolean): void {
    this.sky.warm = bare ? 1 : 0;
    if (!bare) this.sink(false);
  }
  /** the discount's velvet hangs over the arch: it goes out under it, or is there again behind the shut velvet and its lamps come back as that opens */
  private cloak(on: boolean): void {
    const { archBody: body, arch: { lamps, lights } } = this, all = [body, lamps, lights];
    for (const c of all) c.visible = true;
    if (!on) body.alpha = lamps.alpha = 1;
    this.acts.to(on ? all : lights, { alpha: on ? 0 : 1, duration: R.sale.sign.archS, ease: on ? ease.in : ease.out, overwrite: true, onComplete: () => {
      for (const c of all) c.visible = !on;
    } });
  }
  /** the console goes down out of sight, or comes back */
  sink(on: boolean): void {
    this.acts.to(this, { sunk: on ? 1 : 0, duration: R.sink.s, delay: on ? R.sink.wait : 0, ease: on ? ease.in : ease.out, overwrite: "auto" });
  }
  // ---- a press ----
  /** The ruby is squeezed and bursts, the console gives under it, the theatre jolts, the magic flies round and lets the reels go. `brief`: a row's spin or a quick one: shorter, lighter. */
  launch(quick: boolean, brief: boolean, gap: number, charged: boolean): void {
    const P = spinLook.press, { gem, arrow } = this.desk, A = R.console.arrow.k;
    this.spin.launch(quick, gap, charged);
    this.magic.start(brief);
    this.lamps.chasing = true;
    this.given = 0;
    this.giveK = 1;
    this.quake.hit(quakeLook.at.launch * (brief ? quakeLook.quick : 1));
    this.eyes.launch(quick);
    for (const [o, k] of [[gem, 1], [arrow, A]] as const) this.acts.line({ overwrite: true })
      .to(o.scale, { x: k * P.squeeze.k, y: k * P.squeeze.k, duration: P.squeeze.s, ease: ease.out, overwrite: true })
      .to(o.scale, { x: k * P.burst.k, y: k * P.burst.k, duration: P.burst.s, ease: ease.popStrong })
      .to(o.scale, { x: k, y: k, duration: P.rest.s, ease: ease.pop });
  }
  /** the ruby's one beat, `at` s from now */
  private thump(at: number): void {
    const A = spinLook.sigh.again, { gem, arrow } = this.desk, k = R.console.arrow.k;
    for (const [o, one] of [[gem, 1], [arrow, k]] as const) this.acts.line({ delay: at })
      .to(o.scale, { x: one * A.k, y: one * A.k, duration: A.s, ease: ease.out, overwrite: true })
      .to(o.scale, { x: one, y: one, duration: A.backS, ease: ease.pop });
  }
  /** the ruby's heart beats once, `at` s from now: the last reel lets itself be waited for, or nothing has come */
  pulse(at = 0): void {
    this.thump(at);
    this.desk.breathe(at);
  }
  /** s since the console gave under a press, or under what clapped on it */
  private given = Infinity;
  private giveK = 1;
  private give(dt: number): void {
    const G = spinLook.press.give;
    if (this.given > G.s) return;
    this.given += dt;
    this.settle();
  }

  // ---- the way in ----
  /** The scene comes in, `wait` s from now: the arch and the console clap shut, the drums fall between them from behind the arch, each strikes the console, a run of light goes down the lamps, the house bows. */
  arrive(wait: number): void {
    this.landing = -wait;
    this.shaft.visible = this.pit.visible = true;
    this.fallen = 0;
    this.arch.moves.fold(true);
    this.hang();
    this.close();
  }
  /** the scene goes: the arch and the console part again, the drums are hoisted up behind the arch */
  depart(): void {
    const E = R.entry;
    this.leaving = 0;
    this.shaft.visible = this.pit.visible = true;
    this.arch.moves.fold(false);
    this.acts.to(this, { raised: E.outArch, lowered: E.outDesk, duration: E.outS, ease: E.outEase, overwrite: "auto" });
  }
  /** s since the way out began */
  private leaving = -1;
  private hoist(dt: number): void {
    if (this.leaving < 0) return;
    this.leaving += dt;
    hoist(this.leaving, Math.max(R.entry.drums.up, (ROWS + 0.5) * this.cell), this.reels, this.drums, R.top, this.cell);
  }
  /** s since the way in began; how many drums have fallen */
  private landing = Infinity;
  private fallen: number = ROWS;
  private clapped = false;
  /** every drum hangs in its place */
  get landed(): boolean {
    return this.landing === Infinity;
  }
  /** The drums over their places, each on its way into its own. Only their place moves: a spin may start meanwhile. */
  private hang(): void {
    // over the arch, however tall the reels are: nothing of them hangs under it until they fall
    const D = R.entry.drums, C = R.entry.columns, { columns } = this.drums, up = Math.max(D.up, (ROWS + 0.5) * this.cell);
    // the columns drive in between the drums, the outer ones last, and stand as the console claps on their feet
    for (let i = 0; i <= ROWS; i++) {
      const t = this.landing - C.at - C.lag * Math.abs(i - ROWS / 2), u = t / C.fallS, r = t - C.fallS;
      columns.lift(i, u < 1 ? up * (Math.max(0, u) ** C.pow - 1) : C.back * Math.exp(-r * D.damp) * Math.sin(r * D.w) * Math.max(0, 1 - r / D.s));
    }
    for (let i = 0; i < ROWS; i++) {
      const t = this.landing - D.at - i * D.lag, u = t / D.fallS, r = t - D.fallS;
      this.drums.drums[i].falls = u < 1;
      this.reels[i].place(R.top + (u < 1 ? up * (Math.max(0, u) ** D.pow - 1) : D.back * (1 + i * D.more) * Math.exp(-r * D.damp) * Math.sin(r * D.w) * Math.max(0, 1 - r / D.s)), this.cell);
    }
  }
  /** the arch over its place and the console under it: they draw apart a little, and clap shut */
  private close(): void {
    if (this.leaving >= 0) return; // he goes already: they part
    const E = R.entry, t = this.landing - E.clap.at, u = clamp01(t / E.clap.s), k = u < E.clap.hit ? 1 - (u / E.clap.hit) ** 3 : (1 - outBack((u - E.clap.hit) / (1 - E.clap.hit), 1)) * E.clap.back; // not-look: faster and faster to the blow
    this.raised = k;
    this.lowered = k;
  }
  private land(dt: number): void {
    const E = R.entry, D = E.drums, Q = quakeLook;
    if (this.landing === Infinity) return;
    this.landing += dt;
    while (this.fallen < ROWS && this.landing >= D.at + this.fallen * D.lag + D.fallS) {
      // a spin that has begun meanwhile strikes with its own blows
      if (!this.wind.on) this.spin.blow(this.fallen, E.power);
      this.quake.hit(Q.at.reels[this.fallen] * E.power);
      this.given = 0;
      this.giveK = D.give[this.fallen];
      this.fallen++;
    }
    if (!this.clapped && this.landing >= E.clap.at + E.clap.s * E.clap.hit) {
      this.clapped = true;
      if (!this.wind.on) accent("gear");
      this.quake.hit(Q.at.clap);
      this.arch.moves.clap();
      this.lamps.flare(E.clap.flare);
      this.lamps.run(E.clap.run);
      this.given = 0;
      this.giveK = E.clap.give;
    }
    this.hang();
    this.close();
    if (this.landing >= Math.max(D.at + (ROWS - 1) * D.lag + D.fallS + D.s, E.clap.at + E.clap.s)) {
      this.landing = Infinity;
      // he may be on his way out already
      this.shaft.visible = this.pit.visible = this.leaving >= 0;
      this.bowing = 0;
    }
  }
  /** s since all of it has come to stand */
  private bowing = Infinity;
  /** the house bows: a wave goes through the symbols, then the ruby calls (life.ts); who spins at once has seen enough */
  private bow(dt: number): void {
    const B = R.entry.bow;
    if (this.bowing === Infinity) return;
    this.bowing += dt;
    if (this.wind.on) return void (this.bowing = Infinity);
    if (this.bowing < B.at) return;
    this.bowing = Infinity;
    for (let i = 0; i < ROWS; i++) this.reels[i].hop(i * B.lag, B.up, B.lag, B.s, B.big);
    this.life.open();
  }
  /** the light on the running reels: they step back behind the clockwork, the one that is waited for burns */
  private silk(): void {
    const S = spinLook.reel.smear, R = rushLook.smear, { pace, dim } = this.wind, dye = mixTint(S.tint, R.hot, pace);
    for (let i = 0; i < ROWS; i++) {
      const own = mixTint(dye, R.calm, dim * (1 - pace * (i % (ROWS - 1) ? R.inner : R.free)));
      this.reels[i].dye = i < ROWS - 1 ? own : mixTint(own, S.lit, this.tense.lone);
    }
  }
  /** what comes is not known for long: the arch says so */
  late = false;
  private seeks = 0;
  private look = 0;
  /** a light looks for it to and fro over the arch's lamps */
  private seek(dt: number): void {
    const S = R.slow, n = R.arch.bulbs.length;
    if (!this.late && !this.seeks) return;
    this.seeks = approach(this.seeks, this.late ? 1 : 0, S.rate, dt);
    if (!this.late && this.seeks < 0.02) this.seeks = this.look = 0; // not-look: it is out
    this.look += dt;
    const at = ((n - 1) * (1 - Math.cos(this.look * S.w))) / 2;
    for (let i = 0; i < n; i++) this.bulbs[i].alpha = lerp(this.bulbs[i].alpha, Math.max(S.low, 1 - Math.abs(i - at) / S.wide), this.seeks);
  }
  /** how far the arch and the console are from their places, shares */
  private up = 0;
  private drop = 0;
  get raised(): number {
    return this.up;
  }
  set raised(v: number) {
    this.up = v;
    this.arch.body.y = this.arch.lamps.y = this.arch.lights.y = -v * R.entry.arch;
  }
  get lowered(): number {
    return this.drop;
  }
  set lowered(v: number) {
    this.drop = v;
    this.sunk = this.down;
  }
  get sunk(): number {
    return this.down;
  }
  set sunk(v: number) {
    this.down = v;
    this.settle();
    this.low.visible = this.desk.lights.visible = v < 1;
  }
  /** how far it may go under the screen's edge, units */
  private room: number = quakeLook.foot.room;
  /** where the console stands now: sunk, on its way in, giving under a press */
  private settle(): void {
    const G = spinLook.press.give, t = this.given, give = t < G.s ? this.giveK * G.y * Math.exp(-t * G.damp) * Math.sin(t * G.w) * (1 - t / G.s) : 0;
    // what would push it under the screen's edge is held back, softly: the reels strike into it, it stands
    const under = this.quake.dip + give, held = under > 0 ? under - this.room * (1 - Math.exp(-under / this.room)) : 0;
    this.low.y = this.desk.lights.y = this.deskY + this.down * this.depth + this.drop * R.entry.desk + give - held * (1 - this.down);
    // what flies out of the ruby leaves it wherever the console is now
    this.spin.air.y = this.magic.body.y = this.low.y - this.deskY;
  }
  shake(y: number, s: number): void {
    this.spin.shake(y, s);
  }
  /** all round the reels goes dark for the last one, `k` how far, 0..1 */
  private darkened = 0;
  private darken(k: number): void {
    if (k === this.darkened) return;
    this.darkened = k;
    this.archBody.tint = this.low.tint = this.posts.tint = this.sky.wings.tint = mixTint(0xffffff, spinLook.tense.room.tint, k); // not-look: from no tint
  }
  /** every frame, after the lamps and the reels */
  step(dt: number): void {
    this.land(dt);
    this.hoist(dt);
    this.bow(dt);
    this.give(dt);
    for (let i = 0; i < ROWS; i++) this.reels[i].stir(dt);
    this.endings.step(dt);
    this.tense.step(dt);
    this.spin.heat = this.wind.heat;
    this.spin.pace = this.lamps.drive = this.wind.pace;
    this.lamps.v = lerp(rushLook.lamps.v[0], rushLook.lamps.v[1], this.wind.pace);
    this.lamps.flow = this.wind.flow;
    this.spin.lone = this.tense.lone;
    this.spin.push = this.tense.push;
    this.darken(this.tense.room);
    this.silk();
    this.spin.step(dt, this.tense.beat, this.tense.on);
    this.magic.step(dt);
    this.seek(dt);
    this.lamps.wait = this.tense.on ? this.tense.gone : -1;
    this.lamps.beat = this.tense.beat;
    this.lamps.gloom = this.film.gloom;
    this.lamps.step(dt);
    const now = this.moment;
    this.desk.feel(now, this.wind.pace, this.wind.stops.hits, this.tense.on ? this.tense.gone : 0);
    this.arch.step(dt, now, this.wind.pace, this.wind.stops.hits, 1 - this.darkened * archLook.dusk);
    this.sky.step(dt);
    this.field.y = this.spin.sag;
    this.eyes.step(dt, this.reels[ROWS - 1].speed, this.wind.heat, this.win.glory, this.win.share, this.big.visible || this.film.visible || this.sale.on || this.gears.on || this.coupon.blown, this.tense.on ? this.tense.gone : -1);
    // the reels rest while the discount's scenery, or the velvet of the gears or of the video, stands before them
    const covered = this.sale.covers || this.gears.covers || this.film.covers;
    if (covered !== this.hidden) {
      this.field.visible = !(this.hidden = covered);
      if (!covered) greet(this.reels, this.film.visible ? "film" : this.gears.on ? "gears" : "sale");
    }
    if (this.eyed && !covered) this.eye();
    if (!this.spot || this.tense.on) return;
    this.spot = Math.max(0, this.spot - dt / spinLook.tense.spotS);
    this.lastPaper();
  }
  /** what goes on now, as the console's parts feel it */
  private get moment(): Moment {
    const { wind, desk } = this;
    if (this.tense.on) return "wait";
    if (wind.storms) return "storm";
    if (wind.on && !wind.struckAll) return wind.winds ? "wind" : "run";
    if (this.win.glory > 0 || this.big.visible || this.coupon.on) return "win";
    return desk.moves.sad ? "loss" : desk.calls ? "rest" : "none";
  }
  /** the eye comes `k` nearer to a place on the reels: it stays where it is, the rest moves away from it */
  private nearer(k: number, x: number, y: number): void {
    this.near = k;
    this.eyeX = x;
    this.eyeY = y;
    if (this.hidden) this.eyed = true;
    else this.eye();
  }
  private near = 0;
  private eyeX = 0;
  private eyeY = 0;
  /** the eye has moved while something stood before the reels: they follow as they are seen again (Pixi walks through all of a hidden field that is scaled) */
  private eyed = false;
  private eye(): void {
    const s = 1 + this.near, d = this.near / s;
    this.eyed = false;
    this.field.scale.set(s);
    this.field.pivot.set(this.eyeX * d, this.eyeY * d);
  }
  /** where the wallet's star stands, where the ticket of the attempts */
  get wallet(): { x: number; y: number } {
    return this.icon("star");
  }
  get pocket(): { x: number; y: number } {
    return this.icon("ticket");
  }
  private icon(name: keyof typeof R.console.icons): { x: number; y: number } {
    const { x, y } = this.desk.icons[name], k = R.console.k;
    return { x: x * k, y: this.deskY + y * k };
  }
}
