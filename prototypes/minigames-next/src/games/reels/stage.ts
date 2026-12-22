// The theatre of «Барабаны» put together: the paper reels, the arch with the counter, the console, and one layer of light over them all.
// The pictures lie on one or two pages, so what stands under the lights is a draw call or two and the lights another. Placed once a layout.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import { reelsLook, type Sym } from "../../design/parts/reels";
import { Emitter } from "../../fx/particles";
import type { Acts } from "./acts";
import { Bird } from "./bird";
import { Counter } from "./counter";
import { Desk, type ButtonName } from "./desk";
import { Film } from "./film";
import { WinLine } from "./line";
import { bake, burst, down, middle, spr } from "./parts";
import { Reel } from "./reel";
import { Sale } from "./sale";
import { Wind } from "./wind";

const R = reelsLook, W = R.stage.w, ROWS = 4;

export interface StageHost {
  press: () => void; touch: () => void; button: (b: ButtonName) => void;
  /** a row of spins that the emerald would end */
  rowGoes: () => boolean;
  key: () => void; buy: (price: number) => Promise<boolean>;
}

/** a flat rectangle: one white pixel stretched */
function plain(color: number, a = 1): Sprite {
  const s = middle(Texture.WHITE);
  s.anchor.set(0);
  s.tint = color;
  s.alpha = a;
  return s;
}

export class Stage {
  readonly root = new Container({ label: "reelsStage" });
  /** everything on the paper: it jumps when a reel lands */
  readonly field = new Container({ label: "field" });
  readonly dusk = plain(R.win.dusk, 0);
  readonly shines: Sprite[];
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
  readonly sparks = new Emitter(true);
  readonly coins = new Emitter();
  /** the arch's eight lamps, then the console's sixteen */
  readonly bulbs: Sprite[];
  private readonly papers: Sprite[];
  private readonly rails: Sprite[];
  private readonly shade: Sprite;
  private readonly roof = plain(R.stage.back);
  private readonly foot = plain(R.stage.footColor);
  private readonly low = new Container({ label: "low" });
  private readonly archLights = new Container({ label: "archLights" });
  cell = 1;
  /** where the console begins (its box) */
  deskY = 0;

  constructor(private readonly acts: Acts, start: readonly (readonly Sym[])[], on: StageHost) {
    const P = R.paper, ground = new Container({ label: "ground" }), cells = new Container({ label: "cells" }), over = new Container({ label: "over" });
    const arch = new Container({ label: "arch" }), covers = new Container({ label: "archCovers" }), lights = new Container({ label: "lights" });
    this.papers = R.cols.map((_, i) => {
      const s = spr("rl_paper", R.edges[i]);
      s.anchor.set(0);
      s.width = R.edges[i + 1] - R.edges[i] + 1;
      return s;
    });
    this.rails = [1, 2, 3].map((i) => {
      const s = spr("rl_rail", R.edges[i] + (i === 1 ? P.railNudge : 0));
      s.anchor.set(0.5, 0);
      s.width = P.railW;
      return s;
    });
    this.shade = middle(bake("rl:curve", 4, P.shadeH, (c) => {
      c.fillStyle = down(c, 0, P.shadeH, P.shade);
      c.fillRect(0, 0, 4, P.shadeH);
    }, 1)); // not-look: units left off the picture's clear edge
    this.shade.anchor.set(0);
    this.dusk.visible = false;
    this.shines = Array.from({ length: R.win.most }, () => {
      const s = spr("rl_glow");
      s.tint = R.win.glow.tint;
      s.visible = false;
      return s;
    });
    this.lines = Array.from({ length: R.win.lines }, (_, i) => new WinLine(i));
    this.birds = Array.from({ length: R.bird.most }, () => new Bird());
    this.spare = [...this.birds];
    this.reels = R.cols.map((x, i) => new Reel(x, start.map((r) => r[i]), cells, { brake: (at) => this.thud(at), stand: () => this.wind.stand() }));
    ground.addChild(...this.papers, this.dusk, ...this.lines, ...this.shines);
    this.field.addChild(ground, cells, ...this.rails, this.shade);

    const top = spr("rl_top");
    top.anchor.set(0);
    this.roof.width = W;
    arch.addChild(this.roof, top, this.counter, covers);
    for (const [x, y] of R.arch.bulbs) this.archLights.addChild(spr("rl_glow", x, y, R.arch.bulb));
    this.desk = new Desk(acts, on);
    this.foot.width = W;
    this.low.addChild(this.foot, this.desk);
    this.bulbs = [...(this.archLights.children as Sprite[]), ...this.desk.bulbs];

    lights.eventMode = "none";
    lights.addChild(this.archLights, this.desk.lights, ...this.lines.map((l) => l.head));
    this.wind = new Wind({
      acts, desk: this.desk, reels: this.reels, sparks: this.sparks, bulbs: this.bulbs, arch: covers, over, lights,
      shake: (y, s) => this.shake(y, s), rowGoes: on.rowGoes,
    });
    lights.addChild(this.sparks);
    for (const l of this.archLights.children) l.blendMode = "add";
    this.film = new Film({ acts, sparks: this.sparks, flakes: this.coins, key: on.key });
    this.sale = new Sale({ acts, sparks: this.sparks, buy: (_n, price) => on.buy(price) });
    this.root.addChild(this.field, this.wind.zone, over, this.film, this.sale.root, this.sale.curtain, arch, this.low, lights, this.coins);
    this.root.boundsArea = new Rectangle(0, 0, W, W);
    this.counter.onOpen = (x) => burst(this.sparks, x, R.arch.counter.y, R.arch.openSparks);
  }
  /** What it still needs, a small piece a step. */
  steps(): (() => void)[] {
    return [...this.wind.steps(), ...this.sale.steps(), () => this.film.warm()];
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
    this.dusk.position.set(0, top - P.above);
    this.dusk.setSize(W, low - this.dusk.y);
    this.shade.y = top - P.shadeUp;
    this.shade.setSize(W, this.deskY + P.shadeDown - top);
    for (const r of this.reels) r.place(top, this.cell);
    this.roof.y = -over;
    this.roof.height = over + 1;
    this.low.y = this.desk.lights.y = this.deskY;
    this.foot.y = C.h * C.k - 1;
    this.foot.height = foot + 1;
    this.wind.place(top, this.deskY + C.over - top);
    this.sale.place(top, this.deskY);
  }
  shake(y: number, s: number): void {
    this.acts.fromTo(this.field, { y }, { y: 0, duration: s, overwrite: true });
  }
  private thud(x: number): void {
    const T = R.reel;
    this.shake(T.thud.y, T.thud.s);
    burst(this.sparks, x, R.top + ROWS * this.cell - T.thudUp, T.thudSparks);
  }
}
