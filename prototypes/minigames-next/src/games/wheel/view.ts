// THE WHEEL, shared by the home screen, the game and the night room. Drawn in wheel units (sector glass to RS = 410)
// around the hub; whoever shows it places and scales `root`. Static parts are baked once (the sector disc is ONE texture,
// the rim with its unlit lamps is ONE texture); everything that lives is pooled sprites moved by time:
// beams and sheens over the glass, each prize rig and its number, the hub, the 30 lamps, the studs, the pointer.
// Draw order is grouped by blend mode so the whole wheel is about seven batches.
import { CanvasSource, Container, Sprite, Texture, Graphics } from "pixi.js";
import type { Prize } from "../../design/catalog";
import { rigOf, sectorColors, sectorArt, sectorLabel } from "../../design/catalog";
import { palette, quality as Q, rgba, hex } from "../../design/tokens";
import { fonts } from "../../design/fonts";
import { tex } from "../../core/assets";
import { current as quality } from "../../core/quality";
import { beam as beamTex, halo as haloTex, sheen as sheenTex, tensionBeam } from "../../fx/textures";
import { approach, clamp01, mod, outBack, smooth } from "../../fx/curves";
import { bakeDrawn, bakeParts, blit, Painter, type Part } from "../../ui/pixi/painter";
import { drawRig, rigParts } from "./rigs";
import { atlasPiece } from "../../ui/pixi/atlas";
import type { ArtName } from "../../design/art";
import { wheelLook } from "../../design/parts/wheel";

// A sector's light is a soft glow of its glass: a small copy in the shared atlas is enough, and then the big sector
// art never has to live on the GPU (it is only drawn into the disc once).
const lights = new Map<ArtName, Texture>();
function lightOf(name: ArtName): Texture {
  let t = lights.get(name);
  if (!t) {
    t = atlasPiece(96, 200, (c) => blit(c, name, 0, 0, 96, 200));
    lights.set(name, t);
  }
  return t;
}
import { BSTEP, geometry, HUBK, LAMPS, NUM_POP, POINTER_Y, RB, RO, RS, type Geo } from "./geometry";

export type WheelMode = "idle" | "spin" | "win";
/** Everything that moves the wheel. Tweens and the spin controller write it; update() reads it. */
export interface WheelState {
  theta: number; omega: number; z: number; ptr: number; ptrV: number; tremble: number; tense: number; blur: number;
  tickT: number; mode: WheelMode; spinning: boolean; win: number; glow: number; dim: number; pop: number; taken: boolean;
  lamps: "idle" | "spin" | "win" | "turbo"; chase: number; winT: number; flashAll: number; heat: number; contactSlow: boolean;
  /** turbo: extra speed from taps, tap energy 0..1 and its stage, speed lines, shake and punch of the whole wheel */
  boost: number; energy: number; stage: number; warp: number; shake: number; punch: number;
}
export const freshState = (): WheelState => ({
  theta: 0, omega: 0, z: 0, ptr: 0, ptrV: 0, tremble: 0, tense: 0, blur: 0, tickT: -9, mode: "idle", spinning: false, win: -1,
  glow: 0, dim: 0, pop: 0, taken: false, lamps: "idle", chase: 0, winT: 0, flashAll: 0, heat: 0, contactSlow: false,
  boost: 0, energy: 0, stage: 0, warp: 0, shake: 0, punch: 0,
});

const HUB_PARTS = {
  sun: ["hb_sun", 252], ring: ["hb_ring", 196], ruby: ["hb_ruby", 136], prong: ["hb_prong", 156],
  crown: ["pp_crown", 44], frame: ["pp_frame", 104], pruby: ["pp_ruby", 68], mount: ["pp_mount", 98], stud: ["hb_ruby", 30],
} as const;
type HubK = keyof typeof HUB_PARTS;
let HP: Record<HubK, Part> | null = null;
/** the night star wheel: a gold star in the hub instead of the ruby */
let HPN: Record<HubK, Part> | null = null;

export interface WheelOpts { night?: boolean; onTick?: (speed: number) => void }

