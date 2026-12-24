// The watch of «Тапай, заводи» as a solid: every corner of it, built once from a few profiles. Units: the case is 1 in radius, x to the right, y up,
// z to the eye. A corner carries its place, its normal and four numbers: the piece it turns with, its material, and two of its own (where it lies on the piece).
import { MAT, PIECE, watchLook } from "./look";

type P3 = readonly [number, number, number];
type P2 = readonly [number, number];
const TAU = Math.PI * 2, W = watchLook;

export interface Solid { at: Float32Array; normal: Float32Array; data: Float32Array; index: Uint32Array }

class Build {
  private readonly at: number[] = [];
  private readonly n: number[] = [];
  private readonly d: number[] = [];
  private readonly i: number[] = [];
  put(p: P3, n: P3, piece: number, mat: number, u: number, v: number): number {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.at.push(p[0], p[1], p[2]);
    this.n.push(n[0] / l, n[1] / l, n[2] / l);
    this.d.push(piece, mat, u, v);
    return this.at.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void {
    this.i.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.i.push(a, b, c, a, c, d);
  }
  /** A profile [r, z] turned round z. A corner sharper than `W.crease` stays sharp. `wave`: the radius by the angle (a coin's edge, a scalloped bezel) */
  lathe(profile: readonly P2[], sides: number, piece: number, mat: number, wave?: (a: number, j: number) => number): void {
    const dir: P2[] = profile.slice(1).map((q, j) => {
      const p = profile[j], x = q[0] - p[0], z = q[1] - p[1], l = Math.hypot(x, z) || 1;
      // the left side of the way is the outside: profiles go from the back to the front on the outside, then inwards
      return [z / l, -x / l];
    });
    const last = dir.length;
    for (let j = 0; j < last; j++) {
      const own = dir[j], meets = (k: number): P2 => {
        const o = dir[k];
        return o && o[0] * own[0] + o[1] * own[1] > W.crease ? [own[0] + o[0], own[1] + o[1]] : own;
      };
      const n = [meets(j - 1), meets(j + 1)], row: number[][] = [[], []];
      for (let e = 0; e < 2; e++) for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TAU, c = Math.cos(a), q = Math.sin(a), [r0, z] = profile[j + e], r = r0 * (wave ? wave(a, j + e) : 1);
        // the wave turns the normal too
        const h = 0.001, slope = wave ? ((wave(a + h, j + e) - wave(a - h, j + e)) / (2 * h)) : 0, nr = n[e][0], nx = c * nr + q * slope * Math.abs(nr), ny = q * nr - c * slope * Math.abs(nr);
        row[e].push(this.put([c * r, q * r, z], [nx, ny, n[e][1]], piece, mat, a, r0));
      }
      for (let s = 0; s < sides; s++) this.quad(row[0][s], row[0][s + 1], row[1][s + 1], row[1][s]);
    }
  }
  /** A flat shape with a slanted edge, raised off z: its outline goes round against the clock; `bevel`: how far its top is drawn in to its spine `mid` */
  plate(outline: readonly P2[], z0: number, z1: number, piece: number, mat: number, put: (p: P3) => P3 = (p) => p, turn: (p: P3) => P3 = (p) => p, bevel = 0.18): void {
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length, cy = outline.reduce((s, p) => s + p[1], 0) / outline.length, n = outline.length;
    const top = outline.map(([x, y]): P2 => [x + (cx - x) * bevel, y + (cy - y) * bevel]);
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n, a = outline[j], b = outline[k], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1, nx = ey / l, ny = -ex / l;
      const N = turn([nx, ny, 0.75]), q = [put([a[0], a[1], z0]), put([b[0], b[1], z0]), put([top[k][0], top[k][1], z1]), put([top[j][0], top[j][1], z1])].map((p) => this.put(p, N, piece, mat, 0, 0));
      this.quad(q[0], q[1], q[2], q[3]);
    }
    const up = turn([0, 0, 1]), mid = this.put(put([cx, cy, z1]), up, piece, mat, 0, 0), ids = top.map((p) => this.put(put([p[0], p[1], z1]), up, piece, mat, 0, 0));
    for (let j = 0; j < n; j++) this.tri(mid, ids[j], ids[(j + 1) % n]);
  }
  /** a bar of a numeral or a mark: from a to b, so wide, on the dial */
  bar(a: P2, b: P2, w: number, z0: number, z1: number, piece: number, mat: number): void {
    const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1, px = (-y / l) * w, py = (x / l) * w;
    this.plate([[a[0] - px, a[1] - py], [b[0] - px, b[1] - py], [b[0] + px, b[1] + py], [a[0] + px, a[1] + py]].reverse() as unknown as P2[], z0, z1, piece, mat, undefined, undefined, 0.12);
  }
  /** a cut stone: a table, a crown, a girdle; flat faces */
  gem(x: number, y: number, z: number, r: number, h: number, sides: number, piece: number, mat: number, u: number): void {
    const ring = (k: number, zz: number, off: number): P3[] => Array.from({ length: sides }, (_, s) => {
      const a = ((s + off) / sides) * TAU;
      return [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k, z + zz * h];
    });
    const low = ring(1, 0, 0), mid = ring(0.86, 0.6, 0.5), top = ring(0.5, 1, 0), face = (...q: P3[]): void => {
      const [a, b, c] = q, e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n: P3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], ids = q.map((p) => this.put(p, n, piece, mat, u, Math.hypot(p[0] - x, p[1] - y) / r));
      for (let j = 1; j + 1 < ids.length; j++) this.tri(ids[0], ids[j], ids[j + 1]);
    };
    for (let s = 0; s < sides; s++) {
      const t = (s + 1) % sides;
      face(low[s], low[t], mid[s]);
      face(low[t], mid[t], mid[s]);
      face(mid[s], mid[t], top[t]);
      face(mid[s], top[t], top[s]);
    }
    face(...top);
  }
  /** a gear: its teeth are its outline, a round hole and a hub are painted by the shader */
  cog(teeth: number, r: number, tooth: number, z0: number, z1: number, piece: number, mat: number): void {
    const line: P2[] = [];
    for (let t = 0; t < teeth; t++) for (const [q, k] of [[0.02, 0], [0.16, 1], [0.44, 1], [0.58, 0]] as const) {
      const a = ((t + q) / teeth) * TAU, l = r + tooth * k;
      line.push([Math.cos(a) * l, Math.sin(a) * l]);
    }
    const n = line.length, top: number[] = [], in1: number[] = [];
    for (let j = 0; j < n; j++) {
      const a = line[j], b = line[(j + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], N: P3 = [ey, -ex, Math.hypot(ex, ey) * 0.4];
      const q = [[a, z0], [b, z0], [b, z1], [a, z1]].map(([p, z]) => this.put([(p as P2)[0], (p as P2)[1], z as number], N, piece, mat, 0, 2));
      this.quad(q[0], q[1], q[2], q[3]);
    }
    const inner = r * 0.62;
    for (let j = 0; j < n; j++) {
      const p = line[j], a = Math.atan2(p[1], p[0]);
      top.push(this.put([p[0], p[1], z1], [0, 0, 1], piece, mat, a, Math.hypot(p[0], p[1]) / r));
      in1.push(this.put([Math.cos(a) * inner, Math.sin(a) * inner, z1], [0, 0, 1], piece, mat, a, 0.62));
    }
    for (let j = 0; j < n; j++) this.quad(top[j], top[(j + 1) % n], in1[(j + 1) % n], in1[j]);
    // four spokes and the hub
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * TAU, c = Math.cos(a), q = Math.sin(a), w = r * 0.07;
      this.bar([c * r * 0.12, q * r * 0.12], [c * inner * 1.03, q * inner * 1.03], w, z0, z1, piece, mat);
    }
    this.lathe([[r * 0.24, z0], [r * 0.24, z1 + 0.01], [r * 0.18, z1 + 0.025], [0.0001, z1 + 0.025]], 20, piece, mat);
  }
  /** One half of the strap: it is bent and whipped by the shader, so here it lies flat: `u` along it (0 at the case), `v` across (-1..1); the normal says which side */
  strap(piece: number, mat: number, steps: number, tip: boolean): void {
    const S = W.strap, width = (u: number): number => {
      const w = S.wide[0] + (S.wide[1] - S.wide[0]) * Math.min(1, u / 0.8);
      return tip && u > S.tip ? w * Math.sqrt(Math.max(0.0004, 1 - ((u - S.tip) / (1 - S.tip)) ** 2)) : w;
    };
    // across: a pillow, not a board
    const cross: readonly P3[] = [[-1, 0, -1], [-1, 0.25, -0.75], [-0.9, 0.75, -0.25], [-0.6, 1, -0.06], [0, 1.08, 0], [0.6, 1, 0.06], [0.9, 0.75, 0.25], [1, 0.25, 0.75], [1, 0, 1]];
    const row = (u: number): number[] => cross.map(([v, h, nx]) => this.put([v * width(u), u, h * S.thick], [nx, 0, Math.sqrt(Math.max(0, 1 - nx * nx))], piece, mat, u, v));
    const back = (u: number): number[] => [-1, 1].map((v) => this.put([v * width(u), u, 0], [0, 0, -1], piece, mat, u, v));
    let a = row(0), b = back(0);
    for (let j = 1; j <= steps; j++) {
      const u = j / steps, c = row(u), d = back(u);
      for (let k = 0; k + 1 < cross.length; k++) this.quad(a[k], a[k + 1], c[k + 1], c[k]);
      this.quad(b[1], b[0], d[0], d[1]);
      a = c;
      b = d;
    }
  }
  /** a rounded bar along a way: the lugs, the buckle */
  tube(way: readonly P3[], r: (t: number) => number, sides: number, piece: number, mat: number, flat = 1): void {
    const rows = way.map((p, j) => {
      const a = way[Math.max(0, j - 1)], b = way[Math.min(way.length - 1, j + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, t = [d[0] / l, d[1] / l, d[2] / l];
      const side: P3 = Math.abs(t[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0], k = side[0] * t[0] + side[1] * t[1] + side[2] * t[2], x: P3 = [side[0] - t[0] * k, side[1] - t[1] * k, side[2] - t[2] * k], m = Math.hypot(...x), X: P3 = [x[0] / m, x[1] / m, x[2] / m];
      const Y: P3 = [t[1] * X[2] - t[2] * X[1], t[2] * X[0] - t[0] * X[2], t[0] * X[1] - t[1] * X[0]], q = r(j / (way.length - 1));
      return Array.from({ length: sides + 1 }, (_, s) => {
        const w = (s / sides) * TAU, c = Math.cos(w), e = Math.sin(w), n: P3 = [X[0] * c + Y[0] * e, X[1] * c + Y[1] * e, X[2] * c + Y[2] * e];
        return this.put([p[0] + X[0] * c * q + Y[0] * e * q * flat, p[1] + X[1] * c * q + Y[1] * e * q * flat, p[2] + X[2] * c * q + Y[2] * e * q * flat], n, piece, mat, 0, 0);
      });
    });
    for (let j = 0; j + 1 < rows.length; j++) for (let s = 0; s < sides; s++) this.quad(rows[j][s], rows[j][s + 1], rows[j + 1][s + 1], rows[j + 1][s]);
  }
  done(): Solid {
    return { at: new Float32Array(this.at), normal: new Float32Array(this.n), data: new Float32Array(this.d), index: new Uint32Array(this.i) };
  }
}

/** a Roman numeral out of bars, upright, its middle at (x, y), so high; the thick strokes and the thin ones */
function numeral(b: Build, text: string, x: number, y: number, h: number): void {
  const N = W.numeral, wide: Record<string, number> = { I: 0.3, V: 0.74, X: 0.78 }, all = [...text].reduce((s, c) => s + wide[c], 0) * h, z0 = W.dial.z, z1 = z0 + N.high, thick = N.thick * h, thin = N.thin * h, H = h / 2;
  let at = x - all / 2;
  for (const c of text) {
    const w = wide[c] * h, m = at + w / 2, q = w * 0.34, bar = (ax: number, ay: number, bx: number, by: number, t: number): void => b.bar([ax, ay], [bx, by], t, z0, z1, PIECE.marks, MAT.gold);
    const serif = (sx: number, sy: number, l: number): void => bar(sx - l, sy, sx + l, sy, thin);
    if (c === "I") bar(m, y - H, m, y + H, thick), serif(m, y - H, w * 0.42), serif(m, y + H, w * 0.42);
    if (c === "V") bar(m - q, y + H, m, y - H, thick), bar(m + q, y + H, m, y - H, thin * 1.3), serif(m - q, y + H, w * 0.2), serif(m + q, y + H, w * 0.2);
    if (c === "X") bar(m - q, y + H, m + q, y - H, thick), bar(m + q, y + H, m - q, y - H, thin * 1.3), serif(m - q, y + H, w * 0.2), serif(m + q, y + H, w * 0.2), serif(m - q, y - H, w * 0.2), serif(m + q, y - H, w * 0.2);
    at += w;
  }
}

export function watchSolid(): Solid {
  const b = new Build(), S = W.sides, D = W.dial;
  // the case: a barrel with a waist of light
  b.lathe([[0.0001, -0.34], [0.62, -0.34], [0.8, -0.3], [0.95, -0.24], [1.03, -0.15], [1.06, -0.04], [1.06, 0.05], [1.02, 0.13], [0.97, 0.17], [0.93, 0.18]], S, PIECE.body, MAT.gold);
  // the coin's edge under the bezel
  b.lathe([[1.0, 0.13], [1.035, 0.16], [1.035, 0.23], [0.99, 0.26]], S * 3, PIECE.bezel, MAT.gold, (a) => 1 + 0.012 * Math.cos(a * W.bezel.flutes));
  b.lathe([[0.99, 0.25], [0.975, 0.3], [0.93, 0.335], [0.86, 0.34], [0.8, 0.325], [0.775, 0.29], [0.77, 0.24]], S, PIECE.bezel, MAT.gold);
  // the wall down to the dial
  b.lathe([[0.77, 0.25], [0.765, 0.2], [0.73, D.z]], S, PIECE.body, MAT.rim);
  // the stones of the bezel: one a tap
  for (let s = 0; s < W.lamps; s++) {
    const a = TAU / 4 - (s / W.lamps) * TAU, x = Math.cos(a) * W.bezel.stoneR, y = Math.sin(a) * W.bezel.stoneR;
    b.gem(x, y, 0.33, W.bezel.stone, 0.055, 10, PIECE.bezel, MAT.lamp, s);
    b.tube(Array.from({ length: 17 }, (_, k): P3 => [x + Math.cos((k / 16) * TAU) * W.bezel.stone * 1.1, y + Math.sin((k / 16) * TAU) * W.bezel.stone * 1.1, 0.34]), () => 0.014, 6, PIECE.bezel, MAT.gold);
  }
  // the well under the dial: its glow, its gears
  b.lathe([[0.76, 0.1], [0.74, -0.2]], S, PIECE.body, MAT.wall);
  b.lathe([[0.76, -0.2], [0.0001, -0.2]], S, PIECE.body, MAT.well);
  for (const g of W.gears) b.cog(g.teeth, g.r, g.tooth, g.z, g.z + 0.05, g.piece, g.steel ? MAT.steel : MAT.gold);
  // the dial: rings, so that its light bends over it
  b.lathe([[0.735, D.z], [0.62, D.z], [0.4, D.z], [0.2, D.z], [0.0001, D.z]], S, PIECE.body, MAT.dial);
  for (const [text, x, y] of [["XII", 0, 1], ["III", 1, 0], ["VI", 0, -1], ["IX", -1, 0]] as const) numeral(b, text, x * W.numeral.r[0], y * W.numeral.r[1], W.numeral.h);
  for (let h = 0; h < 12; h++) if (h % 3) {
    const a = (h / 12) * TAU, c = Math.cos(a), q = Math.sin(a);
    b.bar([c * 0.5, q * 0.5], [c * 0.625, q * 0.625], 0.02, D.z, D.z + W.numeral.high, PIECE.marks, MAT.gold);
  }
  // the hands: leaves with a spine
  const hand = (len: number, wide: number, z: number, piece: number): void => {
    const half = (m: number): P2[] => [[0, -0.11], [m * wide * 0.45, -0.08], [m * wide * 0.5, len * 0.3], [m * wide * 1.5, len * 0.66], [m * wide * 0.35, len * 0.8], [0, len]];
    for (const m of [1, -1]) {
      const l = half(m), n: P3 = [m * 0.75, 0, 0.66], ids = l.map(([x, y]) => b.put([x, y, z + (x ? 0 : 0.035)], n, piece, MAT.hand, 0, y / len)), base = l.map(([x, y]) => b.put([x, y, z - 0.012], [m, 0, 0.1], piece, MAT.hand, 0, y / len));
      const spine = l.map(([, y]) => b.put([0, y, z + 0.035], n, piece, MAT.hand, 0, y / len));
      for (let j = 0; j + 1 < l.length; j++) {
        if (m > 0) b.quad(ids[j], ids[j + 1], spine[j + 1], spine[j]), b.quad(base[j], base[j + 1], ids[j + 1], ids[j]);
        else b.quad(ids[j + 1], ids[j], spine[j], spine[j + 1]), b.quad(base[j + 1], base[j], ids[j], ids[j + 1]);
      }
    }
  };
  hand(0.42, 0.055, D.z + 0.06, PIECE.hour);
  hand(0.61, 0.04, D.z + 0.095, PIECE.minute);
  b.lathe([[0.075, D.z + 0.02], [0.075, D.z + 0.13], [0.062, D.z + 0.15]], 28, PIECE.minute, MAT.gold);
  b.lathe([[0.062, D.z + 0.14], [0.055, D.z + 0.172], [0.035, D.z + 0.195], [0.0001, D.z + 0.205]], 28, PIECE.minute, MAT.ruby);
  // the crown: fluted, with a ruby at its end; built along z and laid to the right by its piece
  const C = W.crown;
  b.lathe([[0.09, 0], [0.09, C.stem]], 16, PIECE.crown, MAT.gold);
  b.lathe([[0.1, C.stem], [C.r * 0.93, C.stem + 0.01], [C.r, C.stem + 0.04], [C.r, C.stem + C.long - 0.04], [C.r * 0.93, C.stem + C.long], [C.r * 0.7, C.stem + C.long + 0.015]], C.flutes * 6, PIECE.crown, MAT.gold, (a, j) => (j > 1 && j < 4 ? 1 + 0.045 * Math.cos(a * C.flutes) : 1));
  b.lathe([[C.r * 0.72, C.stem + C.long], [C.r * 0.62, C.stem + C.long + 0.055], [C.r * 0.36, C.stem + C.long + 0.09], [0.0001, C.stem + C.long + 0.1]], 28, PIECE.crown, MAT.ruby);
  // the lugs
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = sx * W.lug.x;
    b.tube([[x * 0.98, sy * 0.72, 0.02], [x, sy * 0.92, 0.04], [x, sy * 1.06, 0.0], [x, sy * 1.17, -0.09], [x, sy * 1.22, -0.17], [x, sy * 1.225, -0.2]], (t) => W.lug.r * (t < 1 ? 1 - 0.35 * t : 0.05), 12, PIECE.body, MAT.gold);
  }
  b.strap(PIECE.up, MAT.strap, W.strap.steps, false);
  b.strap(PIECE.down, MAT.strap, W.strap.steps, true);
  // the glass, last: it is seen through
  const G = W.glass, dome: P2[] = Array.from({ length: 9 }, (_, j) => {
    const a = (1 - j / 8) * G.angle;
    return [Math.max(0.0001, (G.r * Math.sin(a)) / Math.sin(G.angle)), G.z + (G.high * (Math.cos(a) - Math.cos(G.angle))) / (1 - Math.cos(G.angle))];
  });
  b.lathe(dome, S, PIECE.body, MAT.glass);
  return b.done();
}
