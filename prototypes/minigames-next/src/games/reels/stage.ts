// The theatre of «Барабаны» put together: the paper reels, the arch with the counter, the console, and one layer of light over them all.
// The pictures lie on one or two pages, so what stands under the lights is a draw call or two and the lights another. Placed once a layout.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { ease } from "../../design/tokens";
import { haptic } from "../../core/telegram";
import { reelsLook, type Sym } from "../../design/parts/reels";
import { SpinFx } from "./spinFx";
import { TenseFx } from "./tenseFx";
import { spinLook } from "../../design/parts/reelsSpin";
import { mixTint } from "../../fx/curves";
import { Emitter } from "../../fx/particles";
import type { Acts } from "./acts";
import { Big } from "./big";
import { Bird } from "./bird";
import { Catch } from "./catch";
import { Counter } from "./counter";
import { Desk, type ButtonName } from "./desk";
import { Film } from "./film";
import { Flock } from "./flock";
import { WinLine } from "./line";
import { bake, burst, down, middle, round, spr, winFrame } from "./parts";
import { Reel } from "./reel";
import { Sale } from "./sale";
import { Wind } from "./wind";

const R = reelsLook, W = R.stage.w, ROWS = 4;

export interface StageHost {
  press: () => void; touch: () => void; button: (b: ButtonName) => void;
  /** a row of spins that the emerald would end */
  rowGoes: () => boolean;
  /** the reel `i` has struck its place; three alike stand and the last one still runs */
  hit: (i: number) => void; tense: () => void;
  /** a tap on the big win */
  hurry: () => void;
  /** the won video, or the key it was sold for, has flown into the counter */
  landed: (f: "keep" | "sell") => void; buy: (price: number) => Promise<boolean>; balance: () => number;
}

/** a flat rectangle: one white pixel stretched */
function plain(color: number): Sprite {
  const s = middle(Texture.WHITE);
  s.anchor.set(0);
  s.tint = color;
  return s;
}

/** a square of the silk: pointed ovals one in another, leaves where they meet, the row's thread along the top */
function silk(w: number): Texture {
  const S = R.paper.silk, h = S.h;
  return bake(`rl:silk:${w}`, w, h, (c) => {
    const oval = (cx: number, cy: number, k: number): void => {
      const rx = (w / 2) * k, ry = (h / 2) * k, q = ry * S.waist;
      c.beginPath();
      c.moveTo(cx, cy - ry);
      c.bezierCurveTo(cx + q, cy - ry / 2, cx + rx, cy - ry / 2, cx + rx, cy);
      c.bezierCurveTo(cx + rx, cy + ry / 2, cx + q, cy + ry / 2, cx, cy + ry);
      c.bezierCurveTo(cx - q, cy + ry / 2, cx - rx, cy + ry / 2, cx - rx, cy);
      c.bezierCurveTo(cx - rx, cy - ry / 2, cx - q, cy - ry / 2, cx, cy - ry);
    };
    const flower = (cx: number, cy: number): void => {
      const r = w * S.leaf;
      for (let i = 0; i < 8; i++) { // not-look: eight petals
        c.save();
        c.translate(cx, cy);
        c.rotate((i * Math.PI) / 4);
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(r / 4, -r / 2, 0, i % 2 ? -r * S.inner : -r);
        c.quadraticCurveTo(-r / 4, -r / 2, 0, 0);
        c.fill();
        c.stroke();
        c.restore();
      }
    };
    c.lineWidth = S.line;
    c.fillStyle = S.fill;
    for (const [dy, color] of [[S.line / 2, S.light], [0, S.ink]] as const) {
      c.strokeStyle = color;
      c.save();
      c.translate(0, dy);
      oval(w / 2, h / 2, 1);
      c.stroke();
      oval(w / 2, h / 2, S.inner);
      c.stroke();
      if (!dy) for (const x of [0, w]) for (const y of [0, h]) flower(x, y);
      c.restore();
    }
    const g = c.createLinearGradient(0, 0, w, 0);
    for (const [o, color] of S.thread) g.addColorStop(o, color);
    c.fillStyle = g;
    c.fillRect(0, 0, w, S.threadH);
    const stud = (x: number, y: number, r: number): void => {
      round(c, x, y, r, S.beadRim);
      round(c, x, y, r * S.inner, S.beadGold);
    };
    stud(w / 2, S.bead, S.bead);
    for (let i = 0; i < S.studs; i++) for (const x of [S.studX, w - S.studX]) stud(x, (h * (i + 0.5)) / S.studs, S.stud);
  }, 0.5); // not-look: a part of a pixel left off the edge, so two squares meet without a seam
}
/** between two drums: a gold hoop, the dark, a gold hoop */
const slit = (): Texture => {
  const S = R.paper.slit;
  return bake("rl:slit", S.w, 24, (c) => { // not-look: a strip to be stretched
    const g = c.createLinearGradient(0, 0, S.w, 0);
    for (const [o, color] of S.stops) g.addColorStop(o, color);
    c.fillStyle = g;
    c.fillRect(0, 0, S.w, 24); // not-look: as above
  }, 1); // not-look: units left off the picture's clear edge
};

