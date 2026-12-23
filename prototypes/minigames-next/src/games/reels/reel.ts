// One reel: a drum with a strip of symbols on six pooled cells, the cloth between them going round with it. Where the strip stands is a function of the time since its start (a pull back, a run
// up, an even run on smeared pictures, a brake with a small overshoot): a slow frame lands further along the same way, never late.
import { Container, type Sprite, type Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook, SYMBOLS, type Sym } from "../../design/parts/reels";
import { fieldLook } from "../../design/parts/reelsField";
import { clamp01, lerp, outBack, outCubic, outQuad } from "../../fx/curves";
import type { Bird } from "./bird";
import { type Drum, seen, turned } from "./field";
import { part, spr } from "./parts";
import type { Puppet } from "./puppet";
import { theme } from "./theme";

const W = reelsLook.win, L = reelsLook.symbol, FIT = fieldLook.fit, R = reelsLook.reel, ROWS = 4, CELLS = ROWS + 2;
const any = (): Sym => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
const art = (s: Sym): ArtName => `rl_s_${s}` as ArtName, smeared = (s: Sym): ArtName => `rl_s_${s}_b` as ArtName, thrown = (s: Sym): ArtName => `rl_sh_${s}` as ArtName;

/** One place on a reel: a symbol, its shadow on the paper, a live nightingale when it sings. */
export class Cell extends Container {
  readonly shade: Sprite = spr("rl_sh_bird");
  readonly pic: Sprite = spr("rl_s_bird");
  /** the prize on the symbol's back */
  readonly prize: Sprite = spr("rl_star");
  /** carries the drum's curve; the cell's own scale is for its leaps */
  private readonly round = new Container();
  private coin = 1;
  id: Sym = "bird";
  bird: Bird | null = null;
  private k = 1;
  private blur = false;
  private size = 0;
  constructor() {
    super({ label: "cell" });
    this.prize.visible = false;
    this.round.addChild(this.shade, this.pic, this.prize);
    this.addChild(this.round);
  }
  show(id: Sym, blur: boolean, size: number): void {
    if (id === this.id && blur === this.blur && size === this.size) return;
    this.id = id;
    this.blur = blur;
    this.size = size;
    const t: Texture = part(art(id)), b = part(blur ? smeared(id) : art(id));
    this.k = Math.min(FIT[id][0] / t.width, (size * FIT[id][1]) / t.height);
    this.pic.texture = b;
    this.pic.scale.set(blur ? (this.k * t.width) / b.width : this.k);
    this.shade.visible = !blur;
    this.cast();
  }
  /** the symbol throws its own outline on the cloth */
  private cast(): void {
    const S = theme.cast;
    this.shade.texture = part(thrown(this.id));
    this.shade.position.set(S.dx, S.dy);
    this.shade.scale.set(this.k);
    this.shade.tint = S.tint;
    this.shade.alpha = S.a;
  }
  /** a round one, under what turns about and stands there as another thing */
  private spot(): void {
    const t = this.pic.texture;
    this.shade.texture = part("rl_shade");
    this.shade.position.set(L.shadeX, t.height * this.k * L.shadeY);
    this.shade.scale.set((t.width * this.k) / L.shadeW, 0.5);
    this.shade.tint = 0xffffff; // not-look: no tint
    this.shade.alpha = 1;
  }
  /** a live nightingale in place of the picture */
  wake(pool: Bird[]): Bird | null {
    if (this.id !== "bird") return null;
    if (this.bird) return this.bird;
    const b = pool.pop();
    if (!b) return null;
    this.bird = b;
    b.scale.set(this.k);
    b.visible = true;
    this.round.addChild(b);
    this.pic.visible = false;
    return b;
  }
  /** the picture stirs: `p` stands in for it */
  stir(p: Puppet): void {
    this.round.addChild(p);
    p.tint = this.pic.tint;
    this.pic.visible = false;
  }
  /** it stands still again */
  sit(p: Puppet): void {
    this.round.removeChild(p);
    this.pic.visible = true;
    this.shade.alpha = theme.cast.a;
  }
  /** how much of its outline the picture that stirs still throws */
  throws(k: number): void {
    this.shade.alpha = theme.cast.a * k;
  }
  /** how much the drum's round leaves of its width and height */
  get wide(): number {
    return this.round.scale.x;
  }
  get high(): number {
    return this.round.scale.y;
  }
  /** the nightingale has looked round: its picture is back, so that the light finds it */
  perch(pool: Bird[]): void {
    if (!this.bird || this.bird.busy) return;
    this.free(pool);
    this.pic.visible = true;
  }
  private free(pool: Bird[]): void {
    const b = this.bird;
    if (!b) return;
    b.rest();
    b.visible = false;
    this.round.removeChild(b);
    pool.push(b);
    this.bird = null;
  }
  /** its colour (a symbol that has not won goes dark) */
  mute(tint: number): void {
    this.pic.tint = this.prize.tint = tint;
    if (this.bird) this.bird.tint = tint;
  }
  /** `v`: cells from the middle of the window; the farther from it, the more the drum turns the symbol away */
  bend(v: number): void {
    const c = turned(v);
    this.round.scale.set(lerp(1, c, R.drum.narrow), c);
  }
  /** the picture it will turn over to */
  back(art: ArtName): void {
    this.spot();
    this.prize.texture = part(art);
    this.coin = (Math.min(L.w, this.size * L.h) * W.flip.k) / Math.max(this.prize.texture.width, this.prize.texture.height);
  }
  /** `t` s since the light came to it: it turns over and over about its upright axis and stops on the prize */
  flip(t: number): void {
    const P = W.flip, u = clamp01(t / P.s), a = outCubic(u) * P.turns * Math.PI, c = Math.cos(a), front = c > 0, hop = Math.sin(u * Math.PI), rest = Math.max(0, t - P.s);
    const live = Math.min(1, rest / P.s), k = 1 + P.grow * hop + P.beat * live * Math.sin(rest * P.w), wide = Math.max(P.edge, Math.abs(c));
    this.pic.visible = front;
    this.prize.visible = !front;
    this.pic.scale.set(this.k * k * wide, this.k * k);
    this.prize.scale.set(this.coin * k * wide, this.coin * k);
    this.pic.y = this.prize.y = -P.up * hop;
    this.prize.rotation = P.sway * live * Math.sin((rest * P.w) / 2);
  }
  /** nothing stands on the paper here */
  hide(): void {
    this.pic.visible = this.shade.visible = this.prize.visible = false;
  }
  /** as it stood before the win */
  calm(pool: Bird[]): void {
    this.free(pool);
    this.pic.visible = this.shade.visible = true;
    this.prize.visible = false;
    this.cast();
    this.pic.position.set(0);
    this.pic.rotation = 0;
    if (!this.blur) this.pic.scale.set(this.k);
    this.scale.set(ONE.x);
    this.alpha = 1;
  }
}

