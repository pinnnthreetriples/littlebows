// The chest rig (old RIG.chest, rigs.css + rig-chest.css): lid, box, front wall, crown, padlock, ruby glow, seam light
// for the closed (and frantic) state; light column, heap, three clappers, coins, stars, sparks for the open state.
// Drawn by a Painter in rig units (the rig box in chestLook.rig) scaled by K = size / box. Time based: update(dtMs, nowMs) each frame.
import { Container, Sprite, type TextureSource } from "pixi.js";
import { palette, time } from "../../design/tokens";
import { chestLook } from "../../design/parts/chest";
import { skipWhenClear } from "../../ui/pixi/clear";
import { bakeParts, Painter, type Part } from "../../ui/pixi/painter";
import { beam, glow, rays } from "../../fx/textures";
import { D2R, outBack, TAU } from "../../fx/curves";
import { baseRigParts, drawRig } from "../wheel/rigs";

const R = chestLook.rig;

const KEYS = R.keys, Z = R.size;

/** piecewise-linear keyframes [u, value] */
function kf(u: number, pts: readonly (readonly number[])[]): number {
  if (u <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++)
    if (u <= pts[i][0]) {
      const [a, va] = pts[i - 1], [b, vb] = pts[i];
      return va + ((vb - va) * (u - a)) / (b - a);
    }
  return pts[pts.length - 1][1];
}

type Parts = Record<"lid" | "box" | "front" | "crown" | "spark" | "heap" | "lks" | "lkb" | "lkh" | "coin" | "coinS" | "coinB" | "star", Part>;
/** baked once for each size: three chests of two sizes stand on one screen, and baked them anew each time they came */
const baked = new Map<number, Parts>();
function parts(k: number): Parts {
  const had = baked.get(k);
  if (had) return had;
  const p = bakeParts({
    lid: ["ch_lid", Z.lid * k], box: ["ch_box", Z.box * k], front: ["ch_front", Z.front * k], crown: ["ch_crown", Z.crown * k], spark: ["pc_spark", Z.spark * k],
    heap: ["ch_heap", Z.heap * k], lks: ["lk_shackle", Z.lks * k], lkb: ["lk_body", Z.lkb * k], lkh: ["lk_hole", Z.lkh * k],
    coin: ["fx_coin", Z.coin * k], coinS: ["fx_coin", Z.coinS * k], coinB: ["st_coin", Z.coinB * k], star: ["fx_star", Z.star * k],
  });
  baked.set(k, p);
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
  /** its lid thrown back only to look in: 0 shut, 1 open (it may swing a little past either end) */
  ajar: number;
  /** nothing else shows what is in it: a clapper looks out of the ajar chest */
  bare: boolean;
  /** shut, it keeps its lid down (its glint, crown stone and lock go on) */
  calm: boolean;
}

export class ChestRig extends Container {
  readonly s: RigState = { tense: false, lock: 0, open: false, born: 0, ajar: 0, bare: false, calm: false };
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

