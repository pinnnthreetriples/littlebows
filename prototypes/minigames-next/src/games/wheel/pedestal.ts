// The stand under the wheel (old wheel/pedestal.js): base with its breathing glow, seven lamps with a running light,
// two coin heaps that bob on a tick, a coin that flips out of each heap and twinkles. Lives inside the wheel's root, in
// wheel units, so every camera move of the wheel carries it.
import { Container, Sprite } from "pixi.js";
import { pedestalLook as P } from "../../design/parts/pedestal";
import { wheelLook } from "../../design/parts/wheel";
import { pic } from "../../ui/pixi/kit";
import { clamp01, smooth } from "../../fx/curves";
import { RO } from "./geometry";

const LAYOUT = P.layout, MOTION = P.motion;
type Lamps = { count: number; x0: number; step: number; mid: number; y0: number; curve: number; k: number; centre: number; size: number };
const lampX = (L: Lamps, j: number): number => (L.x0 + j * L.step - L.mid) * L.k;
const lampY = (L: Lamps, j: number): number => -(L.y0 + L.curve * (j - L.centre) ** 2) * L.k;

interface Heap { box: Container; body: Sprite; coin: Sprite; glints: Sprite[]; spec: (typeof LAYOUT.heaps)[number] }

export class Pedestal {
  readonly root = new Container({ label: "pedestal" });
  /** 0 = not there (the home), 1 = risen */
  ped = { v: 1 };
  private base: Sprite;
  private breath: Sprite;
  private lampsOn: Sprite[] = [];
  private lampsBig: Sprite[] = [];
  private lampGlints: Sprite[] = [];
  private heaps: Heap[] = [];
  /** where the base's foot stands (wheel units below the hub) */
  private foot: number;
  /** the lamps' places (the night stand's in its picture's pixels) and their scale to wheel units */
  private L: Lamps;
  private lu: number;

  /** `night`: the secret room's stand (its own base with the lamps drawn in, its heaps and coin) */
  constructor(ped: number, night = false) {
    this.ped.v = ped;
    // not drawn until risen: one frame of it on the home would put the whole wheel atlas on the GPU (14 MiB)
    this.root.visible = ped > MOTION.leave.minPed;
    const NL = LAYOUT.night, u = wheelLook.night.unit;
    const base = night ? NL.base : "st_base", baseW = night ? NL.baseW * u : LAYOUT.baseW;
    this.foot = night ? NL.foot * u : RO + LAYOUT.footBelowRim;
    this.base = pic(base, baseW, 0.5, 1);
    this.breath = pic(base, baseW, 0.5, 1);
    this.breath.blendMode = "add";
    this.root.addChild(this.base);
    // the night base has its lamps drawn in (no unlit bulbs over them); the running light is the same
    const L = (this.L = night ? NL.lamps : LAYOUT.lamps);
    this.lu = night ? u : 1;
    const on = night ? NL.lamps.art : "bulb_on", size = L.size * this.lu;
    const lamps = L.count;
    if (!night)
      for (let j = 0; j < lamps; j++) {
        const off = pic("bulb_off", size);
        off.label = "lampOff";
        this.root.addChild(off);
        off.position.set(lampX(L, j), lampY(L, j));
      }
    this.root.addChild(this.breath);
    for (let j = 0; j < lamps; j++) {
      const a = pic(on, size), b = pic(on, size), g = pic("fx_glint", MOTION.lampGlow.glint * (size / LAYOUT.lamps.size));
      for (const s of [a, b, g]) {
        s.blendMode = "add";
        s.position.set(lampX(L, j) * this.lu, lampY(L, j) * this.lu);
        this.root.addChild(s);
      }
      this.lampsOn.push(a);
      this.lampsBig.push(b);
      this.lampGlints.push(g);
    }
    LAYOUT.heaps.forEach((spec, i) => {
      const art = night ? NL.heaps[i] : spec.art;
      const box = new Container({ label: art });
      const body = pic(art, spec.w, 0.5, 1);
      const coin = pic(night ? NL.coin : "st_coin", LAYOUT.coinW);
      const glints = MOTION.glints.map(() => {
        const g = pic("fx_glint", MOTION.glint.size);
        g.blendMode = "add";
        return g;
      });
      box.addChild(body);
      this.root.addChild(coin, box, ...glints);
      this.heaps.push({ box, body, coin, glints, spec });
    });
  }