export class Stage {
  readonly root = new Container({ label: "reelsStage" });
  /** everything on the paper: it jumps when a reel lands */
  readonly field = new Container({ label: "field" });
  readonly shines: Sprite[];
  /** the frames of the winning places, one a glow */
  readonly frames: Sprite[];
  readonly lines: WinLine[];
  readonly reels: Reel[];
  readonly birds: Bird[];
  /** nightingales not on the reels now */
  readonly spare: Bird[];
  readonly counter = new Counter();
  readonly desk: Desk;
  readonly wind: Wind;
  readonly film: Film;
  readonly sale: Sale;
  readonly big: Big;
  readonly gears: Catch;
  readonly flock: Flock;
  /** the light and the weight of a spin; the wait for the fourth reel */
  readonly spin: SpinFx;
  readonly tense: TenseFx;
  /** how much the last reel's paper is kept in the light when the others go dark */
  spot = 0;
  private dusk = 0xffffff; // not-look: no tint
  readonly sparks = new Emitter(true);
  readonly coins = new Emitter();
  /** the arch's eight lamps, then the console's sixteen */
  readonly bulbs: Sprite[];
  private readonly papers: Sprite[];
  /** the papers' colour: they go dark round a win */
  set ground(tint: number) {
    this.dusk = tint;
    for (const p of this.papers) p.tint = tint;
    for (const p of this.silks) p.tint = tint;
    if (this.spot > 0) this.lastPaper();
  }
  private lastPaper(): void {
    const tint = mixTint(this.dusk, 0xffffff, this.spot), n = this.silks.length; // not-look: no tint
    this.papers[ROWS - 1].tint = tint;
    for (let i = n - ROWS - 2; i < n; i++) this.silks[i].tint = tint;
  }
  /** the silk on them, a square a cell: each drum turns its own */
  private readonly silks: Sprite[] = [];
  private readonly rails: Sprite[];
  private readonly shade: Sprite;
  private readonly roof = plain(R.stage.back);
  private readonly foot = plain(R.stage.footColor);
  private readonly low = new Container({ label: "low" });
  private readonly word = new Container({ label: "archWord" });
  private readonly bare = spr("rl_sc_arch");
  /** the console stands (0) or has sunk under the screen (1); how far that is */
  private down = 0;
  private depth = 0;
  private readonly archLights = new Container({ label: "archLights" });
  cell = 1;
  /** where the console begins (its box) */
  deskY = 0;

