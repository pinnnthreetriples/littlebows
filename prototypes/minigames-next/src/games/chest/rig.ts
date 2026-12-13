// The chest rig (old RIG.chest, rigs.css + rig-chest.css): lid, box, front wall, crown, padlock, ruby glow, seam light
// for the closed (and frantic) state; light column, heap, three clappers, coins, stars, sparks for the open state.
// Drawn by a Painter in rig units (a 160 box) scaled by K = size / 160. Time based: update(dtMs, nowMs) each frame.
import { Container, Sprite } from "pixi.js";
import { palette, time } from "../../design/tokens";
import { chestLook } from "../../design/parts/chest";
import { bakeParts, Painter, type Part } from "../../ui/pixi/painter";
import { beam, glow, rays } from "../../fx/textures";
import { D2R, outBack, TAU } from "../../fx/curves";
import { drawRig } from "../wheel/rigs";

const R = chestLook.rig;

/** piecewise-linear keyframes [u, value] */
function kf(u: number, pts: number[][]): number {
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++)
    if (u <= pts[i][0]) {
      const [a, va] = pts[i - 1], [b, vb] = pts[i];
      return va + ((vb - va) * (u - a)) / (b - a);
    }
  return pts[pts.length - 1][1];
}
const LID_R = [[0, 0], [0.62, 0], [0.7, -13], [0.78, -3], [0.86, -9], [0.94, 0], [1, 0]];
const LID_Y = [[0, 0], [0.62, 0], [0.7, -4], [0.78, 0], [0.86, -2], [0.94, 0], [1, 0]];
const SQ_X = [[0, 1], [0.62, 1], [0.7, 1.05], [0.8, 0.98], [0.9, 1], [1, 1]];
const SQ_Y = [[0, 1], [0.62, 1], [0.7, 0.95], [0.8, 1.03], [0.9, 1], [1, 1]];
const CR_Y = [[0, 0], [0.62, 0], [0.7, -16], [0.82, -2], [0.92, 0], [1, 0]];
const CR_R = [[0, 0], [0.62, 0], [0.7, 14], [0.82, -10], [0.92, 5], [1, 0]];
const GL_A = [[0, 0], [0.6, 0], [0.7, 1], [0.88, 0.5], [1, 0]];
const GL_S = [[0, 0.5], [0.6, 0.5], [0.7, 1.15], [0.88, 0.9], [1, 0.5]];
const SEAM_A = [[0, 0.2], [0.62, 0.2], [0.7, 1], [0.86, 0.8], [1, 0.2]];
const SEAM_X = [[0, 0.7], [0.62, 0.7], [0.7, 1.15], [0.86, 1], [1, 0.7]];
const SEAM_Y = [[0, 0.5], [0.62, 0.5], [0.7, 1.9], [0.86, 1.2], [1, 0.5]];
const LK_R = [[0, 0], [0.62, 0], [0.7, -18], [0.78, 13], [0.86, -8], [0.94, 4], [1, 0]];
const LK_Y = [[0, 0], [0.62, 0], [0.7, -5], [0.78, 0], [1, 0]];
const FLY_X = [[0, 0], [0.35, 34], [1, 78]];
const FLY_Y = [[0, 0], [0.35, -52], [1, 84]];
const FLY_R = [[0, 0], [0.35, 190], [1, 560]];
const HOP_Y = [[0, 0], [0.58, 0], [0.72, -40], [0.84, -8], [0.92, -3], [1, 0]];
const HOP_R = [[0, 0], [0.58, 0], [0.72, 200], [0.84, 340], [0.92, 360], [1, 360]];
const HOP_X = [[0, 1], [0.58, 1], [0.72, 0.25], [0.84, 1], [1, 1]];

type Parts = Record<"lid" | "box" | "front" | "crown" | "spark" | "heap" | "lks" | "lkb" | "lkh" | "coin" | "coinS" | "coinB" | "star", Part>;
let baked: { k: number; p: Parts } | null = null;
function parts(k: number): Parts {
  if (baked && baked.k === k) return baked.p;
  const p = bakeParts({
    lid: ["ch_lid", 132 * k], box: ["ch_box", 132 * k], front: ["ch_front", 132 * k], crown: ["ch_crown", 44 * k], spark: ["pc_spark", 150 * k],
    heap: ["ch_heap", 100 * k], lks: ["lk_shackle", 15 * k], lkb: ["lk_body", 22 * k], lkh: ["lk_hole", 9 * k],
    coin: ["fx_coin", 17 * k], coinS: ["fx_coin", 14 * k], coinB: ["st_coin", 15 * k], star: ["fx_star", 14 * k],
  });
  baked = { k, p };
  return p;
}

type PutFn = (part: Part, x: number, y: number, rot?: number, sx?: number, sy?: number, px?: number, py?: number, a?: number) => void;

export interface RigState {
  /** frantic loops (old .tense) */
  tense: boolean;
  /** padlock flight 0..1 (old .unlk, 0.8 s) */
  lock: number;
  /** the chest is open (old .open.born) */
  open: boolean;
  /** seconds since it opened */
  born: number;
}