  /** `glint`: the closed chest's glint at this share of its size (the three chests stand close together); `over`:
   *  it twinkles there over the lid (rig units) instead of behind it, where a small one only peeked out cut off */
  constructor(size: number, private glint = 1, private over: { x: number; y: number } | null = null) {
    super({ label: "chestRig" });
    this.k = size / R.box;
    this.base = R.base * this.k;
    this.p = parts(this.k);
    this.paint = new Painter(this.norm, this.add);
    const k = this.k;
    this.rays = new Sprite(rays("chest-open", "gold4", 0.5, R.rays.on, R.rays.period, R.rays.texSize));
    this.rays.anchor.set(0.5);
    this.rays.blendMode = "add";
    this.rays.width = this.rays.height = R.rays.size * k;
    this.rays.y = R.rays.y * k;
    this.rays.alpha = 0;
    skipWhenClear(this.rays);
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

  /** The painter attaches these textures only as the lid, heap and clappers move. */
  collectSources(pictures: Set<TextureSource>): void {
    for (const part of Object.values(this.p)) pictures.add(part.tex.source);
    for (const part of baseRigParts("clapper")) pictures.add(part.tex.source);
  }

  /** closed, or open with its lid, heap, clappers and crown (the last of them) in their places: only its loops move */
  get settled(): boolean {
    return !this.s.open || this.s.born > R.open.crown.t;
  }

  update(dtMs: number, nowMs: number): void {
    const s = this.s, t = nowMs / 1000, K = this.k, c = this.paint;
    if (s.open) s.born += dtMs / 1000;
    const P = (part: Part, x: number, y: number, rot = 0, sx = 1, sy = sx, px = 0.5, py = 0.5, a = 1) => c.put(part, x * K, y * K, rot, sx, sy, px, py, a);
    c.begin();
    if (s.open) this.opened(c, P, t);
    else if (s.ajar > 0) this.looked(c, P, t);
    else this.closed(c, P, t);
    c.end();
  }

  /** the way between the shut chest and the open one, as far as `ajar` says: what it is bought with (clappers, coins, sparks) stays in */
  private looked(c: Painter, P: PutFn, t: number): void {
    const s = this.s, p = this.p, K = this.k, a = s.ajar, O = R.open, C = R.closed, A = R.ajar, LD = O.lid, H = O.heap, in01 = Math.min(1, a);
    const lid = () => P(p.lid, 0, LD.y + LD.drop * (1 - a), LD.rot * a * D2R, 1, 1 + (LD.sy - 1) * a, 0.5, 1);
    // it leaves the box's front first, then stands behind it
    if (a > A.behind) lid();
    P(p.box, 0, R.base, 0, 1, 1, 0.5, 1);
    // under a lid that is almost down there is nothing of it to see: it would hang out under the box
    if (a > A.heap) P(p.heap, 0, H.y + H.drop * (1 - a), 0, 0.5 + 0.5 * a, 0.5 + 0.5 * a, 0.5, 1);
    if (s.bare && a > A.heap) {
      const CL = O.clapper, [, y, turn, k] = O.clappers[O.clappers.length - 1];
      c.save();
      c.translate(0, (y + CL.rise * (1 - a) - CL.bob * Math.sin(t * CL.bobHz)) * K);
      c.rotate((turn + CL.sway * Math.sin(t * CL.swayHz)) * D2R);
      c.scale((k * K * (CL.scaleFrom + CL.scaleGrow * in01)) / CL.ref);
      drawRig(c, "clapper", CL.frozen, 1, t);
      c.restore();
    }
    if (a <= A.behind) lid();
    P(p.front, 0, R.base, 0, 1, 1, 0.5, 1);
    P(p.crown, 0, C.crownY + (O.crown.y - C.crownY) * a, O.crown.driftRot * a * D2R);
    const LK = C.lock, off = Math.max(0, 1 - a / A.lock);
    if (off > 0) {
      const y = LK.dy + A.lockDrop * (1 - off);
      P(p.lks, 0, y + LK.shackle, 0, 1, 1, 0.5, 0, off);
      P(p.lkb, 0, y + LK.body, 0, 1, 1, 0.5, 0, off);
      P(p.lkh, 0, y + LK.hole, 0, 1, 1, 0.5, 0, off);
    }
    const breath = 0.5 - 0.5 * Math.cos((t / time.loop3) * TAU), OS = O.seam, OR = O.ruby;
    this.column.visible = true;
    this.column.width = O.column.w * K * (0.5 + 0.5 * in01);
    this.column.height = O.column.h * K * Math.max(0, a);
    this.column.alpha = A.column * in01;
    this.seam.alpha = OS.alpha * in01 + OS.amp * breath * in01;
    this.seam.width = OS.w * K;
    this.seam.height = OS.h * K;
    this.ruby.visible = true;
    this.ruby.alpha = OR.alpha + OR.amp * breath;
    this.ruby.width = this.ruby.height = OR.size * K * (OR.min + OR.range * breath);
  }

  private closed(c: Painter, P: PutFn, t: number): void {
    const s = this.s, p = this.p, K = this.k, C = R.closed;
    const T = s.tense ? C.tense : time.loop6, u = (t % T) / T;
    this.column.visible = false;
    const ga = kf(u, KEYS.glA);
    const glint = (x: number, y: number) => {
      if (ga <= C.glint.min) return;
      c.glowOn(ga);
      P(p.spark, x, y, kf(u, KEYS.glSpin) * D2R, kf(u, KEYS.glS) * this.glint);
      c.glowOff();
    };
    if (!this.over) glint(0, C.glint.y);
    const bx = kf(u, KEYS.sqX), by = kf(u, KEYS.sqY);
    P(p.box, 0, R.base, 0, bx, by, 0.5, 1);
    // where a chest is looked into, a lid that lifts by itself would read as one he has opened
    const lifts = s.calm && !s.tense ? 0 : 1;
    P(p.lid, C.lid.x, C.lid.y + kf(u, KEYS.lidY) * lifts, kf(u, KEYS.lidR) * lifts * D2R, 1, 1, C.lid.px, C.lid.py);
    P(p.front, 0, R.base, 0, bx, by, 0.5, 1);
    const cs = u > C.crownPop.from && u < C.crownPop.to ? kf(u, KEYS.crownPop) : 1;
    P(p.crown, 0, C.crownY + kf(u, KEYS.crY) * lifts, kf(u, KEYS.crR) * lifts * D2R, cs, cs);
    const f = s.lock;
    if (f < 1) {
      const LK = C.lock;
      c.save();
      const fly = f > 0;
      const lk = fly ? 0 : kf(u, KEYS.lkR) * D2R;
      c.translate((fly ? kf(f, KEYS.flyX) : 0) * K, ((fly ? kf(f, KEYS.flyY) : kf(u, KEYS.lkY)) + LK.dy) * K);
      c.rotate(fly ? kf(f, KEYS.flyR) * D2R : lk);
      if (fly) c.scale(kf(f, KEYS.flyScale));
      const a = fly ? kf(f, KEYS.flyAlpha) : 1;
      P(p.lks, 0, LK.shackle, 0, 1, 1, 0.5, 0, a);
      P(p.lkb, 0, LK.body, 0, 1, 1, 0.5, 0, a);
      P(p.lkh, 0, LK.hole, 0, 1, 1, 0.5, 0, a);
      c.restore();
    }
    if (this.over) glint(this.over.x, this.over.y);
    // seam light and the ruby's glow
    const sa = kf(u, KEYS.seamA);
    this.seam.alpha = sa;
    this.seam.width = R.closed.seam.w * K * kf(u, KEYS.seamX);
    this.seam.height = R.closed.seam.h * K * kf(u, KEYS.seamY);
    this.ruby.visible = true;
    const rb = 0.5 - 0.5 * Math.cos((t / time.loop3) * TAU), RC = R.closed.ruby;
    this.ruby.alpha = RC.alpha + RC.amp * rb;
    this.ruby.width = this.ruby.height = RC.size * K * (RC.min + RC.range * rb);
  }

  private opened(c: Painter, P: PutFn, t: number): void {
    const s = this.s, p = this.p, b = s.born, K = this.k, O = R.open;
    this.rays.alpha = Math.min(1, b / O.raysFade) * O.raysAlpha;
    this.rays.rotation = (t / time.turn1 / O.raysTurnK) * TAU;
    this.column.visible = true;
    const gk = outBack(b / O.rise.t, O.rise.c), pulse = 0.5 - 0.5 * Math.cos((b / time.loop1) * TAU);
    const gl = b < O.rise.t ? 1 : O.pulse.base + O.pulse.amp * pulse;
    this.column.width = O.column.w * K * (0.5 + 0.5 * gk) * (b < O.rise.t ? 1 : O.colPulse.base + O.colPulse.amp * pulse);
    this.column.height = O.column.h * K * gk * (b < O.rise.t ? 1 : O.colPulse.base + O.colPulse.amp * pulse);
    this.column.alpha = gl * O.column.alpha;
    // lid thrown behind the box, swaying
    const LD = O.lid;
    // a chest he had looked into has its lid back and its heap up already
    const was = s.ajar > 0, lp = was ? 1 : Math.min(1, b / LD.t), sw = 0.5 - 0.5 * Math.cos((t / time.loop4) * TAU);
    P(p.lid, 0, LD.y + LD.drop * (1 - outBack(lp)), (LD.rot + LD.rotSw * sw) * D2R, 1, LD.sy + LD.syAmp * sw, 0.5, 1);
    P(p.box, 0, R.base, 0, 1, 1, 0.5, 1);
    // heap
    const H = O.heap;
    if (b > H.from) {
      const hu = was ? 1 : outBack((b - H.from) / H.grow), hb = b > H.bobFrom ? 0.5 - 0.5 * Math.cos(((b - H.bobFrom) / time.loop3) * TAU) : 0;
      P(p.heap, 0, H.y + H.drop * (1 - hu) - H.lift * hb, 0, (0.5 + 0.5 * hu) * (1 + H.squashX * hb), (0.5 + 0.5 * hu) * (1 + H.squashY * hb), 0.5, 1);
    }
    // three clappers rise one after another, then drift
    const CL = O.clapper;
    O.clappers.forEach(([x, y, r, sc, d], i) => {
      const u = Math.min(1, Math.max(0, (b - d) / CL.t));
      if (u <= 0) return;
      const e = outBack(u);
      c.save();
      c.translate(x * K, (y + CL.rise * (1 - e) + (u >= 1 ? -CL.bob * Math.sin(t * CL.bobHz + i * 2) : 0)) * K);
      c.rotate((r + (CL.spin * (1 - e)) + (u >= 1 ? CL.sway * Math.sin(t * CL.swayHz + i) : 0)) * D2R);
      c.scale((sc * K * (CL.scaleFrom + CL.scaleGrow * e)) / CL.ref);
      drawRig(c, "clapper", CL.frozen, 1, t + i * CL.phaseStep);
      c.restore();
    });
    // coins hop out of the heap, stars twinkle, sparks rise
    const IT = O.items;
    if (b > IT.from) {
      const coinParts = [p.coin, p.coinS, p.coinS, p.coinB];
      O.coins.forEach(([x, y, per], i) => {
        const u = ((b - IT.from) / per) % 1;
        P(coinParts[i], x, y + kf(u, KEYS.hopY), kf(u, KEYS.hopR) * D2R, kf(u, KEYS.hopX), 1);
      });
      const ST = IT.star;
      O.stars.forEach(([x, y, ph]) => {
        const q = 0.5 - 0.5 * Math.cos(((t + ph) / time.loop3) * TAU);
        P(p.star, x, y, (ST.rot + ST.rotSpan * q) * D2R, ST.s + ST.sGrow * q);
      });
      c.glowOn(1);
      const SP = IT.spark;
      O.sparks.forEach(([dx, per], i) => {
        const u = ((b - IT.from + i * SP.step) / per) % 1;
        P(p.spark, dx, SP.y - SP.rise * u, SP.spin * u * D2R, SP.s + SP.sGrow * u, SP.s + SP.sGrow * u, 0.5, 0.5, kf(u, KEYS.sparkAlpha));
      });
      c.glowOff();
    }
    P(p.front, 0, R.base, 0, 1, 1, 0.5, 1);
    // the crown is tossed up, then drifts
    const CR = O.crown;
    if (b < CR.t) {
      const u = b / CR.t, sc = kf(u, KEYS.crownToss);
      P(p.crown, 0, CR.y + kf(u, KEYS.crownY), kf(u, KEYS.crownSpin) * D2R, sc, sc);
    } else {
      const q = 0.5 - 0.5 * Math.cos(((b - CR.t) / time.loop4) * TAU);
      P(p.crown, 0, CR.y - CR.drift * q, (CR.driftRot + CR.driftSpan * q) * D2R);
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