export class WheelView {
  readonly root = new Container({ label: "wheel" });
  readonly S: WheelState = freshState();
  readonly g: Geo;
  private prizes: Prize[];
  private disc = new Sprite();
  private ghosts: Sprite[] = [];
  private lights = new Container({ label: "lights" });
  private sectorLight: Sprite[] = [];
  private sheens: Sprite[] = [];
  private beams: Sprite[] = [];
  private rigN = new Container({ label: "rigs" });
  private rigG = new Container({ label: "rigsGlow" });
  private rigP: Painter;
  private halo = new Sprite();
  private partsN = new Container({ label: "hub+pointer" });
  private partsG = new Container({ label: "hub+pointer glow" });
  private parts: Painter;
  private rim = new Sprite();
  private dimG = new Graphics();
  private bulbs: Sprite[] = [];
  private lv = new Float32Array(LAMPS);
  private glints: Sprite[] = [];
  private tbeam = new Sprite();
  private nums: (Part | null)[] = [];
  private lastIdx = 0;
  private twitchAt = 4;
  private opts: WheelOpts;
  private dimFor = -2;
  /** per-sector moment the idle beam last "called" its prize */

  constructor(prizes: Prize[], opts: WheelOpts = {}) {
    this.prizes = prizes;
    this.opts = opts;
    this.g = geometry(prizes.length);
    this.rigP = new Painter(this.rigN, this.rigG);
    this.parts = new Painter(this.partsN, this.partsG);
    this.build();
  }