export class ChestRig extends Container {
  readonly s: RigState = { tense: false, lock: 0, open: false, born: 0 };
  /** distance from the rig's centre to the bottom of the box, in stage px (the scene pivots on it) */
  readonly base: number;
  private k: number;
  private p: Parts;
  private norm = new Container();
  private add = new Container();
  private paint: Painter;
  private rays: Sprite;
  private column: Sprite;
  private seam: Sprite;
  private ruby: Sprite;

  constructor(size: number) {
    super({ label: "chestRig" });
    this.k = size / R.box;
    this.base = R.base * this.k;
    this.p = parts(this.k);
    this.paint = new Painter(this.norm, this.add);
    const k = this.k;
    this.rays = new Sprite(rays("chest-open", "gold4", 0.5, 8, 24, 256));
    this.rays.anchor.set(0.5);
    this.rays.blendMode = "add";
    this.rays.width = this.rays.height = R.rays.size * k;
    this.rays.y = R.rays.y * k;
    this.rays.alpha = 0;
    this.column = new Sprite(beam());
    this.column.anchor.set(0.5, 1);
    this.column.blendMode = "add";
    this.column.tint = palette.gold3;
    this.column.y = R.column.y * k;
    this.column.visible = false;
    this.seam = new Sprite(glow());
    this.seam.anchor.set(0.5);
    this.seam.blendMode = "add";
    this.seam.y = R.seam.y * k;
    this.ruby = new Sprite(glow());
    this.ruby.anchor.set(0.5);
    this.ruby.blendMode = "add";
    this.ruby.tint = palette.red5;
    this.ruby.position.set(0, R.ruby.y * k);
    this.addChild(this.rays, this.column, this.norm, this.add, this.seam, this.ruby);
  }

  update(dtMs: number, nowMs: number): void {
    const s = this.s, t = nowMs / 1000, K = this.k, c = this.paint;
    if (s.open) s.born += dtMs / 1000;
    const P = (part: Part, x: number, y: number, rot = 0, sx = 1, sy = sx, px = 0.5, py = 0.5, a = 1) => c.put(part, x * K, y * K, rot, sx, sy, px, py, a);
    c.begin();
    if (!s.open) this.closed(c, P, t);
    else this.opened(c, P, t);
    c.end();
  }

  private closed(c: Painter, P: PutFn, t: number): void {
    const s = this.s, p = this.p, K = this.k;
    const T = s.tense ? 0.45 : time.loop6, u = (t % T) / T;
    const ga = kf(u, GL_A);
    if (ga > 0.02) {
      c.glowOn(ga);
      P(p.spark, 0, -19.5, kf(u, [[0, 0], [0.7, 40 * D2R], [0.88, 70 * D2R], [1, 70 * D2R]]), kf(u, GL_S));
      c.glowOff();
    }
    const bx = kf(u, SQ_X), by = kf(u, SQ_Y);
    P(p.box, 0, 68, 0, bx, by, 0.5, 1);
    P(p.lid, -55.4, 6.6 + kf(u, LID_Y), kf(u, LID_R) * D2R, 1, 1, 0.08, 0.96);
    P(p.front, 0, 68, 0, bx, by, 0.5, 1);
    const cs = u > 0.62 && u < 0.9 ? kf(u, [[0.62, 1], [0.7, 1.12], [0.82, 1], [1, 1]]) : 1;
    P(p.crown, 0, -62 + kf(u, CR_Y), kf(u, CR_R) * D2R, cs, cs);
    const f = s.lock;
    if (f < 1) {
      c.save();
      const fly = f > 0;
      const lk = fly ? 0 : kf(u, LK_R) * D2R;
      c.translate((fly ? kf(f, FLY_X) : 0) * K, ((fly ? kf(f, FLY_Y) : kf(u, LK_Y)) - 3) * K);
      c.rotate(fly ? kf(f, FLY_R) * D2R : lk);
      if (fly) c.scale(kf(f, [[0, 1], [1, 0.6]]));
      const a = fly ? kf(f, [[0, 1], [0.35, 1], [1, 0]]) : 1;
      P(p.lks, 0, -15, 0, 1, 1, 0.5, 0, a);
      P(p.lkb, 0, -8, 0, 1, 1, 0.5, 0, a);
      P(p.lkh, 0, -1, 0, 1, 1, 0.5, 0, a);
      c.restore();
    }
    // seam light and the ruby's glow
    const sa = kf(u, SEAM_A);
    this.seam.alpha = sa;
    this.seam.width = R.closed.seam.w * K * kf(u, SEAM_X);
    this.seam.height = R.closed.seam.h * K * kf(u, SEAM_Y);
    this.ruby.visible = true;
    const rb = 0.5 - 0.5 * Math.cos((t / time.loop3) * TAU), RC = R.closed.ruby;
    this.ruby.alpha = RC.alpha + RC.amp * rb;
    this.ruby.width = this.ruby.height = RC.size * K * (RC.min + RC.range * rb);
  }