/** the strip is written round and round one buffer: nothing is made while it runs */
const RING = 32; // not-look: a power of two over the cells on the screen and the result ahead of them
type Phase = "still" | "wait" | "pull" | "run" | "land";

export class Reel {
  readonly cells: Cell[] = [];
  private readonly tape: Sym[] = Array.from({ length: RING }, any);
  /** the tape is written up to this cell */
  private made = 0;
  private pos = 0;
  private fast = false;
  private phase: Phase = "still";
  private t = 0;
  private wait = 0;
  private ramp = 0;
  private speed = 1;
  private left = 0;
  private end = -1;
  private target: readonly Sym[] | null = null;
  private struck = false;
  private stretch = 1;
  private top = 0;
  private cell = 1;
  constructor(readonly x: number, start: readonly Sym[], parent: Container, private readonly drum: Drum, private readonly on: { hit: () => void; stand: () => void }) {
    this.write(0, start);
    for (let i = 0; i < CELLS; i++) {
      const c = new Cell();
      c.x = x;
      parent.addChild(c);
      this.cells.push(c);
    }
  }
  /** the column from the top, its bottom row at the tape's cell `n` */
  private write(n: number, column: readonly Sym[]): void {
    for (let r = 0; r < ROWS; r++) this.tape[(n + ROWS - 1 - r) % RING] = column[r];
    this.made = n + ROWS - 1;
    this.more(n + ROWS);
  }
  private more(upTo: number): void {
    while (this.made < upTo) this.tape[++this.made % RING] = any();
  }
  /** `r`: 0 is the top row */
  row(r: number): Cell {
    return this.cells[ROWS - r];
  }
  place(top: number, cell: number): void {
    this.top = top;
    this.cell = cell;
    this.draw();
  }
  /** The strip runs down as `pos` grows; the tape's cell `pos` stands in the bottom row. */
  private draw(): void {
    const base = Math.floor(this.pos), f = this.pos - base;
    this.drum.draw(f, this.top, this.cell, this.fast ? 1 : 0);
    for (let i = 0; i < CELLS; i++) {
      const c = this.cells[i];
      const v = ROWS / 2 - i + f + 0.5;
      c.y = this.top + (ROWS / 2 + seen(v)) * this.cell;
      c.bend(v);
      c.visible = f > 0 || (i > 0 && i <= ROWS);
      if (!c.visible) continue;
      c.show(this.tape[Math.max(0, base + i - 1) % RING], this.fast, this.cell);
      if (this.fast) c.pic.scale.y = c.pic.scale.x * this.stretch;
    }
  }
  /** what it will stand on (the column from the top); it runs until it is told */
  aim(target: readonly Sym[]): void {
    this.target = target;
  }
  /** Off after `wait` s, to stand on its aim when `step` is told to brake. */
  start(wait: number): void {
    this.target = null;
    this.struck = false;
    this.wait = wait;
    this.end = -1;
    this.t = this.ramp = 0;
    this.phase = "wait";
  }
  /** One frame of the spin: `t` s since its start, the speed `v` (cells a second), when to brake. */
  step(dt: number, t: number, v: number, brake: number): void {
    switch (this.phase) {
      case "still": return;
      case "wait":
        if (t < this.wait) return;
        this.left = this.pos;
        this.phase = "pull";
        return;
      case "pull":
        this.t += dt;
        this.pos = this.left - R.pull * outQuad(this.t / R.pullS);
        if (this.t >= R.pullS) this.phase = "run";
        break;
      case "run":
        this.run(dt, t, v, brake);
        break;
      case "land": {
        this.t += dt;
        const u = (this.t * this.speed) / (this.left * R.brakeK);
        this.pos = u >= 1 ? this.end : this.end - this.left + this.left * outBack(u, R.over);
        const H = R.squash, after = this.t - (R.hit * this.left * R.brakeK) / this.speed;
        if (after >= 0 && !this.struck) {
          this.struck = true;
          this.on.hit();
        }
        this.dent(after >= 0 && u < 1 ? clamp01(1 - after / H.s) : 0);
        if (u >= 1) {
          this.phase = "still";
          // the numbers of the cells start over, the picture stays
          const k = this.end - (this.end % RING);
          this.pos = this.end -= k;
          this.made -= k;
          this.on.stand();
        }
      }
    }
    this.draw();
  }
  /** the blow presses the symbols flat, `k` 1 to 0 */
  private dent(k: number): void {
    const H = R.squash;
    for (let i = 0; i < CELLS; i++) this.cells[i].scale.set(ONE.x + H.x * k, ONE.y - H.y * k);
  }
  private run(dt: number, t: number, v: number, brake: number): void {
    this.ramp = Math.min(1, this.ramp + dt / R.upS);
    this.fast = this.ramp > R.smearFrom;
    const S = R.stretch;
    this.stretch = 1 + S.k * clamp01((v - S.from) / (S.to - S.from));
    this.pos += v * this.ramp * dt;
    const way = (v * R.brakeS) / R.brakeK;
    if (this.end < 0) {
      this.more(Math.floor(this.pos) + CELLS);
      if (!this.target || this.ramp < 1 || t < brake - Math.max(0, R.ahead - way) / v) return;
      const n = Math.ceil(this.pos) + ROWS + 1;
      this.more(n - 1);
      this.write(n, this.target);
      this.end = n;
    }
    if (this.pos < this.end - way) return;
    this.phase = "land";
    this.fast = false;
    this.left = Math.max(R.least, this.end - this.pos);
    this.pos = this.end - this.left;
    this.speed = v;
    this.t = 0;
  }
  get still(): boolean {
    return this.phase === "still";
  }
}
