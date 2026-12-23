// One reel: a drum with a strip of symbols on six pooled cells, the cloth between them going round with it. Where the strip stands is a function of the time since its start (a pull back, a run
// up that throws it past its speed, an even run on smeared pictures, a brake, a blow and the spring it hangs on): a slow frame lands further along
// the same way, never late, and the speed never jumps but at the blow. The last reel of a wait creeps to its place instead (`creep`).
import { Container, type Sprite, type Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook, SYMBOLS, type Sym } from "../../design/parts/reels";
import { fieldLook } from "../../design/parts/reelsField";
import { spinLook } from "../../design/parts/reelsSpin";
import { clamp01, lerp, outCubic, outQuad, smooth } from "../../fx/curves";
import type { Bird } from "./bird";
import { type Drum, seen, turned } from "./field";
import { part, spr } from "./parts";
import type { Puppet } from "./puppet";
import { theme } from "./theme";

const W = reelsLook.win, L = reelsLook.symbol, FIT = fieldLook.fit, R = reelsLook.reel, M = spinLook.reel, ROWS = 4, CELLS = ROWS + 2;
const any = (): Sym => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
const art = (s: Sym): ArtName => `rl_s_${s}` as ArtName, smeared = (s: Sym): ArtName => `rl_s_${s}_b` as ArtName, thrown = (s: Sym): ArtName => `rl_sh_${s}` as ArtName;