  private opened(c: Painter, P: PutFn, t: number): void {
    const s = this.s, p = this.p, b = s.born, K = this.k;
    this.rays.alpha = Math.min(1, b / R.open.raysFade) * R.open.raysAlpha;
    this.rays.rotation = (t / time.turn1 / 0.53) * TAU;
    this.column.visible = true;
    const gk = outBack(b / 0.4, 1.7), pulse = 0.5 - 0.5 * Math.cos((b / time.loop1) * TAU);
    const gl = b < 0.4 ? 1 : 0.75 + 0.25 * pulse;
    this.column.width = R.open.column.w * K * (0.5 + 0.5 * gk) * (b < 0.4 ? 1 : 0.94 + 0.11 * pulse);
    this.column.height = R.open.column.h * K * gk * (b < 0.4 ? 1 : 0.94 + 0.11 * pulse);
    this.column.alpha = gl * R.open.column.alpha;
    // lid thrown behind the box, swaying
    const lp = Math.min(1, b / 0.5), sw = 0.5 - 0.5 * Math.cos((t / time.loop4) * TAU);
    P(p.lid, 0, -45 + 54 * (1 - outBack(lp)), (-5 + 3 * sw) * D2R, 1, 0.9 + 0.04 * sw, 0.5, 1);
    P(p.box, 0, 68, 0, 1, 1, 0.5, 1);
    // heap
    if (b > 0.05) {
      const hu = outBack((b - 0.05) / 0.5), hb = b > 0.55 ? 0.5 - 0.5 * Math.cos(((b - 0.55) / time.loop3) * TAU) : 0;
      P(p.heap, 0, 46.7 + 46 * (1 - hu) - 4 * hb, 0, (0.5 + 0.5 * hu) * (1 + 0.04 * hb), (0.5 + 0.5 * hu) * (1 + 0.06 * hb), 0.5, 1);
    }
    // three clappers rise one after another, then drift
    [[-46, -58, -17, 0.38, 0.1], [44, -52, 15, 0.36, 0.18], [0, -84, -4, 0.46, 0.26]].forEach(([x, y, r, sc, d], i) => {
      const u = Math.min(1, Math.max(0, (b - d) / 0.5));
      if (u <= 0) return;
      const e = outBack(u);
      c.save();
      c.translate(x * K, (y + 64 * (1 - e) + (u >= 1 ? -5 * Math.sin(t * 1.6 + i * 2) : 0)) * K);
      c.rotate((r + (-40 * (1 - e)) + (u >= 1 ? 2 * Math.sin(t * 1.3 + i) : 0)) * D2R);
      c.scale((sc * K * (0.1 + 0.9 * e)) / 1.24);
      drawRig(c, "clapper", 99, 1, t + i * 1.7);
      c.restore();
    });
    // coins hop out of the heap, stars twinkle, sparks rise
    if (b > 0.6) {
      const coins: [number, number, Part, number][] = [[-30, 8, p.coin, 2.7], [-12, 14, p.coinS, 3.2], [10, 6, p.coinS, 3.7], [30, 12, p.coinB, 3.0]];
      for (const [x, y, part, per] of coins) {
        const u = ((b - 0.6) / per) % 1;
        P(part, x, y + kf(u, HOP_Y), kf(u, HOP_R) * D2R, kf(u, HOP_X), 1);
      }
      [[-40, -58, 0], [42, -66, 0.9]].forEach(([x, y, ph]) => {
        const q = 0.5 - 0.5 * Math.cos(((t + ph) / time.loop3) * TAU);
        P(p.star, x, y, (-10 + 20 * q) * D2R, 0.8 + 0.35 * q);
      });
      c.glowOn(1);
      [[-30, 2.4], [-12, 3.4], [6, 3.8], [22, 3.3], [38, 2.9]].forEach(([dx, per], i) => {
        const u = ((b - 0.6 + i * 0.5) / per) % 1;
        P(p.spark, dx, -10 - 116 * u, 160 * u * D2R, 0.1 + 0.28 * u, 0.1 + 0.28 * u, 0.5, 0.5, kf(u, [[0, 0], [0.18, 1], [1, 0]]));
      });
      c.glowOff();
    }
    P(p.front, 0, 68, 0, 1, 1, 0.5, 1);
    // the crown is tossed up, then drifts
    if (b < 0.8) {
      const u = b / 0.8, sc = kf(u, [[0, 1], [0.5, 1.2], [1, 1]]);
      P(p.crown, 0, -92 + kf(u, [[0, 46], [0.5, -46], [1, 0]]), kf(u, [[0, -4], [0.5, 200], [1, 355]]) * D2R, sc, sc);
    } else {
      const q = 0.5 - 0.5 * Math.cos(((b - 0.8) / time.loop4) * TAU);
      P(p.crown, 0, -92 - 7 * q, (-5 + 11 * q) * D2R);
    }
    const OS = R.open.seam, OR = R.open.ruby;
    this.seam.alpha = OS.alpha + OS.amp * pulse;
    this.seam.width = OS.w * K;
    this.seam.height = OS.h * K;
    this.ruby.visible = true;
    this.ruby.alpha = OR.alpha + OR.amp * pulse;
    this.ruby.width = this.ruby.height = OR.size * K * (OR.min + OR.range * pulse);
  }
}
