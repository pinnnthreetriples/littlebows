// The first win of a visit is the first time the code of a win runs: the browser reads and compiles every function of it then, and on a cheap phone the frame of the last blow took
// 35–65 ms (at a processor 4 times slower, 24 Dec 2026), while the same win a spin later took 20. So all of it is played once ahead, in a theatre nobody sees, a small step a frame
// once the way in is over (a quick player's first spin runs meanwhile): its reels run and strike, three alike wait for the fourth, the beam, the symbols' own acts, the sum, the stars on their way home. Nothing of it is drawn, heard
// or felt, and the real theatre knows nothing of it.
import { Container, Sprite } from "pixi.js";
import type { Step } from "../../core/ahead";
import { silently } from "../../core/telegram";
import { reelsLook, SYMBOLS, type Sym } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { ease } from "../../design/tokens";
import { Emitter } from "../../fx/particles";
import { Acts } from "./acts";
import { Eye } from "./eye";
import { Field } from "./field";
import { Flock } from "./flock";
import { Lamps } from "./lamps";
import { Magic } from "./magic";
import { Quake } from "./quake";
import { Reel } from "./reel";
import { filmAhead } from "./rehearsalFilm";
import { galaAhead } from "./rehearsalGala";
import { SpinFx } from "./spinFx";
import { TenseFx } from "./tenseFx";
import { WinShow } from "./win/show";
import { Tally } from "./win/tally";

const R = reelsLook, COLS = R.cols.length, LAST = COLS - 1, MID = R.stage.w / 2;
/** what is played, s and units: no eye sees it, it only has to pass through every moment of the real one */
const P = { dt: [0.05, 0.1], press: { k: 0.8, s: 0.1 }, spin: { v: 24, brake: 0.7, creep: 0.6, s: 2.6 }, win: { s: 3.2, sumAt: 0.6, sum: 250, sumS: 0.7, homeAt: 2 }, last: 0.6, /** steps: the press and two frames after it */ head: 15 }; // not-look: a rehearsal is not seen
const nothing = (): void => undefined;