  private build(): void {
    rigParts();
    type PartList = Record<HubK, [import("../../design/art").ArtName, number]>;
    if (this.opts.night) HPN ??= bakeParts({ ...HUB_PARTS, ruby: ["rb_star", 150] } as unknown as PartList);
    else HP ??= bakeParts(HUB_PARTS as unknown as PartList);
    const g = this.g;
    // the disc is drawn at 888 px and shown at ~370 CSS px: 1.3 covers a 3× screen (iPhone), 1 a 2× one
    const res = Q[quality()].artRes === 2 ? 1.3 : quality() === "lite" ? 0.8 : 1;
    // ---- the disc: red ground + all sectors at rest angles + a breath of constant light
    const half = g.flat ? Math.ceil(Math.hypot(RS, g.sw / 2)) + 1 : RS + 2;
    const discTex = bakeCanvas(half * 2, res, (c) => {
      c.translate(half, half);
      c.fillStyle = hex("red9");
      c.beginPath();
      c.arc(0, 0, RS - 3, 0, Math.PI * 2);
      c.fill();
      const cols = sectorColors(g.n);
      for (const pass of [0, 1]) {
        if (pass) {
          c.globalCompositeOperation = "lighter";
          c.globalAlpha = 0.04;
        }
        for (let i = 0; i < g.n; i++) {
          c.save();
          c.rotate(-i * g.step);
          if (!g.flat) {
            c.beginPath();
            c.moveTo(0, 0);
            c.arc(0, 0, RS + 1, -Math.PI / 2 - g.step / 2 - 0.012, -Math.PI / 2 + g.step / 2 + 0.012);
            c.closePath();
            c.clip();
          }
          blit(c, sectorArt[cols[i]], -g.sw / 2, -RS, g.sw, RS);
          c.restore();
        }
      }
    });
    this.disc.texture = discTex;
    this.disc.anchor.set(0.5);
    const ghostsN = quality() === "lite" ? 1 : quality() === "low" ? 2 : 3;
    for (let i = 0; i < ghostsN; i++) {
      const s = new Sprite(discTex);
      s.anchor.set(0.5);
      s.visible = false;
      this.ghosts.push(s);
    }
    // ---- lights over the glass (additive): beam-called glow per sector, sheens, idle beams
    const cols = sectorColors(g.n);
    for (let i = 0; i < g.n; i++) {
      const s = new Sprite(lightOf(sectorArt[cols[i]]));
      s.blendMode = "add";
      s.anchor.set(0.5, 1);
      s.width = g.sw;
      s.height = RS;
      s.rotation = -i * g.step;
      s.alpha = 0;
      this.sectorLight.push(s);
      const sh = new Sprite(sheenTex());
      sh.anchor.set(0.5);
      sh.blendMode = "add";
      sh.alpha = 0;
      this.sheens.push(sh);
    }
    this.lights.addChild(...this.sectorLight, ...this.sheens);
    for (const a of [0.3, 0.2]) {
      const b = new Sprite(beamTex());
      b.anchor.set(0.5, 1);
      b.blendMode = "add";
      b.width = g.wedgeW;
      b.height = RS;
      b.alpha = a;
      this.beams.push(b);
    }
    // ---- numbers (parts so each one can pop when its prize is called)
    const list: Record<string, { w: number; h: number; draw: (c: CanvasRenderingContext2D) => void }> = {};
    this.prizes.forEach((p) => {
      const l = sectorLabel(p);
      if (l) {
        const key = l.unitFirst ? l.unit + l.main : l.main + l.unit;
        if (!list[key]) list[key] = numberPiece(l, g);
      }
    });
    const numParts = bakeDrawn(list);
    this.nums = this.prizes.map((p) => {
      const l = sectorLabel(p);
      return l ? numParts[l.unitFirst ? l.unit + l.main : l.main + l.unit] : null;
    });
    // ---- hub halo (additive, below the hub parts)
    this.halo.texture = haloTex();
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.width = this.halo.height = wheelLook.view.haloSize;
    // ---- rim: shade ring + six segments + 30 unlit lamps, one texture
    const rh = RO + 34;
    // the rim is mostly gold rings and bulbs: a little less sharp than the glass is invisible and saves 3 MiB
    this.rim.texture = bakeCanvas(rh * 2, res * 0.875, (c) => {
      c.translate(rh, rh);
      const shade = c.createRadialGradient(0, 0, RO - 84, 0, 0, RO + 16);
      for (const [r, al] of [[RO - 84, 0], [RO - 62, 0.3], [RO - 48, 0.72], [RO - 2, 0.72], [RO + 2, 0.4], [RO + 16, 0]])
        shade.addColorStop((r - RO + 84) / 100, rgba("ink5", al));
      c.fillStyle = shade;
      c.beginPath();
      c.arc(0, 0, RO + 16, 0, Math.PI * 2);
      c.arc(0, 0, RO - 84, 0, Math.PI * 2, true);
      c.fill();
      for (let m = 0; m < 6; m++) {
        c.save();
        c.rotate((m * Math.PI) / 3);
        if (m % 2) c.scale(-1, 1);
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, RO + 30, -Math.PI / 2 - Math.PI / 6 - 0.002, -Math.PI / 2 + Math.PI / 6 + 0.002);
        c.clip();
        blit(c, "rim", -250, -RO, 500, 500 * (362 / 1500));
        c.restore();
      }
      for (let k = 0; k < LAMPS; k++) {
        const a = (k + 0.5) * BSTEP;
        blit(c, "bulb_off", RB * Math.sin(a) - 39, -RB * Math.cos(a) - 39, 78, 78);
      }
    });
    this.rim.anchor.set(0.5);
    // ---- lit lamps and glints (additive)
    for (let k = 0; k < LAMPS; k++) {
      const a = (k + 0.5) * BSTEP;
      const b = new Sprite(tex("bulb_on"));
      b.anchor.set(0.5);
      b.width = b.height = wheelLook.view.bulbSize;
      b.position.set(RB * Math.sin(a), -RB * Math.cos(a));
      b.blendMode = "add";
      this.bulbs.push(b);
    }
    for (let i = 0; i < 4 + LAMPS; i++) {
      const s = new Sprite(tex("fx_glint"));
      s.anchor.set(0.5);
      s.blendMode = "add";
      s.visible = false;
      this.glints.push(s);
    }
    this.tbeam.texture = tensionBeam();
    this.tbeam.blendMode = "add";
    this.tbeam.position.set(wheelLook.view.beam.x, wheelLook.view.beam.y);
    this.tbeam.width = wheelLook.view.beam.w;
    this.tbeam.height = wheelLook.view.beam.h;
    this.tbeam.alpha = 0;
    this.dimG.alpha = 0;