  /** The foot is under the window's edge: the heaps at it, cut in half, looked like litter there. They and what flies out of them are not drawn. */
  set cut(on: boolean) {
    for (const h of this.heaps) for (const c of [h.box, h.coin, ...h.glints]) c.renderable = !on;
  }

  /** `t` seconds, `tickT` the wheel's last tick, `z` the camera move (0 out … 1 in). */
  update(t: number, tickT: number, z: number): void {
    const ped = this.ped.v;
    const hide = z >= MOTION.leave.hideAt || ped <= MOTION.leave.minPed;
    this.root.visible = !hide;
    if (hide) return;
    this.root.alpha = (1 - smooth(MOTION.leave.from, MOTION.leave.to, z)) * Math.min(1, ped * MOTION.leave.pedGain);
    const zc = clamp01(z);
    const beat = Math.exp(-Math.max(0, t - tickT) * MOTION.beatDecay);
    const by = this.foot + LAYOUT.sink * zc * zc + (1 - ped) * LAYOUT.rise;
    this.base.y = this.breath.y = by;
    this.breath.alpha = MOTION.breath.base + MOTION.breath.amp * Math.sin(t * MOTION.breath.speed) + MOTION.breath.tick * beat;
    const R = MOTION.run, LG = MOTION.lampGlow;
    const head = R.span * (1 - Math.abs(((t * R.speed) % 2) - 1));
    for (let j = 0; j < this.lampsOn.length; j++) {
      const run = Math.exp((-(j - head) * (j - head)) / R.width);
      const lv = Math.min(1, R.floor + R.gain * run + R.tick * beat);
      const y = by + lampY(this.L, j) * this.lu;
      this.lampsOn[j].y = this.lampsBig[j].y = this.lampGlints[j].y = y;
      this.lampsOn[j].alpha = lv;
      this.lampsBig[j].alpha = lv;
      // the night's lamps are smaller: their glow too, in the same share
      const ls = (this.L.size * this.lu) / LAYOUT.lamps.size;
      this.lampsBig[j].scale.set((LG.outer * ls * lv) / this.lampsBig[j].texture.width);
      const g = LG.glint * ls * (lv - LG.glintFrom);
      this.lampGlints[j].visible = lv > LG.glintOn;
      if (this.lampGlints[j].visible) {
        this.lampGlints[j].scale.set(g / this.lampGlints[j].texture.width);
        this.lampGlints[j].alpha = Math.min(1, (lv - LG.glintFrom) * LG.glintGain);
      }
    }
    const C = MOTION.coin;
    for (const h of this.heaps) {
      const { spec } = h;
      const hy = by + LAYOUT.heapDrop;
      const bob = MOTION.bob.amp * Math.sin(t * MOTION.bob.speed + spec.phase) + MOTION.bob.tick * beat;
      h.box.position.set(spec.x, hy);
      h.box.scale.set(MOTION.bob.rest + bob, MOTION.bob.rest - bob);
      const u = ((t * C.speed + spec.phase * C.phaseK) % 1) / C.len;
      h.coin.visible = u < 1;
      if (u < 1) {
        h.coin.position.set(spec.x + spec.dir * (C.startX + C.reachX * u), hy - spec.w * C.lift - C.rise * u + C.fall * u * u);
        h.coin.rotation = u * C.turns * spec.dir;
        const w = LAYOUT.coinW / h.coin.texture.width;
        h.coin.scale.set(w, w * (Math.abs(Math.cos(u * C.flip)) * C.flipRange + C.flipMin));
      }
      const hh = h.body.height;
      MOTION.glints.forEach((gl, i) => {
        const s = h.glints[i];
        const size = MOTION.glint.size * Math.pow(Math.max(0, Math.sin(t * MOTION.glint.speed + gl.phase + spec.phase)), MOTION.glint.power);
        s.visible = size > MOTION.glint.min;
        if (!s.visible) return;
        s.position.set(spec.x + gl.x * spec.w, hy - gl.y * hh);
        s.scale.set(size / s.texture.width);
      });
    }
  }
}