class Hall {
  private readonly sparks = new Emitter(true, true);
  private readonly coins = new Emitter(false, true);
  private readonly cells = new Container();
  private readonly ground = new Container();
  private field!: Field;
  private readonly reels: Reel[] = [];
  private spin!: SpinFx;
  private readonly tally = new Tally(nothing);
  private readonly flock = new Flock(this.sparks);
  private readonly gem = new Container();
  private readonly quake = new Quake(this.cells, MID, nothing);
  private readonly eye = new Eye(this.quake);
  private readonly acts = new Acts();
  private magic!: Magic;
  private lamps!: Lamps;
  private tense!: TenseFx;
  private win!: WinShow;
  /** the arch's lamps, on which the light of a wait runs */
  private readonly bulbs = R.arch.bulbs.map(() => new Sprite());
  private hits = 0;
  private dt: number = P.dt[0];
  private readonly cell: number;
  /** `tall`: from the arch to the console, as in the real theatre: what is painted for that height is there already */
  constructor(tall: number) {
    this.cell = tall / COLS;
  }
  /** it is put together, a piece a step */
  made(): Step[] {
    const { sparks, coins, reels, bulbs } = this;
    return [
      () => void (this.field = new Field(this.ground, new Container(), new Container())),
      ...R.cols.map((x, i) => () => void (reels[i] = new Reel(x, SYMBOLS.slice(0, COLS), this.cells, this.field.drums[i], { hit: () => {
        this.spin.blow(i);
        this.eye.blow(i, 1);
        for (let c = 0; c < i; c++) reels[c].feel(i);
        this.hits++;
      }, stand: nothing }))),
      () => void (this.spin = new SpinFx({ reels, sparks, bulbs })),
      () => void (this.magic = new Magic(bulbs)),
      () => void (this.lamps = new Lamps(bulbs)),
      () => void (this.tense = new TenseFx({ reel: reels[LAST], sparks, jolt: nothing, snapped: nothing, beat: nothing })),
      () => void (this.win = new WinShow({ sparks, coins, reels, field: this.cells, camera: nothing, lamps: nothing, quake: nothing, leap: nothing, glare: nothing, pass: (c) => this.spin.pass(c), ticket: nothing, throws: nothing }, this.tally)),
      () => [...this.win.cast()],
      () => this.place(),
    ];
  }
  private place(): void {
    const top = R.top, foot = top + COLS * this.cell;
    this.field.place(top, foot, foot, this.cell);
    for (const r of this.reels) r.place(top, this.cell);
    this.spin.place(top, foot);
    this.tense.place(top, foot, foot, false);
    this.win.place(this.cell, false);
    this.tally.place(top, this.cell);
    this.magic.place(top, foot, MID, foot);
  }
  /** what a press starts: the ruby is squeezed and bursts, its magic flies, the lamps chase, the eye comes nearer */
  private press(): void {
    const { scale } = this.gem, S = P.press;
    this.acts.line({ overwrite: true }).to(scale, { x: S.k, y: S.k, duration: S.s, ease: ease.out, overwrite: true }).to(scale, { x: 1, y: 1, duration: S.s, ease: ease.popStrong }).to(scale, { x: 1, y: 1, duration: S.s, ease: ease.pop }); // not-look: back to the full size
    this.acts.fromTo(this.gem, { alpha: 1 }, { alpha: 0, duration: S.s, overwrite: true });
    this.acts.fromTo(this.gem, { rotation: 1 }, { rotation: 0, duration: S.s, ease: ease.inOut, overwrite: "auto" });
    this.spin.launch(false, 0);
    this.magic.start(false);
    this.eye.launch(false);
    this.quake.hit(1);
    this.lamps.chasing = true;
  }
  /** What every frame of the real one does, in steps: whole, the first ones and those of the blows took 20–35 ms each of a slow phone's frame. */
  private readonly frame: readonly Step[] = [
    () => {
      for (const r of this.reels) r.stir(this.dt);
      this.tense.step(this.dt);
    },
    () => this.win.step(this.dt),
    () => this.spin.step(this.dt, this.tense.beat, this.tense.on),
    () => {
      this.flock.step(this.dt);
      this.tally.step(this.dt);
    },
    () => {
      this.magic.step(this.dt);
      this.lamps.step(this.dt);
      this.quake.step(this.dt);
      this.eye.step(this.dt, this.reels[LAST].speed, 0, this.win.glory, this.win.share, false);
    },
    () => {
      this.sparks.step(this.dt * 1000);
      this.coins.step(this.dt * 1000);
    },
  ];
  /** the reels run to `ids`, one of them a row, the last one is waited for */
  private spins(ids: readonly Sym[]): Step[] {
    const S = P.spin, { reels, spin, tense, dt } = this, q: Step[] = [() => {
      this.hits = 0;
      this.press();
      reels.forEach((r) => r.start(0));
      reels.forEach((r) => r.aim(ids));
    }];
    for (let t = dt; t < S.s; t += dt) q.push(() => {
      if (this.hits === LAST && !tense.on) {
        for (let c = 0; c < LAST; c++) spin.hope(reels[c].row(0), reels[c].rest(0), 1, true);
        tense.begin(S.creep, false, reels[LAST].rest(0), true, reels.map((r) => r.rest(0)), spinLook.jewel[ids[0]]);
      }
      const was = this.hits;
      reels.forEach((r, i) => r.step(dt, t, S.v, S.brake + 2 * i * dt, i === LAST ? S.creep : 0));
      if (was < COLS && this.hits === COLS) {
        this.lamps.chasing = false;
        spin.release();
        tense.finish(true, reels[LAST].rest(0));
      }
    }, ...this.frame);
    return q;
  }
  /** lines of the first `n` rows win; the sum runs up and goes home */
  private wins(n: number): Step[] {
    const W = P.win, { win, reels, tally, flock, dt } = this, y = reels[0].rest(n), frames = Math.round(W.s / dt), when = (s: number): number => Math.round(s / dt);
    const q: Step[] = [() => void win.begin(Array.from({ length: n }, (_, r) => ({ path: R.cols.map(() => r), n: COLS })), W.sum, "stars", this.cell)];
    for (let i = 0; i < frames; i++) {
      if (i === when(W.sumAt)) q.push(() => {
        void tally.count(W.sum, y, W.sumS, win.share, win.hue, win.ring);
        flock.pour(COLS, W.sumS, (k) => win.give(k, y), () => tally.tap(), tally.at);
        win.lights(MID, y, 2, tally.half); // not-look: as above
        win.coins(MID, y, 2, tally.half); // not-look: as above
      });
      if (i === when(W.homeAt)) q.push(() => {
        void tally.fly();
        flock.fly(MID, R.top, 0, y, nothing, W.sum);
        win.aside();
      });
      q.push(...this.frame);
    }
    q.push(() => win.leave());
    for (let s = 0; s < P.last; s += dt) q.push(...this.frame);
    return q;
  }
  /** a spin to the symbols from the number `from` on, `n` rows of which win; `dt`: how finely it is played, s */
  act(from: number, n: number, dt: number): { spin: Step[]; win: Step[] } {
    this.dt = dt;
    const quiet = (s: Step): Step => () => silently(s);
    return { spin: this.spins([...SYMBOLS, ...SYMBOLS].slice(from, from + COLS)).map(quiet), win: this.wins(n).map(quiet) };
  }
  /** a won video, on the first line; its steps go to the head of `queue` */
  film(queue: Step[], dt: number): void {
    const { acts, sparks, coins, reels } = this;
    filmAhead(queue, { acts, sparks, coins, reels, floor: R.top + COLS * this.cell, dt });
  }
  /** the hall of the great gifts: the tries, five videos, a great sum */
  gala(queue: Step[], dt: number): void {
    const { sparks, coins, reels } = this;
    galaAhead(queue, { sparks, coins, cells: reels.map((r) => r.row(0)), top: R.top, low: R.top + COLS * this.cell, dt });
  }
  /** it is taken down, a piece a step */
  gone(): Step[] {
    const { win, spin, tense, tally, flock, field } = this;
    this.acts.kill();
    return [this.magic.body, this.gem, win.ground, win.dark, win.under, win.mid, win.over, spin.behind, spin.over, spin.glare, spin.air, tense.veil, tense.frame, tense.glare, tally.back, tally.body, tally.shine, flock, flock.tails, field.shade, this.ground, this.cells, this.sparks, this.coins].map((c) => () => void (c.destroyed || c.destroy({ children: true })));
  }
}

/** `made`: the hall is put together and the emerald pressed, before the way in; `first`: a spin and a win on one line, for the one his first spin may bring; `more`: for when the reels rest, a won video, the hall of the great gifts, the acts of all the other symbols, and the hall is
 *  taken down. Each ends before the next begins. */
export function rehearsal(tall: number): { made: Step[]; first: Step[]; more: Step[] } {
  let hall!: Hall;
  const made: Step[] = [], first: Step[] = [], more: Step[] = [], [fine, rough] = P.dt, many = R.win.lines;
  const act = (from: number, n: number): Step => () => {
    const { spin, win } = hall.act(from, n, rough);
    more.unshift(...spin, ...win);
  };
  made.push(() => void made.unshift(...(hall = new Hall(tall)).made()), () => {
    const { spin, win } = hall.act(0, 1, fine);
    // who presses the emerald at once finds the press itself played already
    made.push(...spin.splice(0, P.head));
    first.push(...spin, ...win);
  });
  more.push(() => hall.film(more, rough), () => hall.gala(more, rough), act(1, many), act(1 + many, many), act(1 + 2 * many, 1), () => void more.unshift(...hall.gone()));
  return { made, first, more };
}
