// One part of the clockwork of «Завод» (windWorks.ts): where it is to be, where it is, its flights and its spring, its shadow. A flight home gathers speed all
// the way: it ends in a blow, never in a brake; what is left of the speed goes into the squash, the recoil and the neighbours.
import { type Container, Matrix, type Sprite } from "pixi.js";
import { type Fling, type Move, worksLook } from "../../design/parts/reelsWorks";
import { bell, clamp01, inCubic, lerp, TAU } from "../../fx/curves";

const L = worksLook, M = L.move, S = L.shade, W = L.swing;
/** how far from the middle, where round it, its own turn, its size */
export const X = 0, A = 1, R = 2, K = 3, N = 4;
export type Kind = "quarter" | "screw" | "pinion" | "pawl" | "gear" | "spring" | "stone" | "key";

const MAT = new Matrix();
/** puts a picture there, stretched `long` times along the way (dx, dy) and `wide` times across it */
export function smear(s: Container, x: number, y: number, r: number, k: number, dx: number, dy: number, long: number, wide: number): void {
  const c = Math.cos(r) * k, n = Math.sin(r) * k, e = long - wide, xx = wide + e * dx * dx, xy = e * dx * dy, yy = wide + e * dy * dy;
  s.setFromMatrix(MAT.set(xx * c + xy * n, xy * c + yy * n, xy * c - xx * n, yy * c - xy * n, x, y));
}

/** how many times the last `fold` has turned back */
let turns = 0;
/** a way along one side of the screen that springs off its two edges, each leaves `e` of the speed: where it is now. A pure function of the way */
export function fold(x: number, lo: number, hi: number, e: number): number {
  turns = 0;
  for (let i = 0; i < 6; i++) { // not-look: more often than any part gets to
    if (x > hi) x = hi - (x - hi) * e;
    else if (x < lo) x = lo + (lo - x) * e;
    else break;
    turns++;
  }
  return x;
}
export const folded = (): number => turns;

export class Part {
  readonly goal = new Float32Array(N);
  readonly at = new Float32Array(N);
  readonly v = new Float32Array(N);
  /** where its flight began */
  readonly from = new Float32Array(N);
  /** where it was drawn in the frame before */
  readonly was = new Float32Array(N);
  /** when it is to be home in the storm; it is not blown out */
  back = 0;
  /** blown out: how it flies; its own way this time (rad); its seat then; how often it has struck an edge; its spin as it is now; how far it has tumbled; its speed, units a s */
  way: Fling | null = null;
  aim = 0;
  x0 = 0;
  y0 = 0;
  hops = 0;
  spin = 0;
  tum = 0;
  speed = 0;
  home = true;
  /** its flight: its age (-1: none), how long, its curve; how hard it strikes */
  mt = -1;
  private move: Move = M.home;
  private s = 1;
  blow = 0;
  /** since it struck; how hard */
  sq = 1;
  sqK = 0;
  /** driven home by a tap: so much harder */
  hard = 1;
  constructor(readonly s2d: Sprite, readonly shade: Sprite, readonly kind: Kind, readonly i: number) {
    this.goal[K] = 1;
  }
  jump(): void {
    this.at.set(this.goal);
    this.was.set(this.goal);
    this.v.fill(0);
    this.mt = -1;
    this.sq = 1;
    this.tum = 0;
    this.home = true;
  }
  /** it sets out for its goal; `late`: it should have started so long ago */
  go(m: Move, blow = 0, late = 0): void {
    // it goes the shorter way round, whole turns are not unwound; the way round the middle never winds
    for (let i = A; i <= R; i++) {
      const n = i === R && m.turns ? 0 : Math.round((this.at[i] - this.goal[i]) / TAU) * TAU;
      this.at[i] -= n;
      this.was[i] -= n;
    }
    this.from.set(this.at);
    this.move = m;
    this.s = m.s;
    this.blow = blow;
    this.mt = late;
    this.home = true;
  }
  /** true: it has struck its place */
  fly(dt: number): boolean {
    const { from, goal, at, move: m } = this;
    this.mt += dt;
    const u = clamp01(this.mt / this.s), e = m.pow > 0 ? u ** m.pow : 1 - (1 - u) ** -m.pow;
    for (let i = 0; i < N; i++) at[i] = lerp(from[i], goal[i], e);
    if (m.swing) {
      // first it comes round to its bed, then it strikes: its way bends, it is not the way out run backwards
      at[A] = lerp(from[A], goal[A], 1 - (1 - u) ** W.round);
      at[R] = lerp(from[R], goal[R], 1 - (1 - u) ** W.turn);
    } else if (m.over) {
      // it slides over its bed and hangs there for a blink, nearer; then straight down
      const w = clamp01(u / m.over.at), out = (1 - w) ** 1.6; // not-look: it brakes a little
      at[X] = from[X] * out + goal[X] * (1 - out);
      at[R] = lerp(goal[R], from[R], out);
      at[K] = w < 1 ? lerp(m.over.k, from[K], out) : lerp(m.over.k, goal[K], inCubic((u - m.over.at) / (1 - m.over.at)));
    }
    at[K] += m.near * bell(u);
    if (u < 1) return false;
    this.mt = -1;
    this.v.fill(0);
    return true;
  }
  spring(h: number): void {
    const { goal, at, v } = this, key = this.kind === "key";
    for (let i = 0; i < N; i++) {
      const own = key && i === R;
      v[i] += ((goal[i] - at[i]) * (own ? L.key.stiff : L.stiff) - v[i] * (own ? L.key.damp : L.damp)) * h;
      at[i] += v[i] * h;
    }
  }
  /** its shadow on what is under it: the higher it lies, the farther it falls and the fainter it is */
  cast(high: number, k: number, r: number): void {
    const { shade: s, s2d: p } = this, z = Math.min(S.most, S.rest[this.kind] + high);
    s.visible = p.visible;
    if (!s.visible) return;
    s.position.set(p.x + lerp(S.x[0], S.x[1], z), p.y + lerp(S.y[0], S.y[1], z));
    s.rotation = r;
    s.scale.set(k * (1 + S.k * z));
    s.alpha = lerp(S.a[0], S.a[1], Math.min(1, z));
  }
}