    // ---- assemble, grouped by blend mode
    const turn = new Container({ label: "turning" });
    turn.addChild(...this.ghosts, this.disc);
    const addA = new Container({ label: "add A" });
    addA.addChild(this.lights, ...this.beams);
    const addB = new Container({ label: "add B" });
    addB.addChild(this.rigG, this.halo);
    const norm = new Container({ label: "normal" });
    norm.addChild(this.dimG, this.rim, this.partsN);
    const addC = new Container({ label: "add C" });
    addC.addChild(...this.bulbs, this.partsG, ...this.glints, this.tbeam);
    this.root.addChild(turn, addA, this.rigN, addB, norm, addC);
  }

  /** Sector index under the pointer for an angle. */
  indexAt(theta = this.S.theta): number {
    return mod(Math.round(theta / this.g.step), this.g.n);
  }

  update(dt: number, t: number): void {
    const S = this.S, g = this.g;
    const dts = dt / 1000;
    const far = S.z < 0.98;
    const hubA = 1 - smooth(0.55, 0.95, S.z);
    const beat = Math.exp(-Math.max(0, t - S.tickT) * 9);

    // ---- ticks and pointer physics
    const idx = Math.floor(S.theta / g.step - 0.5);
    if (idx !== this.lastIdx) {
      const fast = Math.abs(S.omega) > 2.4;
      if (fast) S.ptr = -Math.min(0.5, 0.2 + Math.abs(S.omega) * 0.03) * Math.sign(idx - this.lastIdx);
      if (S.spinning) {
        S.tickT = t;
        this.opts.onTick?.(Math.min(1, Math.abs(S.omega) / 14));
      }
      this.lastIdx = idx;
    }
    if (S.tremble > 0) S.ptr = S.tremble + 0.035 * Math.sin(t * 75);
    else {
      const u = mod(S.theta / g.step - 0.5, 1);
      if (S.spinning && Math.abs(S.omega) < 2.4 && u < 0.14) S.ptr += ((u / 0.14) * 0.46 - S.ptr) * Math.min(1, dts * 40);
      else {
        const soft = Math.abs(S.omega) > 2.4 ? 17 : 8;
        S.ptrV += (-300 * S.ptr - soft * S.ptrV) * dts;
        S.ptr += S.ptrV * dts;
      }
      if (S.mode === "idle" && t > this.twitchAt) {
        S.ptrV = -5;
        this.twitchAt = t + 5 + Math.random() * 2;
      }
    }

    // ---- disc and its ghosts
    this.disc.rotation = S.theta;
    const gf = S.blur / 0.012, n = Math.min(this.ghosts.length, Math.ceil(gf));
    const gsp = 0.0084 * 2.2 * (Math.sign(S.omega) || 1);
    this.ghosts.forEach((s, i) => {
      s.visible = i < n;
      if (s.visible) {
        s.rotation = S.theta - gsp * (i + 1);
        s.alpha = Math.min(1, gf - i) * (0.45 / (i + 1));
      }
    });
    this.lights.rotation = S.theta;
    this.rigN.rotation = this.rigG.rotation = S.theta;

    // ---- per-sector light: idle beam calls, winner glow, tension under the pointer
    const beamA = [t * 0.42, t * 0.42 + Math.PI];
    const idle = far && !S.spinning;
    this.beams.forEach((b, i) => {
      b.visible = idle;
      b.rotation = beamA[i];
    });
    const under = this.indexAt();
    for (let i = 0; i < g.n; i++) {
      const ang = S.theta - i * g.step;
      let tau = 99;
      if (idle) for (const b of beamA) tau = Math.min(tau, mod(b - ang, Math.PI * 2) / 0.42);
      let l = idle ? 0.3 * Math.exp(-tau * 2.2) * Math.min(1, 12 * tau) : 0;
      if (S.win === i) l += S.glow * 0.45;
      if (S.tense > 0.01 && i === under) {
        const d = Math.abs(mod(S.theta / g.step - i + 0.5, g.n) - 0.5);
        l += 0.3 * S.tense * smooth(1, 0, d);
      }
      this.sectorLight[i].alpha = l;
      this.sectorLight[i].visible = l > 0.005;
      // sheen running outward
      const sh = this.sheens[i];
      const u = mod(t * (0.3 + i * 0.011) + i * 0.283, 1.6);
      if (u < 1 && !S.spinning) {
        const r = 110 + u * 262;
        sh.visible = true;
        sh.alpha = Math.sin(Math.PI * u) * 0.42;
        sh.position.set(r * Math.sin(-i * g.step), -r * Math.cos(-i * g.step));
        sh.rotation = -i * g.step;
        sh.width = wheelLook.view.shineW * r * g.wide;
        sh.height = wheelLook.view.shineH;
      } else sh.visible = false;
      this.callTau[i] = idle ? tau : S.win === i ? t - S.winT : 99;
    }
    // dimming of the losers after a landing
    if (S.dim > 0.005) {
      if (this.dimFor !== S.win) this.drawDim();
      this.dimG.visible = true;
      this.dimG.alpha = S.dim;
      this.dimG.rotation = S.theta;
    } else this.dimG.visible = false;

    // ---- prizes and numbers (painter over the turning containers)
    const P = this.rigP;
    P.begin();
    for (let i = 0; i < g.n; i++) {
      if (S.taken && S.win === i) continue;
      const tau = this.callTau[i];
      P.save();
      P.rotate(-i * g.step);
      const num = this.nums[i];
      const won = S.win === i ? S.pop : 0;
      if (num) {
        const tn = tau - 0.16;
        const nn = tn < 0 ? 0 : tn < 0.22 ? outBack(tn / 0.22) : Math.exp(-5 * (tn - 0.22));
        const pop = (tau < 9 ? nn : 0) * NUM_POP + won;
        P.put(num, 0, -g.numR - 4 * pop / NUM_POP * 0 - 4 * nn, (i % 2 ? 0.12 : -0.12) * nn, 1 + pop, 1 + pop);
      }
      const p = this.prizes[i];
      P.save();
      P.translate(0, -g.iconR + (p.kind === "empty" ? 20 : 0));
      P.scale(g.iconK * (1 + won));
      drawRig(P, rigOf(p), tau, 1, t + i * 0.7);
      P.restore();
      P.restore();
    }
    P.end();

    // ---- hub, studs, pointer
    const H = (this.opts.night ? HPN : HP)!, C = this.parts;
    C.begin();
    this.halo.visible = far && hubA > 0.01;
    this.halo.rotation = t * wheelLook.view.haloSpin;
    this.halo.alpha = wheelLook.view.haloAlpha * hubA;
    if (far && hubA > 0.01) {
      C.save();
      const k = (1 - 0.12 * (1 - hubA)) * HUBK;
      C.scale(k);
      C.alpha = hubA;
      const br = Math.sin(t * 2.2);
      C.put(H.sun, 0, 0, -S.theta * 0.5 + t * 0.22, 1 + 0.025 * br + 0.05 * beat);
      C.put(H.ring, 0, 0, S.theta, 1);
      const rr = S.theta * 0.2 + 0.1 * Math.sin(t * 0.9), rs = 1 + 0.03 * Math.sin(t * 2.2 + 1) + 0.08 * beat;
      C.put(H.ruby, 0, 0, rr, rs);
      C.put(H.prong, 0, 0, S.theta + Math.PI / 4, 1 + 0.02 * br - 0.03 * beat);
      C.glowOn(0.1 + 0.1 * Math.sin(t * 3.5) + 0.45 * beat);
      C.put(H.ruby, 0, 0, rr, rs);
      C.glowOff();
      C.alpha = 1;
      C.restore();
    }
    // studs between the lamps, a slow wave of flashes against them
    for (let k = 0; k < LAMPS; k++) {
      const an = k * BSTEP, sx = RB * Math.sin(an), sy = -RB * Math.cos(an);
      const lv = Math.pow(Math.max(0, Math.sin(t * 1.5 + an * 2)), 10);
      C.put(H.stud, sx, sy, an, 1 + 0.3 * lv);
      if (lv > 0.03) {
        C.glowOn(lv);
        C.put(H.stud, sx, sy, an, 1 + 0.3 * lv);
        C.glowOff();
      }
    }
    // pointer
    C.save();
    C.translate(0, POINTER_Y + (S.mode === "idle" ? 2.2 * Math.sin(t * 2.4) : 0));
    const pb = Math.exp(-Math.max(0, t - S.tickT) * 10);
    C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * pb, 0.07 * Math.sin(t * 1.7) - S.ptr * 0.5, 1 + 0.12 * pb, 1 + 0.12 * pb, 0.5, 0.9);
    C.save();
    C.rotate(S.ptr);
    C.put(H.frame, 0, -18, 0, 1, 1, 0.5, 0);
    const lag = S.ptr * 0.45 + 0.05 * Math.sin(t * 2.1), ps = 1 + 0.03 * Math.sin(t * 3) + 0.1 * pb;
    C.put(H.pruby, 0, 2, lag, ps, ps, 0.5, 0.22);
    C.glowOn(0.08 + 0.5 * pb);
    C.put(H.pruby, 0, 2, lag, ps, ps, 0.5, 0.22);
    C.glowOff();
    C.restore();
    C.put(H.mount, 0, -18, -S.ptr * 0.12, 1);
    C.restore();
    C.end();

    // ---- lamps
    this.lampLevels(dts, t);
    const lampsVisible = far || true;
    for (let k = 0; k < LAMPS; k++) {
      const b = this.bulbs[k];
      b.visible = lampsVisible && this.lv[k] > 0.01;
      b.alpha = Math.min(1, this.lv[k]);
    }
    // ---- glints: hub, pointer, three wandering on the rim, one per flashing stud
    let gi = 0;
    const glint = (x: number, y: number, size: number, a = 1) => {
      if (size <= 1 || gi >= this.glints.length) return;
      const s = this.glints[gi++];
      s.visible = true;
      s.position.set(x, y);
      s.width = s.height = size;
      s.alpha = a;
    };
    if (far && hubA > 0.01) glint(-28 * HUBK, -30 * HUBK, 60 * Math.pow(Math.max(0, Math.sin(t * 1.3)), 12), hubA);
    const py = POINTER_Y;
    glint(-14, py + 14, 54 * Math.pow(Math.max(0, Math.sin(t * 1.9)), 10));
    glint(16, py + 44, 30 * Math.pow(Math.max(0, Math.sin(t * 1.9 + 2)), 10));
    if (far) {
      const farA = 1 - smooth(0.8, 0.975, S.z);
      glint(-24, py - 28, 90 * Math.pow(Math.max(0, Math.sin(t * 1.4 + 1)), 10), farA);
      for (const [sp, off, sz] of [[0.55, 0, 74], [-0.38, 2.4, 56], [0.31, 4.4, 44]]) {
        const an = t * sp + off;
        glint(437 * Math.sin(an), -437 * Math.cos(an), sz * (0.55 + 0.45 * Math.sin(t * 3.1 + off)), farA);
      }
    }
    for (let k = 0; k < LAMPS; k++) {
      const an = k * BSTEP;
      const lv = Math.pow(Math.max(0, Math.sin(t * 1.5 + an * 2)), 10);
      if (lv > 0.03) glint(RB * Math.sin(an), -RB * Math.cos(an), 70 * lv);
    }
    for (; gi < this.glints.length; gi++) this.glints[gi].visible = false;
    // ---- tension beam under the pointer
    this.tbeam.visible = S.tense > 0.03;
    this.tbeam.alpha = wheelLook.view.beamAlpha * S.tense * (wheelLook.view.beamPulse[0] + wheelLook.view.beamPulse[1] * Math.sin(t * wheelLook.view.beamPulse[2]));
  }

  private callTau = new Float32Array(64);

  private lampLevels(dts: number, t: number): void {
    const S = this.S;
    if (S.flashAll > 0) {
      this.lv.fill(1);
      S.flashAll = 0;
    }
    S.chase += Math.max(2.5, Math.abs(S.omega) * 2.2) * dts;
    for (let k = 0; k < LAMPS; k++) {
      let to: number;
      if (S.lamps === "spin") {
        const near = Math.min(k, 29 - k) <= 1 ? 0.3 + 0.7 * Math.exp(-(t - S.tickT) * 4.5) : 0.03;
        to = (0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.cos(k * 2.0944 + S.chase), 3)) * (1 - S.tense) + S.tense * near;
      } else if (S.lamps === "win") {
        const w = t - S.winT;
        to = w < 1.3 ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(12 * w - 0.42 * k), 3) : 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(3.2 * t + (k * Math.PI) / 2), 2);
      } else if (S.lamps === "turbo") {
        to = 0.12 + 0.88 * Math.pow(0.5 + 0.5 * Math.cos(21 * t - 0.628 * k), 6);
      } else {
        const head = t * 8.5;
        const d1 = mod(head - k, 30), d2 = mod(head + 15 - k, 30);
        to = Math.min(1, 0.2 + 0.1 * Math.sin(1.3 * t + 0.42 * k) + Math.exp(-d1 / 3.2) + 0.8 * Math.exp(-d2 / 3.2));
      }
      this.lv[k] = approach(this.lv[k], to, 22, dts);
    }
  }

  private drawDim(): void {
    this.dimFor = this.S.win;
    const g = this.g, d = this.dimG;
    d.clear();
    for (let i = 0; i < g.n; i++) {
      if (i === this.S.win) continue;
      const a0 = -Math.PI / 2 - i * g.step - g.step / 2;
      d.moveTo(0, 0).arc(0, 0, RS, a0, a0 + g.step).lineTo(0, 0);
    }
    d.fill({ color: palette.ink6, alpha: wheelLook.view.dimAlpha });
  }

  /** The prize centre of sector i in wheel units (for effects that fly from it). */
  prizePoint(i: number): { x: number; y: number } {
    const a = this.S.theta - i * this.g.step;
    const r = this.g.iconR;
    return { x: r * Math.sin(a), y: -r * Math.cos(a) };
  }

  dispose(): void {
    this.root.destroy({ children: true });
    this.disc.texture.destroy(true);
    this.rim.texture.destroy(true);
  }
}

