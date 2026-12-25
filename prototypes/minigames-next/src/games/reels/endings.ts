// What the reels do when nothing has come: a quick, good-natured end, each time another one (design/parts/reelsEndings.ts). If a line lacked only one symbol, those that would have made it jump up and
// the one that stands in the place shakes its head. `Manner`s are played by the reels themselves (reel.ts), the symbols' own moves by life.ts; a spin that starts takes all of it off at once.
import type { Sym } from "../../design/parts/reels";
import { endingsLook as L, type Manner } from "../../design/parts/reelsEndings";
import { bell, clamp01, TAU } from "../../fx/curves";
import type { Cell, Reel } from "./reel";
import { track } from "./track";

const REELS = 4, THIN = 0.17; // not-look: edge on it is no thread of torn pixels
/** where one symbol is in its manner */
export interface Posture { x: number; y: number; turn: number; kx: number; ky: number; /** how much of its light is left */ lit: number }
export const posture = (): Posture => ({ x: 0, y: 0, turn: 0, kx: 1, ky: 1, lit: 1 });

/** The symbol of reel `no`, row `row`, `u` (0..1) through its manner, into `out`; `flip`: -1 mirrors it. */
export function pose(m: Manner, u: number, no: number, row: number, flip: number, out: Posture): void {
  const side = flip * (m.side === "one" ? 1 : m.side === "ruby" ? flip * (no < REELS / 2 ? 1 : -1) : (row + no) % 2 ? 1 : -1);
  const turn = side * (m.turn ? track(m.turn, u) : 0), flat = m.press ? track(m.press, u) : 0, round = m.face ? Math.cos(TAU * track(m.face, u)) : 1, wide = Math.max(THIN, Math.abs(round));
  out.turn = turn;
  out.x = side * (m.x ? track(m.x, u) : 0) + m.foot * Math.sin(turn);
  // it is pressed on its feet
  out.y = (m.y ? track(m.y, u) : 0) + m.foot * (1 - Math.cos(turn) + flat);
  out.kx = (1 + flat) * wide;
  out.ky = 1 - flat;
  out.lit = (1 - m.dim * bell(clamp01(u))) * (0.55 + 0.45 * wide); // not-look: its edge lies in the shade
}

export interface Near { /** its row on each reel */ readonly path: readonly number[]; /** the reel that failed it */ readonly gap: number; /** how many are alike on it */ readonly n: number }
/** The nearest miss of a grid without a win: three of a line of four that are not the first three, else the first two; the straighter the better. */
export function nearly(grid: readonly (readonly Sym[])[]): Near | null {
  let best: Near | null = null, worth = -Infinity;
  const path = [0, 0, 0, 0];
  const look = (): void => {
    const a = grid[path[0]][0], b = grid[path[1]][1], mid = grid[path[2]][2], d = grid[path[3]][3];
    const gap = a === b && b === d ? 2 : a === mid && mid === d ? 1 : b === mid && mid === d ? 0 : a === b ? 2 : -1;
    if (gap < 0) return;
    const n = gap === 2 && b !== d ? 2 : 3, w = 10 * n - Math.abs(path[1] - path[0]) - Math.abs(path[2] - path[1]) - Math.abs(path[3] - path[2]); // not-look: how many are alike, then how straight it is
    if (w > worth) (worth = w), (best = { path: [...path], gap, n });
  };
  const walk = (c: number): void => {
    if (c === REELS) return look();
    for (let r = 0; r < REELS; r++) if (!c || Math.abs(r - path[c - 1]) < 2) (path[c] = r), walk(c + 1);
  };
  walk(0);
  return best;
}

export interface EndingsHost {
  reels: readonly Reel[];
  /** the symbol does its own small move; one of them does its trick */
  act: (c: Cell) => void; solo: () => void;
  /** the ruby beats and calls «again?»; bars of light run up the reels; a thud */
  call: (at: number) => void; breeze: (at: number) => void; thud: (units: number) => void;
}
/** counted on from one visit to the next: ten losses in a row are not ten times the same */
let count = 0, flip = 1;

export class Endings {
  /** the thuds still to come: when, s from the last blow; Infinity: none */
  private readonly lands = new Float32Array(REELS).fill(Infinity);
  private hard = 0;
  /** the small moves still to come, one a reel: when, of which row. Not before: as the last reel strikes its cells still show what ran by */
  private readonly moves = new Float32Array(REELS).fill(Infinity);
  private readonly rows = new Uint8Array(REELS);
  private t = 0;
  constructor(private readonly h: EndingsHost) {}
  /** The last reel has struck and nothing has come. `calls`: a press would start the next spin (in a row nothing asks for one). */
  begin(grid: readonly (readonly Sym[])[], quick: boolean, calls: boolean): void {
    const { h } = this, k = quick ? L.quick : 1, near = nearly(grid);
    flip = -flip;
    this.stop();
    if (calls) h.call(quick ? L.again.quick : L.again.at);
    if (near?.n === REELS - 1) return this.miss(near, k);
    for (;;) {
      const how = L.order[count++ % L.order.length];
      if (how === "pair") {
        if (near) return this.miss(near, k);
      } else if (how !== "solo") return this.play(L.manners[how], k);
      // it would be cut short
      else if (calls && !quick) return h.solo();
    }
  }
  private play(m: Manner, k: number): void {
    for (let i = 0; i < REELS; i++) {
      const from = this.h.reels[i].take(m, m.wait[i] * k, k, flip);
      if (m.land) this.lands[i] = from + m.land[0] * m.s * k;
    }
    this.hard = m.land ? m.land[1] : 0;
    if (m.light) this.h.breeze((m.wait[0] + m.s / 2) * k); // not-look: as they spring up
  }
  /** those that lacked one jump up along the line and do their small move, the one in the gap shakes its head */
  private miss(near: Near, k: number): void {
    const { reels } = this.h;
    for (let i = 0; i < REELS; i++) {
      const off = i === near.gap, row = near.path[i], m = off ? L.sorry : L.here;
      if (!off && near.n < REELS - 1 && i > near.gap) continue;
      const from = reels[i].take(m, m.wait[i] * k, k, flip, 1 << row);
      if (!off) (this.moves[i] = from + L.after * k), (this.rows[i] = row);
    }
  }
  stop(): void {
    this.lands.fill(Infinity);
    this.moves.fill(Infinity);
    this.t = 0;
  }
  step(dt: number): void {
    this.t += dt;
    for (let i = 0; i < REELS; i++) {
      // a spin that has begun meanwhile strikes with its own blows
      const { still } = this.h.reels[i];
      if (this.t >= this.lands[i]) {
        this.lands[i] = Infinity;
        if (still) this.h.thud(this.hard);
      }
      if (this.t < this.moves[i]) continue;
      this.moves[i] = Infinity;
      if (still) this.h.act(this.h.reels[i].row(this.rows[i]));
    }
  }
}