/** One place on a reel: a symbol, its shadow on the paper, a live nightingale when it sings. */
export class Cell extends Container {
  readonly shade: Sprite = spr("rl_sh_bird");
  readonly pic: Sprite = spr("rl_s_bird");
  /** the smeared picture: the sharp one gives way to it as the reel gathers speed */
  private readonly smear: Sprite = spr("rl_s_bird_b");
  /** the prize on the symbol's back */
  readonly prize: Sprite = spr("rl_star");
  /** carries the drum's curve; the cell's own scale is for its leaps */
  private readonly round = new Container();
  private coin = 1;
  id: Sym = "bird";
  bird: Bird | null = null;
  private k = 1;
  private smearK = 1;
  private size = 0;
  constructor() {
    super({ label: "cell" });
    this.prize.visible = this.smear.visible = false;
    this.round.addChild(this.shade, this.smear, this.pic, this.prize);
    this.addChild(this.round);
  }
  show(id: Sym, size: number): void {
    if (id === this.id && size === this.size) return;
    this.id = id;
    this.size = size;
    const t: Texture = part(art(id)), b = part(smeared(id));
    this.k = Math.min(FIT[id][0] / t.width, (size * FIT[id][1]) / t.height);
    this.pic.texture = t;
    this.pic.scale.set(this.k);
    this.smear.texture = b;
    this.smearK = (this.k * t.width) / b.width;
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
  /** `m`: how much of it is smeared, 0 to 1; `long`: how far the smear is drawn out */
  rush(m: number, long: number): void {
    this.smear.visible = m > 0;
    this.pic.alpha = 1 - m;
    this.shade.alpha = theme.cast.a * (1 - m);
    if (m <= 0) return;
    this.smear.alpha = Math.min(1, 2 * m) * (1 - M.smear.thin * m);
    this.smear.scale.set(this.smearK, this.smearK * long);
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
    this.pic.scale.set(this.k);
    this.scale.set(ONE.x);
    this.alpha = 1;
  }
}

/** the strip is written round and round one buffer: nothing is made while it runs */
const RING = 32; // not-look: a power of two over the cells on the screen and the result ahead of them
type Phase = "still" | "wait" | "pull" | "run" | "creep" | "drop" | "brake" | "ring";

export class Reel {
  readonly cells: Cell[] = [];
  private readonly tape: Sym[] = Array.from({ length: RING }, any);
  /** the tape is written up to this cell */
  private made = 0;
  private pos = 0;
  /** cells a second now */
  private vel = 0;
  private phase: Phase = "still";
  private t = 0;
  private wait = 0;
  private ramp = 0;
  /** the speed it strikes with; how long the brake, the creep or the drop takes; the bend of the creep's speed */
  private hit = 1;
  private long = 1;
  private pow = 1;
  private from = 0;
  private v0 = 0;
  private end = -1;
  private target: readonly Sym[] | null = null;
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
  /** where the middle of the row `r` is when the reel stands */
  rest(r: number): number {
    return this.top + (ROWS / 2 + seen(r + 0.5 - ROWS / 2)) * this.cell;
  }
  /** The strip runs down as `pos` grows; the tape's cell `pos` stands in the bottom row. Once it has struck its cells keep their symbols. */
  private draw(): void {
    const base = this.phase === "ring" ? this.end : Math.floor(this.pos), f = this.pos - base, S = M.smear;
    const m = smooth(S.from, S.to, this.vel), long = 1 + S.stretch * clamp01((this.vel - S.from) / (S.reach - S.from));
    this.drum.draw(f, this.top, this.cell, m);
    for (let i = 0; i < CELLS; i++) {
      const c = this.cells[i];
      const v = ROWS / 2 - i + f + 0.5;
      c.y = this.top + (ROWS / 2 + seen(v)) * this.cell;
      c.bend(v);
      c.visible = f !== 0 || (i > 0 && i <= ROWS);
      if (!c.visible) continue;
      c.show(this.tape[Math.max(0, base + i - 1) % RING], this.cell);
      c.rush(m, long);
    }
  }
  /** what it will stand on (the column from the top); it runs until it is told */
  aim(target: readonly Sym[]): void {
    this.target = target;
  }
  /** Off after `wait` s, to stand on its aim when `step` is told to brake. */
  start(wait: number): void {
    this.target = null;
    this.wait = wait;
    this.end = -1;
    this.t = this.ramp = this.vel = 0;
    this.phase = "wait";
  }
  /** One frame of the spin: `t` s since its start, the speed `v` (cells a second), when to brake; `creep`: how long before that it begins to creep, 0 if it does not. */
  step(dt: number, t: number, v: number, brake: number, creep = 0): void {
    const was = this.pos;
    switch (this.phase) {
      case "still": return;
      case "wait":
        if (t < this.wait) return;
        this.from = this.pos;
        this.phase = "pull";
        return;
      case "pull": {
        this.t += dt;
        // drawn back like a spring, it trembles, and is let go
        const u = clamp01(this.t / M.pullS), held = Math.max(0, this.t - M.pullS);
        this.pos = this.from - M.pull * outQuad(u) - M.shiver * clamp01(held / M.holdS) * Math.sin(held * M.shiverHz);
        this.press(M.crouch * outQuad(u));
        if (held >= M.holdS) {
          this.phase = "run";
          this.t = 0;
        }
        break;
      }
      case "run":
        this.run(dt, t, v, brake, creep);
        break;
      case "creep":
      case "drop":
        this.fall(dt);
        break;
      case "brake": {
        this.t += dt;
        const x = Math.min(this.t, this.long);
        this.pos = this.from + this.v0 * x - ((this.v0 - this.hit) * x * x) / (2 * this.long);
        if (this.t >= this.long) this.struck(this.t - this.long);
        break;
      }
      case "ring":
        this.t += dt;
        this.ring();
    }
    this.vel = this.phase === "pull" || this.phase === "ring" ? 0 : dt > 0 ? (this.pos - was) / dt : 0;
    this.draw();
  }
  /** the blow, `late` s ago */
  private struck(late: number): void {
    this.phase = "ring";
    this.t = late;
    this.pos = this.end;
    this.on.hit();
    this.ring();
  }
  /** it hangs on a spring after the blow, its symbols flattened and drawn out in turn */
  private ring(): void {
    const S = M.spring, D = M.dent, t = this.t, k = Math.exp(-t * D.damp) * Math.cos(t * D.w) * (1 - clamp01(t / S.s)) * Math.min(1, t * 60);
    this.pos = this.end + (this.hit / S.w) * Math.exp(-t * S.damp) * Math.sin(t * S.w) * (1 - clamp01(t / S.s));
    for (let i = 0; i < CELLS; i++) this.cells[i].scale.set(ONE.x + D.x * k, ONE.y - D.y * k);
    if (t < S.s) return;
    this.phase = "still";
    this.press(0);
    // the numbers of the cells start over, the picture stays
    const k0 = this.end - (this.end % RING);
    this.pos = this.end -= k0;
    this.made -= k0;
    this.on.stand();
  }
  private press(k: number): void {
    for (let i = 0; i < CELLS; i++) this.cells[i].scale.set(ONE.x + k / 2, ONE.y - k);
  }
  private run(dt: number, t: number, v: number, brake: number, creep: number): void {
    this.t += dt;
    this.ramp = Math.min(1, this.t / M.upS);
    // thrown past its speed, it comes to it
    const u = this.ramp, now = v * (u < 1 ? (1 + M.surge) * u * u * (3 - 2 * u) : 1 + M.surge * Math.exp((M.upS - this.t) * M.calm));
    this.press(M.crouch * (1 - this.ramp));
    this.pos += now * dt;
    this.vel = now;
    if (creep && this.target && this.ramp >= 1 && t >= brake + M.brakeS - creep) return this.lead(now, creep);
    const way = (now * (1 + M.strike) * M.brakeS) / 2;
    if (this.end < 0) {
      this.more(Math.floor(this.pos) + CELLS);
      if (creep || !this.target || this.ramp < 1 || t < brake - Math.max(0, R.ahead - way) / v) return;
      this.goal(Math.ceil(this.pos) + ROWS + 1);
    }
    if (this.pos < this.end - way) return;
    this.phase = "brake";
    this.from = this.pos;
    this.v0 = now;
    this.hit = now * M.strike;
    this.long = (2 * Math.max(R.least, this.end - this.pos)) / (now + this.hit);
    this.t = 0;
  }
  /** the result goes into the strip from its cell `n` */
  private goal(n: number): void {
    this.more(n - 1);
    this.write(n, this.target!);
    this.end = n;
  }
  /** The last way of a wait: slower and slower for `s` seconds until it all but stands just over its place. */
  private lead(v: number, s: number): void {
    const C = M.creep;
    this.goal(Math.ceil(this.pos + C.hang) + C.way);
    const way = this.end - C.hang - this.pos, mean = way / s;
    this.phase = "creep";
    this.from = this.pos;
    this.v0 = v;
    this.pow = Math.max(C.soft, (v - C.v) / Math.max(C.v, mean - C.v));
    this.long = way / (C.v + (v - C.v) / this.pow);
    this.t = 0;
  }
  private fall(dt: number): void {
    const C = M.creep;
    this.t += dt;
    if (this.phase === "creep") {
      const u = clamp01(this.t / this.long);
      this.pos = this.from + C.v * this.t + (((this.v0 - C.v) * this.long) / this.pow) * (1 - (1 - u) ** this.pow);
      if (this.t < this.long) return;
      // it hangs over its place, and lets go
      this.t -= this.long;
      this.phase = "drop";
      this.from = this.end - C.hang;
    }
    this.pos = this.from + C.v * this.t + (C.drop * this.t * this.t) / 2;
    if (this.pos < this.end) return;
    this.hit = C.v + C.drop * this.t;
    this.struck((this.pos - this.end) / this.hit);
  }
  /** its cells gone by, for the ticks; how fast it runs */
  get gone(): number {
    return Math.floor(this.pos + 0.5);
  }
  get speed(): number {
    return this.vel;
  }
  get still(): boolean {
    return this.phase === "still";
  }
}