  constructor(private readonly acts: Acts, start: readonly (readonly Sym[])[], on: StageHost) {
    const P = R.paper, ground = new Container({ label: "ground" }), cells = new Container({ label: "cells" }), over = new Container({ label: "over" });
    const arch = new Container({ label: "arch" }), covers = new Container({ label: "archCovers" }), lights = new Container({ label: "lights" });
    const papers = R.cols.map((_, i) => {
      const s = spr("rl_paper", R.edges[i]);
      s.anchor.set(0);
      s.width = R.edges[i + 1] - R.edges[i] + 1;
      return s;
    });
    this.papers = papers;
    R.cols.forEach((_, i) => {
      const w = R.edges[i + 1] - R.edges[i], t = silk(w);
      for (let row = 0; row < ROWS + 2; row++) {
        const s = middle(t, R.edges[i]);
        s.anchor.set(0);
        this.silks.push(s);
      }
    });
    this.rails = R.edges.map((x) => {
      const s = middle(slit(), x);
      s.anchor.set(0.5, 0);
      return s;
    });
    this.shade = middle(bake("rl:curve", 4, P.shadeH, (c) => {
      c.fillStyle = down(c, 0, P.shadeH, P.shade);
      c.fillRect(0, 0, 4, P.shadeH);
    }, 1)); // not-look: units left off the picture's clear edge
    this.shade.anchor.set(0);
    this.shines = Array.from({ length: R.win.most }, () => {
      const s = spr("rl_glow");
      s.tint = R.win.glow.tint;
      s.blendMode = "add";
      s.visible = false;
      return s;
    });
    this.frames = this.shines.map(() => {
      const s = middle(winFrame());
      s.visible = false;
      return s;
    });
    this.lines = Array.from({ length: R.win.lines }, (_, i) => new WinLine(i));
    this.birds = Array.from({ length: R.bird.most }, () => new Bird());
    this.spare = [...this.birds];
    this.reels = R.cols.map((x, i) => new Reel(x, start.map((r) => r[i]), cells, this.silks.slice(i * (ROWS + 2), (i + 1) * (ROWS + 2)), { hit: () => {
      this.thud(i);
      this.wind.struck();
      on.hit(i);
    }, stand: () => this.wind.stand() }));
    ground.addChild(...this.papers, ...this.silks, ...this.lines, ...this.shines, ...this.frames);

    const top = spr("rl_top");
    top.anchor.set(0);
    this.roof.width = W;
    this.bare.anchor.set(0);
    this.bare.visible = false;
    this.word.addChild(top, this.counter, covers);
    arch.addChild(this.roof, this.word, this.bare);
    for (const [x, y] of R.arch.bulbs) this.archLights.addChild(spr("rl_glow", x, y, R.arch.bulb));
    this.desk = new Desk(acts, on);
    this.foot.width = W;
    this.low.addChild(this.foot, this.desk);
    this.bulbs = [...(this.archLights.children as Sprite[]), ...this.desk.bulbs];

    lights.eventMode = "none";
    lights.addChild(this.archLights, this.desk.lights, ...this.lines.map((l) => l.head));
    this.wind = new Wind({
      acts, desk: this.desk, reels: this.reels, sparks: this.sparks, bulbs: this.bulbs, arch: covers, over, lights,
      shake: (y, s) => this.shake(y, s), rowGoes: on.rowGoes, tense: on.tense,
    });
    this.sale = new Sale({ acts, sparks: this.sparks, buy: (_n, price) => on.buy(price), balance: on.balance, stars: (x, y, toX, toY) => this.flock.fly(x, y, toX, toY, () => undefined), arch: (bare) => this.strip(bare) });
    this.spin = new SpinFx({ reels: this.reels, sparks: this.sparks, bulbs: this.bulbs });
    this.tense = new TenseFx({ reel: this.reels[ROWS - 1], sparks: this.sparks, coins: this.coins, bulbs: this.bulbs, camera: (k, x, y) => this.nearer(k, x, y), jolt: (y) => this.spin.shake(y, 0) });
    this.field.addChild(ground, this.tense.veil, this.spin.behind, cells, this.spin.over, ...this.rails, this.shade, this.tense.frame, this.tense.glare, this.spin.glare);
    lights.addChild(this.sale.crownLights, this.spin.air, this.sparks);
    this.flock = new Flock(this.sparks);
    this.big = new Big({ acts, sparks: this.sparks, shake: (y, s) => this.shake(y, s), tap: on.hurry, value: (v) => this.counter.set(v) });
    this.gears = new Catch({ acts, sparks: this.sparks, say: (g) => this.counter.say(g), lamps: (n) => this.wind.clockwork(n), shake: (y, s) => this.shake(y, s) });
    for (const l of this.archLights.children) l.blendMode = "add";
    this.film = new Film({ acts, sparks: this.sparks, flakes: this.coins, landed: on.landed, shake: (y, s) => this.shake(y, s), camera: (k, x, y) => this.nearer(k, x, y) });
    this.root.addChild(this.field, this.wind.zone, over, this.film, this.big, this.sale.root, this.sale.curtain, this.gears.veil, arch, this.sale.crown, this.low, this.gears.root, this.coins, lights, this.flock);
    this.root.boundsArea = new Rectangle(0, 0, W, W);
    this.counter.onOpen = (x) => burst(this.sparks, x, R.arch.counter.y, R.arch.openSparks);
  }
  /** What it still needs, a small piece a step. */
  steps(): (() => void)[] {
    return [...this.wind.steps(), ...this.film.steps(), ...this.sale.steps(), ...this.big.steps(), ...this.gears.steps()];
  }
  /** `h`: the stage's height, units; `foot`: how much lies under the console; `over`: how much lies over the arch */
  place(h: number, foot: number, over: number): void {
    const C = R.console, F = R.field, top = R.top, P = R.paper;
    this.deskY = h - C.h * C.k;
    this.cell = (this.deskY + C.over - top) / ROWS;
    const low = this.deskY + F.down;
    for (const s of [...this.papers, ...this.rails]) {
      s.y = top - P.above;
      s.height = low - s.y;
    }
    this.shade.y = top - P.shadeUp;
    this.shade.setSize(W, this.deskY + P.shadeDown - top);
    for (const r of this.reels) r.place(top, this.cell);
    this.roof.y = -over;
    this.roof.height = over + 1;
    this.depth = h + foot - this.deskY + R.sink.more;
    this.sunk = this.down;
    this.foot.y = C.h * C.k - 1;
    this.foot.height = foot + 1;
    this.wind.place(top, this.deskY + C.over - top);
    this.sale.place(top, h, foot);
    this.big.place(top, this.deskY + C.over);
    this.gears.place(top, this.deskY, h);
    this.spin.place(top, this.deskY);
    this.tense.place(top, this.deskY, low);
  }
  /** the arch without its word and counter: the discount's sign stands over it; with them the console comes back */
  private strip(bare: boolean): void {
    this.bare.visible = bare;
    this.word.visible = !bare;
    if (!bare) this.sink(false);
    this.archLights.children.forEach((l, i) => (l.visible = !bare || (R.sale.sign.arch as readonly number[]).includes(i)));
  }
  /** the console goes down out of sight, or comes back */
  sink(on: boolean): void {
    this.acts.to(this, { sunk: on ? 1 : 0, duration: R.sink.s, delay: on ? R.sink.wait : 0, ease: on ? ease.in : ease.out, overwrite: "auto" });
  }
  get sunk(): number {
    return this.down;
  }
  set sunk(v: number) {
    this.down = v;
    this.low.y = this.desk.lights.y = this.deskY + v * this.depth;
    this.low.visible = this.desk.lights.visible = v < 1;
  }
  shake(y: number, s: number): void {
    this.spin.shake(y, s);
  }
  /** every frame, after the lamps and the reels */
  step(dt: number): void {
    this.tense.step(dt);
    this.spin.step(dt, this.tense.beat);
    this.wind.glass();
    this.field.y = this.spin.sag;
    if (!this.spot || this.tense.on) return;
    this.spot = Math.max(0, this.spot - dt / spinLook.tense.spotS);
    this.lastPaper();
  }
  /** the eye comes `k` nearer to a place on the reels: it stays where it is, the rest moves away from it */
  private nearer(k: number, x: number, y: number): void {
    const s = 1 + k, d = k / s;
    this.field.scale.set(s);
    this.field.pivot.set(x * d, y * d);
  }
  /** where the wallet's star stands */
  get wallet(): { x: number; y: number } {
    const [x, y] = R.console.icons.star, k = R.console.k;
    return { x: x * k, y: this.deskY + y * k };
  }
  private thud(i: number): void {
    haptic(i === ROWS - 1 ? "land" : "press");
    this.spin.blow(i);
  }
}