/** A canvas bake into its own texture (one source, used once). */
function bakeCanvas(size: number, res: number, paint: (c: CanvasRenderingContext2D) => void): Texture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.ceil(size * res);
  const c = cv.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.scale(res, res);
  paint(c);
  return new Texture({ source: new CanvasSource({ resource: cv, resolution: res, autoGenerateMipmaps: true }) });
}

/** The gold number of a sector (old wheel/labels.js recipe): unit small, digits big, fitted to the sector's width. */
function numberPiece(l: { main: string; unit: string; unitFirst: boolean }, g: Geo) {
  const font = (f: number) => `900 ${f}px ${fonts.display}, ${fonts.arabic}, sans-serif`;
  const cv = document.createElement("canvas").getContext("2d")!;
  const unitK = l.unit === "%" ? 0.62 : 0.64;
  const widthAt = (f: number) => {
    cv.font = font(f);
    const a = cv.measureText(l.main).width;
    cv.font = font(f * unitK);
    return a + (l.unit ? cv.measureText(l.unit).width + f * 0.04 : 0);
  };
  const room = (f: number) => (2 * ((g.numR - f * 0.52 - NUM_POP * f * 0.52) * Math.tan(g.step / 2) - g.numGap)) / (1 + NUM_POP);
  let F = 54 * Math.max(1, Math.min(1.2, g.wide));
  for (let i = 0; i < 12 && widthAt(F) * 0.86 > room(F); i++) F *= 0.97;
  const wOf = widthAt(F);
  const sx = clamp01(Math.max(0.86, Math.min(1, room(F) / wOf)));
  const pad = F * 0.3;
  const w = wOf * sx + pad * 2, h = F * 1.25 + pad;
  return {
    w, h,
    draw(c: CanvasRenderingContext2D) {
      const cap = 0.76 * F;
      const base = h / 2 + cap / 2;
      c.translate(pad, 0);
      c.scale(sx, 1);
      const runs: [string, number][] = l.unit ? (l.unitFirst ? [[l.unit, F * unitK], [l.main, F]] : [[l.main, F], [l.unit, F * unitK]]) : [[l.main, F]];
      const layer = (fn: (txt: string, x: number, f: number) => void) => {
        let x = 0;
        for (const [txt, f] of runs) {
          c.font = font(f);
          fn(txt, x, f);
          x += c.measureText(txt).width + F * 0.04;
        }
      };
      c.lineJoin = "round";
      c.save();
      c.shadowColor = rgba("ink5", 0.7);
      c.shadowBlur = 8;
      c.shadowOffsetY = 5;
      c.strokeStyle = hex("violet16");
      c.lineWidth = (12 * F) / 54;
      layer((s, x) => c.strokeText(s, x, base));
      c.restore();
      c.strokeStyle = hex("orange7");
      c.lineWidth = (5 * F) / 54;
      layer((s, x) => c.strokeText(s, x, base + 1.5));
      const gr = c.createLinearGradient(0, base - cap, 0, base);
      gr.addColorStop(0, hex("yellow2"));
      gr.addColorStop(0.5, hex("gold5"));
      gr.addColorStop(1, hex("gold9"));
      c.fillStyle = gr;
      layer((s, x) => c.fillText(s, x, base));
      const hl = c.createLinearGradient(0, base - cap, 0, base - cap * 0.45);
      hl.addColorStop(0, rgba("white", 0.7));
      hl.addColorStop(1, rgba("white", 0));
      c.save();
      c.globalCompositeOperation = "source-atop";
      c.fillStyle = hl;
      layer((s, x) => c.fillText(s, x, base));
      c.restore();
    },
  };
}
