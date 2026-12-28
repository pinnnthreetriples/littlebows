// One reel: a drum with a strip of symbols on six pooled cells, the cloth between them going round with it. Where the strip stands is a function of the time since its start (a pull back, a run
// up that throws it past its speed, an even run on smeared pictures woven into one stream, a brake, a blow and the spring it hangs on): a
// slow frame lands further along the same way, never late, and the speed never jumps but at the blow. The last reel of a wait creeps to its place instead
// (`creep`) and steps out to the player meanwhile (`near`). What stands still gives a hop at a neighbour's blow, takes it lightly when nothing has come (`hop`, `take`).
import { Container, type Sprite, type Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { ONE, reelsLook, SYMBOLS, type Sym } from "../../design/parts/reels";
import { endingsLook, type Manner } from "../../design/parts/reelsEndings";
import { fieldLook } from "../../design/parts/reelsField";
import { rushLook } from "../../design/parts/reelsRush";
import { spinLook } from "../../design/parts/reelsSpin";
import { bell, clamp01, grey, lerp, outQuad, smooth, TAU } from "../../fx/curves";
import { pose, posture } from "./endings";
import { type Drum, seen, turned } from "./field";
import { onBeat } from "./pace";
import { part, spr } from "./parts";
import type { Rig } from "./rig";
import { theme } from "./theme";

const SMEAR = rushLook.smear, FIT = fieldLook.fit, R = reelsLook.reel, M = spinLook.reel, ROWS = 4, CELLS = ROWS + 2, WHOLE = (1 << ROWS) - 1;
/** the counter's lower edge: no symbol of the top row goes under it */
export const LID = reelsLook.arch.counter.y + spinLook.hope.box.lid;
const any = (): Sym => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)], back = (n: number): number => (n + RING) % RING;
const art = (s: Sym): ArtName => `rl_s_${s}` as ArtName, smeared = (s: Sym): ArtName => `rl_s_${s}_b` as ArtName, thrown = (s: Sym): ArtName => `rl_sh_${s}` as ArtName;

