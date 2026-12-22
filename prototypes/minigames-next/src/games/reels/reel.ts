// One reel: a strip of symbols on six pooled cells. Where the strip stands is a function of the time since its start (a pull back, a run
// up, an even run on smeared pictures, a brake with a small overshoot): a slow frame lands further along the same way, never late.
import { Container, type Sprite, type Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook, SYMBOLS, type Sym } from "../../design/parts/reels";
import { outBack, outQuad } from "../../fx/curves";
import type { Bird } from "./bird";
import { part, spr } from "./parts";

const L = reelsLook.symbol, R = reelsLook.reel, ROWS = 4, CELLS = ROWS + 2;
const any = (): Sym => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
const art = (s: Sym): ArtName => `rl_s_${s}` as ArtName, smeared = (s: Sym): ArtName => `rl_s_${s}_b` as ArtName;

/** One place on a reel: a symbol, its shadow on the paper, a live nightingale when it sings. */
export class Cell extends Container {
  readonly shade: Sprite = spr("rl_shade", L.shadeX);
  readonly pic: Sprite = spr("rl_s_bird");
  id: Sym = "bird";
  bird: Bird | null = null;
  private k = 1;
  private blur = false;
  private size = 0;
  constructor() {
    super({ label: "cell" });
    this.addChild(this.shade, this.pic);
  }
  show(id: Sym, blur: boolean, size: number): void {
    if (id === this.id && blur === this.blur && size === this.size) return;
    this.id = id;
    this.blur = blur;
    this.size = size;
    const t: Texture = part(art(id)), b = part(blur ? smeared(id) : art(id));
    this.k = Math.min(L.w / t.width, (size * L.h) / t.height, id === "bird" ? 1 : L.k);
    this.pic.texture = b;
    this.pic.scale.set(blur ? (this.k * t.width) / b.width : this.k);
    this.shade.visible = !blur;
    this.shade.y = t.height * this.k * L.shadeY;
    this.shade.scale.set((t.width * this.k) / L.shadeW, 0.5);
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
    this.addChild(b);
    this.pic.visible = false;
    return b;
  }
  /** as it stood before the win */
  calm(pool: Bird[]): void {
    if (this.bird) {
      this.bird.rest();
      this.bird.visible = false;
      this.removeChild(this.bird);
      pool.push(this.bird);
      this.bird = null;
    }
    this.pic.visible = this.shade.visible = true;
    this.pic.tint = 0xffffff; // not-look: no tint
    this.pic.rotation = 0;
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
  private target: readonly Sym[] = [];
  private top = 0;
  private cell = 1;
  constructor(readonly x: number, start: readonly Sym[], parent: Container, private readonly on: { brake: (x: number) => void; stand: () => void }) {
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
    for (let i = 0; i < CELLS; i++) {
      const c = this.cells[i];
      c.y = this.top + (ROWS - i + f + 0.5) * this.cell;
      c.visible = f > 0 || (i > 0 && i <= ROWS);
      if (c.visible) c.show(this.tape[Math.max(0, base + i - 1) % RING], this.fast, this.cell);
    }
  }
  /** Off after `wait` s, to stand on `target` (the column from the top) when `step` is told to brake. */
  start(target: readonly Sym[], wait: number): void {
    this.target = target;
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
  private run(dt: number, t: number, v: number, brake: number): void {
    this.ramp = Math.min(1, this.ramp + dt / R.upS);
    this.fast = this.ramp > R.smearFrom;
    this.pos += v * this.ramp * dt;
    const way = (v * R.brakeS) / R.brakeK;
    if (this.end < 0) {
      this.more(Math.floor(this.pos) + CELLS);
      if (this.ramp < 1 || t < brake - Math.max(0, R.ahead - way) / v) return;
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
    this.on.brake(this.x);
  }
  get still(): boolean {
    return this.phase === "still";
  }
}