/** One place on a reel: a symbol, its shadow on the paper. */
export class Cell extends Container {
  readonly shade: Sprite = spr("rl_sh_hat");
  readonly pic: Sprite = spr("rl_s_hat");
  /** the smeared picture: the sharp one gives way to it as the reel gathers speed */
  private readonly smear: Sprite = spr("rl_s_hat_b");
  /** carries the drum's curve; the cell's own scale is for its leaps */
  private readonly round = new Container();
  id: Sym = "hat";
  private k = 1;
  private smearK = 1;
  /** how long the smear is before it is drawn out, a share of its picture */
  private smearL = 1;
  private size = 0;
  constructor() {
    super({ label: "cell" });
    this.smear.visible = false;
    this.round.addChild(this.shade, this.smear, this.pic);
    this.addChild(this.round);
  }
  show(id: Sym, size: number): void {
    if (id === this.id && size === this.size) return;
    this.id = id;
    this.size = size;
    const t: Texture = part(art(id)), b = part(smeared(id)), T = fieldLook.tight, tall = Math.min(Math.max(T.most, FIT[id][1]), FIT[id][1] * lerp(1, T.k, clamp01((T.from - size) / (T.from - T.to))));
    this.k = Math.min(FIT[id][0] / t.width, (size * tall) / t.height);
    this.pic.texture = t;
    this.pic.scale.set(this.k);
    this.smear.texture = b;
    this.smearK = (this.k * t.width) / b.width;
    // over two cells long, whatever their height is: the threads of three neighbours are woven everywhere, and no edge is seen between them
    this.smearL = Math.min(this.smearK, (M.smear.most * size) / b.height);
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
  /** `m`: how much of it is smeared, 0 to 1; `long`: how far the smear is drawn out; `side`: which way round it lies, so that no two neighbours are alike; `dye`: the smear's tint */
  rush(m: number, long: number, side: number, dye: number): void {
    this.smear.visible = m > 0;
    this.pic.renderable = this.shade.renderable = m < 1;
    // both are whole half way: what comes to a stand is never seen through, its smear trails behind it
    this.pic.alpha = Math.min(1, 2 * (1 - m));
    this.shade.alpha = theme.cast.a * (1 - m);
    if (m <= 0) return;
    this.smear.alpha = Math.min(1, 2 * m);
    this.smear.tint = dye;
    // it is drawn out as the reel gathers speed and runs together as it brakes: what stands is in no neighbour's smear
    this.smear.scale.set(side * this.smearK, this.smearL * long * lerp(M.smear.least, 1, m));
  }
  /** the picture stirs: `rig` stands in for it */
  stir(rig: Rig): void {
    rig.tint = this.pic.tint;
    this.round.addChild(rig);
    this.pic.visible = false;
  }
  /** it stands still again */
  sit(rig: Rig): void {
    this.round.removeChild(rig);
    this.pic.visible = true;
    this.cast();
  }
  /** its shadow goes with the picture that stirs: how much of it there still is, how wide and how tall it is, how far it has come up or down */
  throws(k: number, x: number, y: number, up: number): void {
    const S = theme.cast;
    this.shade.alpha = S.a * k;
    this.shade.scale.set(this.k * x, this.k * y);
    this.shade.position.set(S.dx, S.dy + up * this.k);
  }
  /** its colour (a symbol that has not won goes dark) */
  mute(tint: number): void {
    this.pic.tint = tint;
  }
  /** `v`: cells from the middle of the window; the farther from it, the more the drum turns the symbol away */
  /** `near`: how much bigger the whole reel is seen */
  bend(v: number, near: number): void {
    const c = turned(v);
    this.round.scale.set(lerp(1, c, R.drum.narrow) * near, c * near);
  }
  /** how big its picture stands; how the drum has turned it away: what leaps out of it begins so */
  get fit(): number {
    return this.k;
  }
  /** how far its picture reaches over its middle, units */
  get half(): number {
    return (this.pic.texture.height * this.k) / 2;
  }
  get curve(): { x: number; y: number } {
    return this.round.scale;
  }
  /** nothing stands on the paper here: its symbol is somewhere over the reels */
  away = false;
  hide(): void {
    this.away = true;
    this.pic.visible = this.shade.visible = false;
  }
  /** seen again in its place, whatever hid it */
  seen(): void {
    this.away = false;
    this.pic.visible = true;
    this.shade.visible = true;
  }
  /** as it stood before the win */
  calm(): void {
    this.away = false;
    this.pic.visible = this.shade.visible = true;
    this.cast();
    this.pic.position.set(0);
    this.pic.rotation = 0;
    this.pic.scale.set(this.k);
    this.scale.set(ONE.x);
    this.pivot.set(0);
    this.rotation = 0;
    this.alpha = 1;
  }
}

/** How fast the strip goes when it is driven at `v`: over half a cell a frame the eye loses which way it runs, so what is over `M.eye` counts for little there and draws the smear out instead. */
const paced = (v: number): number => Math.min(v, M.eye + (v - M.eye) * M.over);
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
  /** how fast it is driven, whatever its strip shows of it */
  private drive = 0;
  /** the speed of the creep without its pawl: its smear does not come and go with every tick */
  private even = 0;
  /** it is waited for */
  private lone = false;
  /** how smeared it is seen now: the blow stops it at once, the smear settles after it */
  private haze = 0;
  private phase: Phase = "still";
  private t = 0;
  private wait = 0;
  private ramp = 0;
  /** the speed it strikes with; how long the brake, the creep or the drop takes; the bend of the creep's speed */
  private hit = 1;
  private long = 1;
  private pow = 1;
  /** how much quicker it runs to its brake, to be there on the beat */
  private trim = 1;
  private from = 0;
  private v0 = 0;
  /** how long it hangs still at the end of the wait; how much quicker its time goes on that last way */
  private held = 0;
  private rate = 1;
  /** how far the blow has pressed each of its symbols on its foot now, cells */
  private readonly give = new Float32Array(CELLS);
  /** it steps out to the player: how much bigger it is seen, the height that stays where it is; its right side stays too */
  private near = 1;
  private nearY = 0;
  private nearX = 0;
  /** s since a neighbour struck, since it has begun to take a loss in its manner: what stands on it moves a little and comes back; how high the hop is */
  private hopT = Infinity;
  private hopK = 0;
  /** one row later than the one over it by so much; how long a hop is */
  private hopLag = 0;
  private hopS: number = M.hop.s;
  private hopBig = 0;
  private takeT = Infinity;
  /** that manner, how much of its time it takes, which way it is mirrored, which rows do it (a bit each) */
  private how: Manner = endingsLook.manners.shrug;
  private takeK = 1;
  private flip = 1;
  private rows = WHOLE;
  private readonly at = posture();
  /** the quick mode: it is let go sooner */
  brisk = false;
  /** how lit its smears are: a tint (stage.ts) */
  dye: number = M.smear.tint;
  /** the share of its speed it strikes with, how long it springs: each reel is heavier than the one before */
  private readonly strike: number;
  private readonly rings: number;
  /** its own share of the speed: no two run alike */
  private readonly own: number;
  private end = -1;
  private target: readonly Sym[] | null = null;
  private teaser: Sym | null = null;
  private teaserRow = -1;
  private top = 0;
  private cell = 1;
  private readonly side: number;
  /** which reel it is */
  private readonly no: number;
  constructor(readonly x: number, start: readonly Sym[], parent: Container, private readonly drum: Drum, private readonly on: { hit: () => void; stand: () => void }) {
    const i = (reelsLook.cols as readonly number[]).indexOf(x);
    this.side = reelsLook.edges[i + 1];
    this.no = i;
    this.strike = M.strike[i];
    this.rings = M.spring.s[i];
    this.own = M.own[i];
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
    while (this.made < upTo) this.tape[++this.made % RING] = this.other(this.made);
  }
  /** what runs by never stands twice within three cells, nor a seven within four: a strip, not a short loop */
  private other(n: number): Sym {
    const t = this.tape, a = t[back(n - 1)], b = t[back(n - 2)], c = t[back(n - 3)]; // not-look: the cells under it
    let s = any();
    while (s === a || s === b || (s === c && s === "seven")) s = any();
    return s;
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
    // a slow stream is short drops of colour the eye can follow, a fast one runs together; the one that is waited for stays woven
    const m = this.haze, long = this.phase === "ring" ? 1 + S.settle * m : this.lone ? 1 : Math.max(SMEAR.least, Math.min(SMEAR.most, (this.drive / SMEAR.at) ** SMEAR.bend));
    this.drum.draw(f, this.top, this.cell, m);
    const k = this.near;
    for (let i = 0; i < CELLS; i++) {
      const c = this.cells[i];
      const v = ROWS / 2 - i + f + 0.5;
      c.y = lerp(this.nearY, this.top + (ROWS / 2 + seen(v) + this.give[i]) * this.cell, k);
      c.x = lerp(this.side, this.x, k) + this.nearX;
      c.bend(v, k);
      c.visible = f !== 0 || (i > 0 && i <= ROWS);
      if (!c.visible) continue;
      const n = base + i - 1;
      c.show(this.tape[back(n)], this.cell);
      c.rush(m, long, n % 2 ? 1 : -1, this.dye);
    }
  }
  /** The eye comes nearer to this reel: `k` times as big, the height `y` stays where it is (as its right side does); `dx`: aside. */
  nearer(k: number, y: number, dx = 0): void {
    if (k === this.near && y === this.nearY && dx === this.nearX) return;
    this.near = k;
    this.nearX = dx;
    this.nearY = y;
    this.draw();
  }
  /** a neighbour has struck, `wait` s ago or yet to be felt: what stands here hops, `k` how high; `lag`: a wave, one row after another, `big`: how much nearer each comes at its top */
  hop(wait: number, k: number, lag = 0, s: number = M.hop.s, big = 0): void {
    if (this.phase !== "still") return;
    this.hopT = -wait;
    this.hopK = k;
    this.hopLag = lag;
    this.hopS = s;
    this.hopBig = big;
  }
  /** the reel `i`, to the right of it, has struck */
  feel(i: number): void {
    const H = M.hop, far = i - this.no;
    this.hop(far * H.lag[i], H.up[i] * H.far ** (far - 1));
  }
  /** how far what stands in the top row may leap: over it is the counter */
  private get room(): number {
    return Math.max(0, this.rest(0) - this.row(0).half - LID);
  }
  /** Nothing has come: what stands here takes it in this manner, one row after another, `wait` s from now. `k`: how much of its time it takes, `rows`: which of them. In how many s it begins: a blow of its own rings out first. */
  take(how: Manner, wait: number, k = 1, flip = 1, rows = WHOLE): number {
    if (this.phase !== "still" && this.phase !== "ring") return wait;
    const from = Math.max(wait, this.phase === "ring" ? this.rings - this.t : 0);
    this.how = how;
    this.takeT = -from / k;
    this.takeK = k;
    this.flip = flip;
    this.rows = rows;
    return from;
  }
  /** a manner still plays on it */
  get plays(): boolean {
    return this.takeT < this.how.s + ROWS * Math.abs(this.how.lag);
  }
  /** Every frame, whether it turns or not: the hop of what stands, and how it takes a loss. Nobody's place is lost: a spin that starts takes them off. */
  stir(dt: number): void {
    const H = M.hop, S = this.how, slow = Math.abs(S.lag), takes = this.plays;
    if (this.hopT >= this.hopS + ROWS * this.hopLag && !takes) return;
    this.hopT += dt;
    this.takeT += dt / this.takeK;
    // it still rings after its own blow: its turn comes
    if (this.phase === "ring") return;
    if (this.phase !== "still") {
      if (this.takeT > 0) {
        for (let i = 0; i < CELLS; i++) {
          this.cells[i].mute(0xffffff); // not-look: no tint
          this.cells[i].rotation = 0;
        }
        // it waits for its turn to start as it stood
        if (this.phase === "wait") {
          this.press(0);
          this.draw();
        }
      }
      return void (this.hopT = this.takeT = Infinity);
    }
    const p = this.at;
    for (let r = 0; r < ROWS; r++) {
      const c = this.row(r), w = this.rows & (1 << r) ? clamp01((this.takeT - slow * (S.lag < 0 ? ROWS - 1 - r : r)) / S.s) : 0, u = clamp01((this.hopT - r * this.hopLag) / this.hopS), top = bell(u), up = Math.min(this.hopK * top, r ? Infinity : this.room), big = 1 + this.hopBig * top, press = u > H.down ? H.squash * bell((u - H.down) / (1 - H.down)) : 0;
      if (c.away) continue;
      pose(S, w, this.no, r, this.flip, p);
      c.y = this.rest(r) - up + Math.max(p.y, r ? -Infinity : -this.room);
      if (takes) {
        c.x = this.x + p.x;
        c.mute(grey(p.lit));
      }
      c.rotation = p.turn;
      c.scale.set((big + press) * p.kx, (big - press) * p.ky);
    }
  }
  /** what it will stand on (the column from the top); it runs until it is told */
  aim(target: readonly Sym[]): void {
    this.target = target;
  }
  /** near-miss teaser: place `sym` just outside the stopped window so it visibly flashes past right before landing */
  tease(sym: Sym | null, row = -1): void {
    this.teaser = sym;
    this.teaserRow = row;
  }
  /** Off after `wait` s, to stand on its aim when `step` is told to brake. */
  start(wait: number): void {
    this.target = null;
    this.teaser = null;
    this.teaserRow = -1;
    this.wait = wait;
    this.end = -1;
    this.trim = 1;
    this.t = this.ramp = this.vel = this.drive = 0;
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
        // its turn comes between two frames: the four follow each other evenly, and the first one stirs in the frame of the press
        this.pull(t - this.wait);
        break;
      case "pull":
        this.pull(this.t + dt);
        break;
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
    if (this.phase !== "run") this.drive = this.vel;
    // a reel that is waited for runs slower: it stays smeared until it creeps, and clears on that last way
    const S = this.phase === "creep" ? M.creep.smear : M.smear;
    this.lone = creep > 0;
    this.haze = Math.max(this.phase === "run" ? smooth(SMEAR.ramp[0], SMEAR.ramp[1], this.ramp) : smooth(S.from, S.to, this.phase === "creep" ? this.even : this.vel), this.haze - dt / M.smear.outS);
    this.draw();
  }
  /** drawn back like a spring for `t` s, it trembles, and is let go */
  private pull(t: number): void {
    const P = this.brisk ? M.quick : M, u = clamp01(t / P.pullS), held = Math.max(0, t - P.pullS);
    this.t = t;
    this.pos = this.from - P.pull * outQuad(u) - M.shiver * clamp01(held / M.holdS) * Math.sin(held * M.shiverHz);
    this.press(M.crouch * outQuad(u));
    if (t < P.pullS + P.holdS) return;
    this.phase = "run";
    this.t = t - P.pullS - P.holdS;
  }
  /** the blow, `late` s ago */
  private struck(late: number): void {
    this.phase = "ring";
    this.t = late;
    this.haze = Math.min(this.haze, M.smear.blow);
    this.pos = this.end;
    this.on.hit();
    this.ring();
  }
  /** it hangs on a spring after the blow, its symbols flattened and drawn out in turn */
  private ring(): void {
    const S = M.spring, D = M.dent, t = this.t, left = 1 - clamp01(t / this.rings), hard = Math.min(D.most, this.hit / D.at) * left;
    this.pos = this.end + (this.hit / S.w) * Math.exp(-t * S.damp) * Math.sin(t * S.w) * left;
    // from the foot up: the lowest first, the weight of the others comes down on it
    for (let i = 0; i < CELLS; i++) {
      const q = Math.max(0, t - D.lag * Math.max(0, i - 1)), k = hard * D.rows[i] * Math.exp(-q * D.damp) * Math.cos(q * D.w) * Math.min(1, q * 60);
      this.give[i] = D.foot * D.y * k;
      this.cells[i].scale.set(ONE.x + D.x * k, ONE.y - D.y * k);
    }
    if (t < this.rings) return;
    this.phase = "still";
    this.give.fill(0);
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
  private run(dt: number, t: number, driven: number, brake: number, creep: number): void {
    this.t += dt;
    const up = this.brisk ? M.quick.upS : M.upS;
    this.ramp = Math.min(1, this.t / up);
    // thrown past its speed, it comes to it
    const u = this.ramp, to = driven * this.own, v = paced(to);
    this.drive = to * (u < 1 ? (1 + M.surge) * u * u * (3 - 2 * u) : 1 + M.surge * Math.exp((up - this.t) * M.calm));
    const now = paced(this.drive);
    this.press(M.crouch * (1 - this.ramp));
    this.pos += now * this.trim * dt;
    this.vel = now;
    if (creep && this.target && this.ramp >= 1 && t >= brake + M.brakeS - creep * (1 + M.creep.hold)) return this.lead(now, creep);
    const way = (now * (1 + this.strike) * M.brakeS) / 2;
    if (this.end < 0) {
      this.more(Math.floor(this.pos) + CELLS);
      // it only holds its breath: the way to its place is not counted from this speed
      if (driven < M.idle || creep || !this.target || this.ramp < 1 || t < brake - Math.min(M.soon, Math.max(0, R.ahead - way) / v)) return;
      // the place it comes to on the beat, or the first one out of sight if it is told too late
      const left = Math.max(0, brake - t) * v, n = Math.max(Math.ceil(this.pos) + ROWS + 1, Math.round(this.pos + way + left));
      this.trim = onBeat(n - way - this.pos, left);
      this.goal(n);
    }
    if (this.pos < this.end - way) return;
    this.phase = "brake";
    this.from = this.pos;
    this.v0 = now;
    this.hit = now * this.strike;
    this.long = (2 * Math.max(R.least, this.end - this.pos)) / (now + this.hit);
    this.t = 0;
  }
  /** the result goes into the strip from its cell `n` */
  private goal(n: number): void {
    this.more(n - 1);
    this.write(n, this.target!);
    if (this.teaser && this.teaserRow >= 0 && this.target![this.teaserRow] !== this.teaser) {
      // One cell below bottom row (just scrolled out) and one cell above top row (peeks during creep/overshoot): never touches the 4 landed cells
      this.tape[back(n - 1)] = this.teaser;
      this.tape[back(n + ROWS)] = this.teaser;
    }
    this.end = n;
  }
  /** The last way of a wait: slower and slower for `s` seconds until it all but stands just over its place. */
  private lead(v: number, s: number): void {
    const C = M.creep;
    this.goal(Math.ceil(this.pos + C.hang) + Math.max(C.way, Math.floor(s * C.rate)));
    this.held = s * C.hold;
    const way = this.end - C.hang - this.pos, mean = way / s;
    this.phase = "creep";
    this.rate = 1;
    this.from = this.pos;
    this.v0 = this.even = v;
    this.pow = Math.max(C.soft, (v - C.v) / Math.max(C.v, mean - C.v));
    this.long = way / (C.v + (v - C.v) / this.pow);
    this.t = 0;
  }
  /** he does not want to wait: what is left of its last way takes `s` seconds at the most */
  hurry(s: number): void {
    const { lets } = this;
    if (lets < Infinity) this.rate = Math.max(this.rate, (lets * this.rate) / s);
  }
  private fall(dt: number): void {
    const C = M.creep;
    this.t += dt * this.rate;
    if (this.phase === "creep") {
      const u = clamp01(this.t / this.long);
      this.pos = this.from + C.v * this.t + (((this.v0 - C.v) * this.long) / this.pow) * (1 - (1 - u) ** this.pow);
      this.even = C.v + (this.v0 - C.v) * (1 - u) ** (this.pow - 1);
      // a pawl drags at every symbol as it comes to its place, and slips: tick, tick, and once more
      this.pos -= (C.pawl / TAU) * bell(u * u) * Math.sin(TAU * this.pos);
      if (this.t < this.long) return;
      // it hangs over its place, holds its breath, and lets go
      this.t -= this.long + this.held;
      this.phase = "drop";
      this.from = this.end - C.hang;
    }
    const q = Math.max(0, this.t);
    this.pos = this.from + C.v * q + (C.drop * q * q) / 2;
    if (this.pos < this.end) return;
    this.hit = C.v + C.drop * q;
    this.struck((this.pos - this.end) / this.hit);
  }
  /** its cells gone by, for the ticks; how fast it runs */
  get gone(): number {
    return Math.floor(this.pos + 0.5);
  }
  get speed(): number {
    return this.drive;
  }
  /** how smeared what is on it is seen, 0..1 */
  get blur(): number {
    return this.haze;
  }
  /** cells left to where it will stand: none is known until the result is in the strip */
  get left(): number {
    return this.end < 0 ? RING : this.end - this.pos;
  }
  /** it hangs over its place, about to drop */
  get hung(): boolean {
    return this.phase === "drop";
  }
  /** s until it lets go of the edge it hangs on; Infinity while that is not known */
  get lets(): number {
    return this.phase === "creep" ? (this.long + this.held - this.t) / this.rate : this.phase === "drop" ? Math.max(0, -this.t) / this.rate : Infinity;
  }
  get still(): boolean {
    return this.phase === "still";
  }
}
