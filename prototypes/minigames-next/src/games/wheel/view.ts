// THE WHEEL, shared by the home screen, the game and the night room. Drawn in wheel units (sector glass to RS = 410)
// around the hub; whoever shows it places and scales `root`. Static parts are baked once (the sector disc is ONE texture,
// the rim with its unlit lamps is ONE texture); everything that lives is pooled sprites moved by time:
// beams and sheens over the glass, each prize rig and its number, the hub, the 30 lamps, the studs, the pointer.
// Draw order is grouped by blend mode so the whole wheel is about seven batches.
import { Container, Sprite, Texture, Graphics } from "pixi.js";
import type { Prize } from "../../design/catalog";
import { rigOf, sectorColors, sectorArt, sectorLabel } from "../../design/catalog";
import { palette, quality as Q, rgba, hex, type ColorName } from "../../design/tokens";
import { fonts } from "../../design/fonts";
import { tex } from "../../core/assets";
import { current as quality } from "../../core/quality";
import { halo as haloTex, sheen as sheenTex, tensionBeam } from "../../fx/textures";
import { approach, mod, outBack, smooth } from "../../fx/curves";
import { bakeDrawn, bakeParts, blit, Painter, type Part } from "../../ui/pixi/painter";
import { drawRig, rigBox, starsFor } from "./rigs";
import { atlasPiece } from "../../ui/pixi/atlas";
import type { ArtName } from "../../design/art";
import { wheelLook } from "../../design/parts/wheel";
import { uiLook } from "../../design/parts/ui";
import { typeSet } from "../../design/type-set";
import { Pedestal } from "./pedestal";
const LK = wheelLook.draw;
/** the night wheel of the secret room: the same wheel (cells, numbers, prizes, light, motion) in its own rim, lamps,
 *  hub, pointer and stand (docs/ROOM-NIGHT.md, owner 2026-12-14: "точно такое же, как основное, просто визуал другой") */
const N = wheelLook.night;

// A sector's light is a soft glow of its glass: a small copy in the shared atlas is enough, and then the big sector
// art never has to live on the GPU (it is only drawn into the disc once).
const lights = new Map<ArtName, Texture>();
function lightOf(name: ArtName): Texture {
  let t = lights.get(name);
  if (!t) {
    t = atlasPiece(LK.if.k4, LK.if.k3, (c) => blit(c, name, 0, 0, LK.if.k2, LK.if.k1));
    lights.set(name, t);
  }
  return t;
}
/** The idle light: a cell's own silhouette (its glass, cut to its slice when the cells are not flat) filled with a soft
 *  gold-white light, bright in the middle and out toward the rim. One small atlas piece per geometry. */
const cellBeams = new Map<string, Texture>();
function cellBeam(g: Geo, art: ArtName, cut: boolean): Texture {
  const key = `${g.n}:${art}`;
  let t = cellBeams.get(key);
  if (t) return t;
  const B = wheelLook.view.cellBeam, w = g.sw, h = RS, k = B.res;
  // the slice's half width at the rim: the light's colour runs across that, not across the whole picture
  const hw = Math.min(w / 2, RS * Math.sin(Math.min(g.step / 2, Math.PI / 2)));
  t = atlasPiece(w * k, h * k, (c) => {
    c.scale(k, k);
    c.save();
    c.translate(w / 2, h);
    if (cut) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, RS, -Math.PI / 2 - g.step / 2, -Math.PI / 2 + g.step / 2);
      c.closePath();
      c.clip();
    }
    blit(c, art, -w / 2, -h, w, h);
    c.restore();
    c.globalCompositeOperation = "source-in";
    const x = c.createLinearGradient(w / 2 - hw, 0, w / 2 + hw, 0);
    for (const [o, col, a] of B.across) x.addColorStop(o, rgba(col, a));
    c.fillStyle = x;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = "destination-in";
    const v = c.createRadialGradient(w / 2, h, 0, w / 2, h, h);
    for (const [o, a] of B.along) v.addColorStop(o, rgba("black", a));
    c.fillStyle = v;
    c.fillRect(0, 0, w, h);
  });
  cellBeams.set(key, t);
  return t;
}
import { BSTEP, geometry, HUBK, LAMPS, NUM_POP, POINTER_Y, RB, RO, RS, type Geo } from "./geometry";
import { canvasSource } from "../../ui/pixi/canvasSource";

export type WheelMode = "idle" | "spin" | "win";
/** Everything that moves the wheel. Tweens and the spin controller write it; update() reads it. */
export interface WheelState {
  theta: number; omega: number; z: number; ptr: number; ptrV: number; tremble: number; tense: number; blur: number;
  tickT: number; mode: WheelMode; spinning: boolean; win: number; glow: number; pop: number; taken: boolean;
  lamps: "idle" | "spin" | "win" | "turbo"; chase: number; winT: number; flashAll: number; heat: number; contactSlow: boolean;
  /** turbo: extra speed from taps, tap energy 0..1 and its stage, speed lines, shake and punch of the whole wheel */
  boost: number; energy: number; stage: number; shake: number; punch: number;
  /** the camera's lunge at the press: the flash of light behind the wheel and at the screen's edges, 0..1 (spinLook.camera.accent) */
  lunge: number;
  /** turbo: how far the hub has come out in the place of the burst bar (old S.hubIn) */
  hubIn: number;
}
export const freshState = (): WheelState => ({
  theta: 0, omega: 0, z: 0, ptr: 0, ptrV: 0, tremble: 0, tense: 0, blur: 0, tickT: -LK.freshState.k1, mode: "idle", spinning: false, win: -1,
  glow: 0, pop: 0, taken: false, lamps: "idle", chase: 0, winT: 0, flashAll: 0, heat: 0, contactSlow: false,
  boost: 0, energy: 0, stage: 0, shake: 0, punch: 0, lunge: 0, hubIn: 0,
});

const HUB_PARTS = wheelLook.view.hubParts;
const PICK = wheelLook.view.pick;
type HubK = keyof typeof HUB_PARTS;
let HP: Record<HubK, Part> | null = null;
let HPN: Record<keyof typeof N.hubParts, Part> | null = null;

/** `pedestal`: the stand under the wheel, with how far it has risen (0 home … 1 game and room); left out = none */
/** The night cell's volume, drawn into the disc inside the cell's slice (the cell points up): wheelLook.night.volume. */
function nightVolume(c: CanvasRenderingContext2D, step: number): void {
  const V = N.volume;
  const ring = (stops: readonly (readonly [number, ColorName, number])[], op: GlobalCompositeOperation): void => {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, RS);
    for (const [at, col, a] of stops) g.addColorStop(at, rgba(col, a));
    c.globalCompositeOperation = op;
    c.fillStyle = g;
    c.fillRect(-RS, -RS, RS * 2, RS);
  };
  // the shadow round the hub and under the rim
  ring([[0, V.shade, V.hub.alpha], [V.hub.to, V.shade, 0], [V.rim.from, V.shade, 0], [1, V.shade, V.rim.alpha]], "source-over");
  // the shadow along both spokes
  const sw = RS * V.spoke.w;
  for (const side of [-1, 1]) {
    c.save();
    c.rotate((side * step) / 2);
    const g = c.createLinearGradient(0, 0, -side * sw, 0);
    g.addColorStop(0, rgba(V.shade, V.spoke.alpha));
    g.addColorStop(1, rgba(V.shade, 0));
    c.fillStyle = g;
    c.fillRect(side > 0 ? -sw : 0, -RS, sw, RS);
    c.restore();
  }
  // the gloss band over the upper glass, the light where the number stands
  ring([[0, V.gloss.color, 0], [V.gloss.from, V.gloss.color, 0], [V.gloss.peak, V.gloss.color, V.gloss.alpha], [V.gloss.to, V.gloss.color, 0], [1, V.gloss.color, 0]], "lighter");
  const gl = c.createRadialGradient(0, -RS * V.glow.at, 0, 0, -RS * V.glow.at, RS * V.glow.r);
  gl.addColorStop(0, rgba(V.glow.color, V.glow.alpha));
  gl.addColorStop(1, rgba(V.glow.color, 0));
  c.fillStyle = gl;
  c.fillRect(-RS, -RS, RS * 2, RS);
  c.globalCompositeOperation = "source-over";
}

export interface WheelOpts { night?: boolean; pedestal?: number; onTick?: (speed: number) => void }

export class WheelView {
  readonly root = new Container({ label: "wheel" });
  /** the rim's outer edge, wheel units (the night rim is wider) */
  readonly ro: number;
  readonly S: WheelState = freshState();
  /** the stand under the wheel (game and room); `ped.v` is how far it has risen */
  readonly stand: Pedestal | null;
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
  /** the won prize while it pops out of its cell: over the rim and the pointer (owner 2026-12-19: under them the stars
   *  of «100» hid behind the sapphire) */
  private wonN = new Container({ label: "won rig" });
  private wonG = new Container({ label: "won rig glow" });
  private wonP: Painter;
  private halo = new Sprite();
  private partsN = new Container({ label: "hub+pointer" });
  private partsG = new Container({ label: "hub+pointer glow" });
  private parts: Painter;
  private rim = new Sprite();
  private dimG = new Graphics();
  private bulbs: Sprite[] = [];
  private lv = new Float32Array(LAMPS);
  private glints: Sprite[] = [];
  /** night: the lamps' halos, and a constellation over each cell's glass */
  private halos: Sprite[] = [];
  private stars: Sprite[] = [];
  /** night pictures → wheel units (1 for the day wheel); the lamps' radius and where the first one sits */
  private u: number;
  /** the radius of the rim's lamp row, wheel units */
  readonly rb: number;
  private lampAt: number;
  private tbeam = new Sprite();
  private nums: (Part | null)[] = [];
  /** where each prize sits and how big it is drawn (all the same size, between the number and the rim) */
  private fit: PrizeFit[] = [];
  private lastIdx = 0;
  private lastTheta = 0;
  private twitchAt = 4;
  private opts: WheelOpts;
  private dimFor = -2;
  /** the press spring: the layers it scales, when it started (the frame clock) and how hard, and a press waiting for the next frame */
  private discLayers: Container[] = [];
  private pressAt = -1;
  private pressK = 0;
  private pressReq = 0;
  /** the hub's press spring this frame: a scene's own centre follows it */
  hubSpring = 1;
  /** the hub's own swell on top of its breath (the room's sapphire, the button there, pulses while the wheel waits) */
  hubPulse = 0;
  /** per-sector moment the idle beam last "called" its prize */

  constructor(prizes: Prize[], opts: WheelOpts = {}) {
    this.prizes = prizes;
    this.opts = opts;
    // nothing in the wheel listens (its grab and its hub's tap are pads of the scenes): a finger's move is not tested
    // against its hundreds of pictures (eventFeatures.globalMove tests the stage on every move)
    this.root.eventMode = "none";
    this.g = geometry(prizes.length);
    this.rigP = new Painter(this.rigN, this.rigG);
    this.wonP = new Painter(this.wonN, this.wonG);
    this.parts = new Painter(this.partsN, this.partsG);
    this.stand = opts.pedestal === undefined ? null : new Pedestal(opts.pedestal, !!opts.night);
    this.u = opts.night ? N.unit : 1;
    this.ro = opts.night ? N.rim.outer * N.unit : RO;
    this.rb = opts.night ? N.lamps.r * N.unit : RB;
    // the day lamps sit between the rim's studs, the night ones in the rim's sockets (one straight up)
    this.lampAt = opts.night ? 0 : 0.5;
    this.build();
  }

  private build(): void {
    const night = !!this.opts.night, u = this.u;
    if (night) HPN ??= bakeParts(N.hubParts as unknown as Record<keyof typeof N.hubParts, [ArtName, number]>);
    else HP ??= bakeParts(HUB_PARTS as unknown as Record<HubK, [ArtName, number]>);
    const g = this.g;
    const artOf = (slot: number): ArtName => (night ? N.sectors[slot] : sectorArt[slot]);
    // the night glass is narrower than its cell: it is always cut to the slice
    const cut = !g.flat || night;
    // the disc is drawn at 888 px and shown at ~370 CSS px: 1.3 covers a 3× screen (iPhone), 1 a 2× one
    const res = Q[quality()].artRes === 2 ? LK.build.k3 : quality() === "lite" ? LK.build.k2 : 1;
    // ---- the disc: red ground + all sectors at rest angles + a breath of constant light
    const half = g.flat ? Math.ceil(Math.hypot(RS, g.sw / 2)) + 1 : RS + 2;
    const discTex = bakeCanvas(half * 2, res, (c) => {
      c.translate(half, half);
      c.fillStyle = hex(night ? N.ground : "red9");
      c.beginPath();
      c.arc(0, 0, RS - 3, 0, Math.PI * 2);
      c.fill();
      const cols = sectorColors(g.n);
      for (const pass of [0, 1]) {
        if (pass) {
          c.globalCompositeOperation = "lighter";
          c.globalAlpha = LK.build.k4;
        }
        for (let i = 0; i < g.n; i++) {
          c.save();
          c.rotate(-i * g.step);
          if (cut) {
            c.beginPath();
            c.moveTo(0, 0);
            c.arc(0, 0, RS + 1, -Math.PI / 2 - g.step / 2 - LK.build.k6, -Math.PI / 2 + g.step / 2 + LK.build.k5);
            c.closePath();
            c.clip();
          }
          blit(c, artOf(cols[i]), -g.sw / 2, -RS, g.sw, RS);
          if (night && !pass) nightVolume(c, g.step);
          c.restore();
        }
      }
      if (night) {
        // the gold edges between the cells
        const D = N.divider;
        c.globalCompositeOperation = "source-over";
        c.globalAlpha = 1;
        for (let i = 0; i < g.n; i++) {
          c.save();
          c.rotate(-i * g.step + g.step / 2);
          blit(c, D.art, (-D.w / 2) * u, -D.to * u, D.w * u, (D.to - D.from) * u);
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
      const s = new Sprite(lightOf(artOf(cols[i])));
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
    if (night)
      for (let i = 0; i < g.n; i++) {
        const k = i % N.stars.art.length, [x, y] = N.stars.at[k], a = -i * g.step;
        const st = new Sprite(tex(N.stars.art[k]));
        st.anchor.set(0.5);
        st.blendMode = "add";
        st.scale.set((N.stars.w * u) / st.texture.width);
        st.position.set((x * Math.cos(a) - y * Math.sin(a)) * u, (x * Math.sin(a) + y * Math.cos(a)) * u);
        st.rotation = a;
        this.stars.push(st);
      }
    this.lights.addChild(...this.sectorLight, ...this.stars, ...this.sheens);
    for (const a of wheelLook.view.cellBeam.alpha) {
      const b = new Sprite(cellBeam(g, artOf(cols[0]), cut));
      b.anchor.set(0.5, 1);
      b.blendMode = "add";
      b.width = g.sw;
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
    // ---- prizes: measured, fitted to one size and one place (the tallest number sets the floor for all)
    const numH = Math.max(0, ...this.nums.map((n) => n?.h ?? 0));
    // the prizes keep inside the rim's inner edge (the night rim covers more of the glass than the day one)
    const edge = night ? N.rim.inner * u : RS;
    this.fit = this.prizes.map((p) => (starsFor(rigOf(p))?.fit ?? fitPrize)(rigBox(rigOf(p)), numH, g, edge, !sectorLabel(p)));
    // ---- hub halo (additive, below the hub parts)
    this.halo.texture = haloTex();
    this.halo.anchor.set(0.5);
    this.halo.blendMode = "add";
    this.halo.width = this.halo.height = wheelLook.view.haloSize;
    // ---- rim: shade ring + six segments + 30 unlit lamps, one texture
    const rh = RO + LK.build.k9;
    // the rim is mostly gold rings and bulbs: a little less sharp than the glass is invisible and saves 3 MiB
    this.rim.texture = night ? this.nightRim(res) : bakeCanvas(rh * 2, res * LK.build.k10, (c) => {
      c.translate(rh, rh);
      const shade = c.createRadialGradient(0, 0, RO - LK.build.k11, 0, 0, RO + LK.build.shadeReach);
      for (const [r, al] of [[RO - LK.build.k18, 0], [RO - LK.build.k17, LK.build.k16], [RO - LK.build.k15, LK.build.k14], [RO - LK.build.shadeRimHalf, LK.build.k13], [RO + LK.build.shadeRimHalf, LK.build.k12], [RO + LK.build.shadeReach, 0]])
        shade.addColorStop((r - RO + LK.build.k19) / 100, rgba("ink5", al));
      c.fillStyle = shade;
      c.beginPath();
      c.arc(0, 0, RO + LK.build.shadeReach, 0, Math.PI * 2);
      c.arc(0, 0, RO - LK.build.k20, 0, Math.PI * 2, true);
      c.fill();
      for (let m = 0; m < LK.build.k21; m++) {
        c.save();
        c.rotate((m * Math.PI) / 3);
        if (m % 2) c.scale(-1, 1);
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, RO + LK.build.k26, -Math.PI / 2 - Math.PI / LK.build.k25 - LK.build.k24, -Math.PI / 2 + Math.PI / LK.build.k23 + LK.build.k22);
        c.clip();
        blit(c, "rim", -LK.build.k31, -RO, LK.build.k30, LK.build.k29 * (LK.build.k28 / LK.build.k27));
        c.restore();
      }
      for (let k = 0; k < LAMPS; k++) {
        const a = (k + 0.5) * BSTEP;
        blit(c, "bulb_off", RB * Math.sin(a) - LK.build.k35, -RB * Math.cos(a) - LK.build.k34, LK.build.k33, LK.build.k32);
      }
    });
    this.rim.anchor.set(0.5);
    // ---- lit lamps and glints (additive)
    for (let k = 0; k < LAMPS; k++) {
      const a = (k + this.lampAt) * BSTEP;
      const b = new Sprite(tex(night ? N.lamps.on : "bulb_on"));
      b.anchor.set(0.5);
      b.width = b.height = night ? N.lamps.w * u : wheelLook.view.bulbSize;
      b.position.set(this.rb * Math.sin(a), -this.rb * Math.cos(a));
      b.blendMode = "add";
      this.bulbs.push(b);
      if (night) {
        const h = new Sprite(tex(N.lamps.halo.art));
        h.anchor.set(0.5);
        h.blendMode = "add";
        h.visible = false;
        this.halos.push(h);
      }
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
    addC.addChild(...this.bulbs, ...this.halos, this.partsG, ...this.glints, this.tbeam);
    if (this.stand) this.root.addChild(this.stand.root);
    this.root.addChild(turn, addA, this.rigN, addB, norm, addC, this.wonN, this.wonG);
    this.discLayers = [turn, addA, this.rigN, addB, this.dimG];
  }

  /** The night rim: the whole ring with its unlit lamps in the sockets, one texture (as the day rim). */
  private nightRim(res: number): Texture {
    const u = this.u, half = (N.rim.w * u) / 2 + 1;
    return bakeCanvas(half * 2, res * LK.build.k10, (c) => {
      c.translate(half, half);
      blit(c, N.rim.art, (-N.rim.w * u) / 2, (-N.rim.w * u) / 2, N.rim.w * u, N.rim.w * u);
      const w = N.lamps.w * u;
      for (let k = 0; k < LAMPS; k++) {
        const a = (k + this.lampAt) * BSTEP;
        blit(c, N.lamps.off, this.rb * Math.sin(a) - w / 2, -this.rb * Math.cos(a) - w / 2, w, w);
      }
    });
  }

  /** A press on the wheel (`k` its strength, 1 a full one): from the next frame the disc, the rim, the lamps and the hub
   *  give in, bounce past their size and settle, each a beat after the one before. Only scales: the throw and the spin
   *  are untouched. */
  press(k = 1): void {
    this.pressReq = Math.max(this.pressReq, k);
  }

  /** the scale of one layer of the press spring at time t */
  private spring(t: number, L: { amp: number; lag: number }): number {
    const P = wheelLook.view.press;
    const u = t - this.pressAt - L.lag;
    if (this.pressAt < 0 || u < 0 || u > P.still) return 1;
    return 1 - this.pressK * L.amp * Math.exp(-u / P.decay) * Math.sin(Math.PI * 2 * P.hz * u + P.phase);
  }

  /** Sector index under the pointer for an angle. */
  indexAt(theta = this.S.theta): number {
    return mod(Math.round(theta / this.g.step), this.g.n);
  }

  /** The sector the owner picked in practice (services/game.ts), lit until it is given back to chance; -1: none. */
  pick = -1;
  /** The sector under a point of the screen (null: off the glass; the scenes take the hub's tap first). Sector i stands at `theta - i * step` from
   *  the pointer, clockwise. */
  sectorAt(global: { x: number; y: number }): number | null {
    const p = this.root.toLocal(global);
    const r = Math.hypot(p.x, p.y);
    if (r > RS) return null;
    return mod(Math.round((this.S.theta - Math.atan2(p.x, -p.y)) / this.g.step), this.g.n);
  }

  update(dt: number, t: number): void {
    const S = this.S, g = this.g;
    // one step is at most 50 ms (old tick.js): a slow frame must not throw the pointer's spring out of its range
    const dts = Math.min(LK.update.maxDt, dt / 1000);
    const far = S.z < LK.update.k1;
    const hubA = 1 - smooth(LK.update.k3, LK.update.k2, S.z);
    const beat = Math.exp(-Math.max(0, t - S.tickT) * LK.update.k4);
    this.stand?.update(t, S.tickT, S.z);
    // ---- the press spring
    const PR = wheelLook.view.press;
    if (this.pressReq > 0) {
      this.pressAt = t;
      this.pressK = this.pressReq;
      this.pressReq = 0;
      S.flashAll = 1;
    }
    const sDisc = this.spring(t, PR.disc), sRim = this.spring(t, PR.rim), sLamp = this.spring(t, PR.lamps), sHub = this.spring(t, PR.hub);
    this.hubSpring = sHub;
    for (const c of this.discLayers) c.scale.set(sDisc);
    this.rim.scale.set(sRim);

    // ---- ticks and pointer physics
    const idx = Math.floor(S.theta / g.step - 0.5);
    if (idx !== this.lastIdx) {
      const fast = Math.abs(S.omega) > LK.update.k5;
      if (fast) {
        S.ptr = -Math.min(0.5, LK.update.k7 + Math.abs(S.omega) * LK.update.k6) * Math.sign(idx - this.lastIdx);
        S.ptrV = 0;
      }
      if (S.spinning) {
        S.tickT = t;
        this.opts.onTick?.(Math.min(1, Math.abs(S.omega) / LK.update.k8));
      }
      this.lastIdx = idx;
    }
    if (S.tremble > 0) S.ptr = S.tremble + LK.update.k10 * Math.sin(t * LK.update.k9);
    else {
      const u = mod(S.theta / g.step - 0.5, 1);
      // a peg pushes the pointer while the wheel turns forward slowly (old tick.js: the same in a spin and under the finger)
      const forward = S.theta > this.lastTheta;
      if (Math.abs(S.omega) <= LK.update.k15 && forward && u < LK.update.k14) {
        S.ptr += ((u / LK.update.k13) * LK.update.k12 - S.ptr) * Math.min(1, dts * LK.update.k11);
        S.ptrV = 0;
      } else {
        const soft = Math.abs(S.omega) > LK.update.k18 ? LK.update.k17 : LK.update.k16;
        S.ptrV += (-LK.update.k19 * S.ptr - soft * S.ptrV) * dts;
        S.ptr += S.ptrV * dts;
      }
      if (S.mode === "idle" && t > this.twitchAt) {
        S.ptrV = -LK.update.k20;
        this.twitchAt = t + LK.update.k21 + Math.random() * 2;
      }
    }
    this.lastTheta = S.theta;

    // ---- disc and its ghosts
    this.disc.rotation = S.theta;
    const gf = S.blur / LK.update.k22, n = Math.min(this.ghosts.length, Q[quality()].ghosts, Math.ceil(gf));
    const gsp = LK.update.k24 * LK.update.k23 * (Math.sign(S.omega) || 1);
    this.ghosts.forEach((s, i) => {
      s.visible = i < n;
      if (s.visible) {
        s.rotation = S.theta - gsp * (i + 1);
        s.alpha = Math.min(1, gf - i) * (LK.update.k25 / (i + 1));
      }
    });
    this.lights.rotation = S.theta;
    // night: the constellations twinkle, each on its own period; the dust also breathes
    const ST = N.stars;
    this.stars.forEach((st, i) => {
      const dust = i % ST.art.length === ST.art.length - 1;
      const per = (ST.period[0] + (ST.period[1] - ST.period[0]) * mod(i * ST.spread, 1)) / (dust ? ST.dust.faster : 1);
      const w = 0.5 + 0.5 * Math.sin((t / per) * Math.PI * 2 + i);
      st.alpha = ST.alpha[0] + (ST.alpha[1] - ST.alpha[0]) * w;
      if (dust) st.scale.set(((ST.w * this.u) / st.texture.width) * (1 + ST.dust.amp * (w * 2 - 1)));
    });
    this.rigN.rotation = this.rigG.rotation = this.wonN.rotation = this.wonG.rotation = S.theta;

    // ---- per-sector light: idle light calls, winner glow, tension under the pointer
    // the two idle lights hop cell to cell (half the wheel apart): glide for `slide` of a step, then rest on the cell
    const HOP = wheelLook.view.cellBeam.hop;
    const hop = [0, Math.floor(g.n / 2)].map((o) => {
      const p = t / HOP.period + o, f = p - Math.floor(p);
      return { p, at: Math.floor(p) + smooth(0, HOP.slide, f) };
    });
    const idle = far && !S.spinning;
    this.beams.forEach((b, i) => {
      b.visible = idle;
      b.rotation = S.theta + hop[i].at * g.step;
    });
    const under = this.indexAt();
    for (let i = 0; i < g.n; i++) {
      // the time since a light came to rest on this cell (cell i sits `n - i` steps on from the first cell)
      let tau: number = LK.update.k28;
      if (idle) for (const h of hop) tau = Math.min(tau, mod(h.p - HOP.slide - (mod(-i, g.n) - 1), g.n) * HOP.period);
      let l = idle ? LK.update.k32 * Math.exp(-tau * LK.update.k31) * Math.min(1, LK.update.k30 * tau) : 0;
      if (S.win === i) l += S.glow * LK.update.k33;
      if (this.pick === i && !S.spinning) l = Math.max(l, PICK.light + PICK.breathe * Math.sin(t * PICK.hz * Math.PI * 2));
      if (S.tense > LK.update.k34 && i === under) {
        const d = Math.abs(mod(S.theta / g.step - i + 0.5, g.n) - 0.5);
        l += LK.update.k35 * S.tense * smooth(1, 0, d);
      }
      this.sectorLight[i].alpha = l;
      this.sectorLight[i].visible = l > LK.update.k36;
      // sheen running outward
      const sh = this.sheens[i];
      const u = mod(t * (LK.update.k40 + i * LK.update.k39) + i * LK.update.k38, LK.update.k37);
      if (u < 1 && !S.spinning) {
        const r = LK.update.k42 + u * LK.update.k41;
        sh.visible = true;
        sh.alpha = Math.sin(Math.PI * u) * LK.update.k43;
        sh.position.set(r * Math.sin(-i * g.step), -r * Math.cos(-i * g.step));
        sh.rotation = -i * g.step;
        sh.width = wheelLook.view.shineW * r * g.wide;
        sh.height = wheelLook.view.shineH;
      } else sh.visible = false;
      // the won prize does not play its call (hops, spins) on landing: it only lifts, smoothly (owner 2026-12-19: «дёргается»)
      this.callTau[i] = idle ? tau : LK.update.k44;
    }
    // the owner's practice: all but the sector he picked are dimmed while the wheel waits. A landing dims nothing (owner
    // 2026-12-21: with the camera in, the losers' dark stood as two black wedges at the screen's sides for a second)
    const hole = this.pick >= 0 && !S.spinning ? this.pick : null;
    if (hole !== null) {
      if (this.dimFor !== hole) this.drawDim(hole);
      this.dimG.visible = true;
      this.dimG.alpha = PICK.dim;
      this.dimG.rotation = S.theta;
    } else this.dimG.visible = false;

    // ---- prizes and numbers (painter over the turning containers)
    const P0 = this.rigP, PW = this.wonP;
    P0.begin();
    PW.begin();
    for (let i = 0; i < g.n; i++) {
      if (S.taken && S.win === i) continue;
      const tau = this.callTau[i];
      const won = S.win === i ? S.pop : 0;
      const P = won > 0 ? PW : P0;
      P.save();
      P.rotate(-i * g.step);
      const num = this.nums[i];
      if (num) {
        const tn = tau - LK.update.k46;
        const nn = tn < 0 ? 0 : tn < LK.update.k50 ? outBack(tn / LK.update.k49) : Math.exp(-LK.update.k48 * (tn - LK.update.k47));
        const pop = (tau < LK.update.k51 ? nn : 0) * NUM_POP + won;
        P.put(num, 0, -g.numR - 4 * pop / NUM_POP * 0 - 4 * nn, (i % 2 ? LK.update.k53 : -LK.update.k52) * nn + numberTurn(S.theta - i * g.step), 1 + pop, 1 + pop);
      }
      const p = this.prizes[i], f = this.fit[i];
      P.save();
      P.translate(0, -f.c);
      P.scale(f.s * (1 + won));
      P.translate(-f.cx, -f.cy);
      drawRig(P, rigOf(p), tau, 1, t + i * LK.update.k55);
      P.restore();
      P.restore();
    }
    P0.end();
    PW.end();

    // ---- hub, studs, pointer
    const night = !!this.opts.night, u = this.u;
    const H = (night ? HPN : HP)!, C = this.parts;
    C.begin();
    this.halo.visible = far && hubA > LK.update.k56;
    this.halo.rotation = t * wheelLook.view.haloSpin;
    this.halo.alpha = wheelLook.view.haloAlpha * hubA;
    // the hub never leaves the wheel (owner 2026-12-16: «иногда изумруд по середине пропадает что на главной рулетке что в
    // секретной комнате»): it used to fade out as the camera came in and come back, smaller, a while after the turbo's
    // burst — between the two the wheel's centre stood bare
    const HI = wheelLook.view.hubIn, hubOn = true, shownA = 1;
    if (shownA > LK.update.k57) {
      C.save();
      // the hub is one piece of the wheel (owner 2026-12-14: the stone turned inside its claws, the spikes on their own):
      // sun, ring, claws and stone turn with the wheel and breathe together; the stone lives by its light only
      const br = Math.sin(t * LK.update.k59);
      const k = (1 - LK.update.k58 * (1 - shownA)) * HUBK * (hubOn ? HI.k0 : HI.k) * sHub * u * (1 + LK.update.k70 * br + LK.update.k69 * beat) * (1 + this.hubPulse);
      C.scale(k);
      C.alpha = shownA;
      const rr = S.theta, rs = 1;
      C.put(H.sun, 0, 0, S.theta, 1);
      C.put(H.ring, 0, 0, S.theta, 1);
      C.put(H.ruby, 0, 0, rr, rs);
      if (night)
        // one claw, four times around the stone, each turned to its angle (its open side to the centre)
        for (let j = 0; j < N.prong.count; j++) {
          const a = S.theta + Math.PI / 4 + (j * Math.PI * 2) / N.prong.count, r = N.prong.r;
          C.put(H.prong, r * Math.sin(a), -r * Math.cos(a), a, 1);
        }
      else C.put(H.prong, 0, 0, S.theta + Math.PI / 4, 1);
      C.glowOn(LK.update.k74 + LK.update.k73 * Math.sin(t * LK.update.k72) + LK.update.k71 * beat);
      C.put(H.ruby, 0, 0, rr, rs);
      C.glowOff();
      C.alpha = 1;
      C.restore();
    }
    // studs between the lamps, a slow wave of flashes against them (the night rim has sockets instead)
    if (!night)
      for (let k = 0; k < LAMPS; k++) {
        const an = k * BSTEP, sx = RB * sRim * Math.sin(an), sy = -RB * sRim * Math.cos(an);
        const lv = Math.pow(Math.max(0, Math.sin(t * LK.update.k75 + an * 2)), 10);
        C.put(HP!.stud, sx, sy, an, 1 + LK.update.k76 * lv);
        if (lv > LK.update.k77) {
          C.glowOn(lv);
          C.put(HP!.stud, sx, sy, an, 1 + LK.update.k78 * lv);
          C.glowOff();
        }
      }
    // pointer
    C.save();
    C.translate(0, (night ? N.pointerY * u : POINTER_Y) * sRim + (S.mode === "idle" ? LK.update.k80 * Math.sin(t * LK.update.k79) : 0));
    C.scale(u);
    const pb = Math.exp(-Math.max(0, t - S.tickT) * 10);
    C.put(H.crown, 0, -LK.update.k89 - LK.update.k88 * (0.5 + 0.5 * Math.sin(t * LK.update.k87 + 1)) - LK.update.k86 * pb, LK.update.k85 * Math.sin(t * LK.update.k84) - S.ptr * 0.5, 1 + LK.update.k83 * pb, 1 + LK.update.k82 * pb, 0.5, LK.update.k81);
    C.save();
    C.rotate(S.ptr);
    C.put(H.frame, 0, -LK.update.k90, 0, 1, 1, 0.5, 0);
    // the night sapphire fills its frame's window: it turns with the frame, never lagging out of it
    const lag = night ? 0 : S.ptr * LK.update.k95 + LK.update.k94 * Math.sin(t * LK.update.k93), ps = 1 + LK.update.k92 * Math.sin(t * 3) + LK.update.k91 * pb;
    const gy = night ? N.gem.y : N.gem.dayY;
    C.put(H.pruby, 0, gy, lag, ps, ps, 0.5, LK.update.k96);
    C.glowOn(LK.update.k97 + 0.5 * pb);
    C.put(H.pruby, 0, gy, lag, ps, ps, 0.5, LK.update.k98);
    C.glowOff();
    C.restore();
    C.put(H.mount, 0, -LK.update.k100, -S.ptr * LK.update.k99, 1);
    C.restore();
    C.end();

    // ---- lamps
    this.lampLevels(dts, t);
    const lampsVisible = far || true;
    for (let k = 0; k < LAMPS; k++) {
      const b = this.bulbs[k];
      const an = (k + this.lampAt) * BSTEP;
      // the night lamp behind the pointer gives no light: it shone through the sapphire
      const hidden = night && Math.abs(Math.atan2(Math.sin(an), Math.cos(an))) < N.lamps.underPointer;
      b.visible = lampsVisible && !hidden && this.lv[k] > LK.update.k101;
      b.alpha = Math.min(1, this.lv[k]);
      b.position.set(this.rb * sRim * Math.sin(an), -this.rb * sRim * Math.cos(an));
      b.width = b.height = (night ? N.lamps.w * u : wheelLook.view.bulbSize) * (sLamp + sRim - 1);
      // night: a soft halo in the upper half of the lamp's level (stronger and the rim goes white)
      const h = this.halos[k];
      if (h) {
        const a = Math.max(0, this.lv[k] - N.lamps.halo.from) * N.lamps.halo.k;
        h.visible = !hidden && a > LK.update.k101;
        h.alpha = a;
        h.position.copyFrom(b.position);
        h.width = h.height = N.lamps.halo.w * u * (sLamp + sRim - 1);
      }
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
    if (far && hubA > LK.update.k106) glint(-LK.update.k105 * HUBK, -LK.update.k104 * HUBK, 60 * Math.pow(Math.max(0, Math.sin(t * LK.update.k103)), LK.update.k102), hubA);
    const py = POINTER_Y;
    glint(-LK.update.k110, py + LK.update.k109, LK.update.k108 * Math.pow(Math.max(0, Math.sin(t * LK.update.k107)), 10));
    glint(16, py + LK.update.k113, LK.update.k112 * Math.pow(Math.max(0, Math.sin(t * LK.update.k111 + 2)), 10));
    if (far) {
      const farA = 1 - smooth(LK.update.k115, LK.update.k114, S.z);
      glint(-LK.update.k119, py - LK.update.k118, LK.update.k117 * Math.pow(Math.max(0, Math.sin(t * LK.update.k116 + 1)), 10), farA);
      for (const [sp, off, sz] of wheelLook.view.glints) {
        const an = t * sp + off;
        glint(LK.update.k124 * Math.sin(an), -LK.update.k123 * Math.cos(an), sz * (LK.update.k122 + LK.update.k121 * Math.sin(t * LK.update.k120 + off)), farA);
      }
    }
    if (!night)
      for (let k = 0; k < LAMPS; k++) {
        const an = k * BSTEP;
        const lv = Math.pow(Math.max(0, Math.sin(t * LK.update.k125 + an * 2)), 10);
        if (lv > LK.update.k127) glint(RB * Math.sin(an), -RB * Math.cos(an), LK.update.k126 * lv);
      }
    for (; gi < this.glints.length; gi++) this.glints[gi].visible = false;
    // ---- tension beam under the pointer
    this.tbeam.visible = S.tense > LK.update.k128;
    this.tbeam.alpha = wheelLook.view.beamAlpha * S.tense * (wheelLook.view.beamPulse[0] + wheelLook.view.beamPulse[1] * Math.sin(t * wheelLook.view.beamPulse[2]));
  }

  private callTau = new Float32Array(LK.update.k129);

  private lampLevels(dts: number, t: number): void {
    const S = this.S;
    if (S.flashAll > 0) {
      this.lv.fill(1);
      S.flashAll = 0;
    }
    S.chase += Math.max(LK.lampLevels.k2, Math.abs(S.omega) * LK.lampLevels.k1) * dts;
    for (let k = 0; k < LAMPS; k++) {
      let to: number;
      if (S.lamps === "spin") {
        const near = Math.min(k, LK.lampLevels.k7 - k) <= 1 ? LK.lampLevels.k6 + LK.lampLevels.k5 * Math.exp(-(t - S.tickT) * LK.lampLevels.k4) : LK.lampLevels.k3;
        to = (LK.lampLevels.k10 + LK.lampLevels.k9 * Math.pow(0.5 + 0.5 * Math.cos(k * LK.lampLevels.k8 + S.chase), 3)) * (1 - S.tense) + S.tense * near;
      } else if (S.lamps === "win") {
        const w = t - S.winT;
        to = w < LK.lampLevels.k18 ? LK.lampLevels.k17 + LK.lampLevels.k16 * Math.pow(0.5 + 0.5 * Math.cos(LK.lampLevels.k15 * w - LK.lampLevels.k14 * k), 3) : LK.lampLevels.k13 + LK.lampLevels.k12 * Math.pow(0.5 + 0.5 * Math.cos(LK.lampLevels.k11 * t + (k * Math.PI) / 2), 2);
      } else if (S.lamps === "turbo") {
        to = LK.lampLevels.k23 + LK.lampLevels.k22 * Math.pow(0.5 + 0.5 * Math.cos(LK.lampLevels.k21 * t - LK.lampLevels.k20 * k), LK.lampLevels.k19);
      } else {
        const head = t * LK.lampLevels.k24;
        const d1 = mod(head - k, LK.lampLevels.k27), d2 = mod(head + LK.lampLevels.k26 - k, LK.lampLevels.k25);
        to = Math.min(1, LK.lampLevels.k34 + LK.lampLevels.k33 * Math.sin(LK.lampLevels.k32 * t + LK.lampLevels.k31 * k) + Math.exp(-d1 / LK.lampLevels.k30) + LK.lampLevels.k29 * Math.exp(-d2 / LK.lampLevels.k28));
      }
      this.lv[k] = approach(this.lv[k], to, LK.lampLevels.k35, dts);
    }
  }

  private drawDim(hole: number): void {
    this.dimFor = hole;
    const g = this.g, d = this.dimG;
    d.clear();
    for (let i = 0; i < g.n; i++) {
      if (i === hole) continue;
      const a0 = -Math.PI / 2 - i * g.step - g.step / 2;
      d.moveTo(0, 0).arc(0, 0, RS, a0, a0 + g.step).lineTo(0, 0);
    }
    d.fill({ color: palette.ink6, alpha: wheelLook.view.dimAlpha });
  }

  /** The prize centre of sector i in wheel units (for effects that fly from it). */
  /** How cell `i` draws its prize now, in the wheel's own units: the rig's origin, its scale (rig units → wheel units, the
   *  landing's pop included) and its turn. The win window starts its hero exactly there. */
  prizeAt(i: number): { x: number; y: number; k: number; rot: number } {
    const a = this.S.theta - i * this.g.step, f = this.fit[i];
    const k = f.s * (1 + (this.S.win === i ? this.S.pop : 0));
    const px = -f.cx * k, py = -f.c - f.cy * k;
    // the turn within half a turn either way: the wheel's angle counts every turn it made, the hero must not unwind them
    const rot = a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
    return { x: px * Math.cos(a) - py * Math.sin(a), y: px * Math.sin(a) + py * Math.cos(a), k, rot };
  }

  prizePoint(i: number): { x: number; y: number } {
    const a = this.S.theta - i * this.g.step;
    const r = this.fit[i]?.c ?? this.g.iconR;
    return { x: r * Math.sin(a), y: -r * Math.cos(a) };
  }

  dispose(): void {
    this.root.destroy({ children: true, context: true });
    this.disc.texture.destroy(true);
    this.rim.texture.destroy(true);
  }
}

export interface PrizeFit { c: number; s: number; cx: number; cy: number }
/** One size for every prize: its longer side is `size` (× the sector's width share), never taller than the band between
 *  the numbers (at rest: a called number pops over it a moment) and the rim, never wider than the sector at its own inner edge; centred in that band (owner 2026-12-14). */
function fitPrize(b: { x: number; y: number; w: number; h: number }, numH: number, g: Geo, edge: number, bare = false): PrizeFit {
  const F = wheelLook.geometry.prize;
  // a prize without a number («пусто») stands in the middle of the whole place a number and its prize take
  const inner = bare ? g.numR - numH / 2 : g.numR + numH / 2 + F.gap, outer = edge - F.rim;
  const half = Math.tan(g.step / 2) * F.wide;
  let s = Math.min((F.size * g.iconK) / Math.max(b.w, b.h), (outer - inner) / b.h);
  const at = (k: number) => (inner + outer) / 2 - (b.h * k) / 2;
  // the sector narrows toward the hub: the prize's inner edge decides how wide it may be
  for (let i = 0; i < F.passes && b.w * s > 2 * at(s) * half; i++) s = (2 * at(s) * half) / b.w;
  return { c: (inner + outer) / 2, s, cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
}

/** A canvas bake into its own texture (one source, used once). */
function bakeCanvas(size: number, res: number, paint: (c: CanvasRenderingContext2D) => void): Texture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.ceil(size * res);
  const c = cv.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.scale(res, res);
  paint(c);
  return new Texture({ source: canvasSource(cv, res, { autoGenerateMipmaps: true }) });
}

/** How far a sector's number turns back from its sector's own angle, so no number is ever upside down: the number
 *  leans with its sector near the top, and comes upright towards the bottom (a smooth curve, no flip while spinning). */
const numberTurn = (alpha: number): number => {
  const a = Math.atan2(Math.sin(alpha), Math.cos(alpha));
  return a * Math.cos(a / 2) ** 2 - a;
};

/** The gold number of a sector: shares the game's gold lettering recipe (typeSet.num + uiLook.sticker) with no horizontal squashing. */
function numberPiece(l: { main: string; unit: string; unitFirst: boolean }, g: Geo) {
  const T = typeSet.num, S = uiLook.sticker, D = S.dressed, G = S.glyph, NP = LK.numberPiece;
  const font = (f: number) => `${T.weight} ${f}px ${fonts.display}, ${fonts.arabic}, sans-serif`;
  const cv = document.createElement("canvas").getContext("2d")!;
  const isPct = l.unit === "%";
  const unitK = isPct ? G.percentScale : G.timesScale;
  const unitLift = isPct ? G.percentLift : G.timesLift;
  const unitGap = isPct ? G.pctGap : G.timesGap;
  const widthAt = (f: number) => {
    cv.font = font(f);
    const a = cv.measureText(l.main).width;
    if (!l.unit) return a;
    cv.font = font(f * unitK);
    return a + cv.measureText(l.unit).width + f * unitGap;
  };
  const room = (f: number) => (2 * ((g.numR - f * NP.inset - NUM_POP * f * NP.inset) * Math.tan(g.step / 2) - g.numGap)) / (1 + NUM_POP);
  let F = NP.baseSize * Math.max(1, Math.min(NP.wideMax, g.wide));
  // smaller step by step until it fits without horizontal squashing
  const w0 = widthAt(F) / F;
  let i = 0;
  for (let next = F * NP.step; i + 1 < NP.maxSteps && w0 * next > room(next); i++) next = (F = next) * NP.step;
  let wOf = widthAt(F);
  for (; i < NP.maxSteps && wOf > room(F); i++) wOf = widthAt((F *= NP.step));
  const sw = Math.max(D.minSw / wheelLook.geometry.k0, F * D.sw);
  const depth = Math.max(1, Math.round(F * D.depth));
  const pad = F * NP.pad;
  const w = wOf + pad * 2, h = F * NP.height + pad;
  return {
    w, h,
    draw(c: CanvasRenderingContext2D) {
      const cap = S.fillTop * F;
      const base = h / 2 + cap / 2;
      c.translate(pad, 0);
      const runs: [string, number, number][] = l.unit
        ? l.unitFirst
          ? [[l.unit, F * unitK, -unitLift * F], [l.main, F, 0]]
          : [[l.main, F, 0], [l.unit, F * unitK, -unitLift * F]]
        : [[l.main, F, 0]];
      const layer = (fn: (txt: string, x: number, y: number, f: number) => void, dy = 0) => {
        let x = 0;
        for (const [txt, f, uy] of runs) {
          c.font = font(f);
          fn(txt, x, base + uy + dy, f);
          x += c.measureText(txt).width + F * unitGap;
        }
      };
      c.lineJoin = "round";
      c.save();
      const k = c.getTransform().d;
      c.strokeStyle = hex(T.under);
      c.fillStyle = hex(T.under);
      c.shadowColor = rgba("ink6", D.shadow.alpha);
      c.shadowBlur = F * D.shadow.blurK * k;
      c.shadowOffsetY = F * D.shadow.dyK * k;
      layer((s, x, y, f) => {
        c.lineWidth = (f / F) * sw;
        c.strokeText(s, x, y);
      }, depth);
      c.shadowColor = "transparent";
      for (let d = depth; d >= 1; d--) {
        layer((s, x, y, f) => {
          c.lineWidth = (f / F) * sw;
          c.strokeText(s, x, y);
          c.fillText(s, x, y);
        }, d);
      }
      c.strokeStyle = hex(T.stroke);
      layer((s, x, y, f) => {
        c.lineWidth = (f / F) * sw;
        c.strokeText(s, x, y);
      });
      const gr = c.createLinearGradient(0, base - F * S.fillTop, 0, base + F * S.fillBottom);
      T.fill.forEach((col, idx) => gr.addColorStop(idx / (T.fill.length - 1), hex(col)));
      c.fillStyle = gr;
      layer((s, x, y) => c.fillText(s, x, y));
      const gl = D.gloss;
      if (gl.alpha > 0) {
        const hl = c.createLinearGradient(0, base - F * S.fillTop, 0, base - F * gl.bottom);
        hl.addColorStop(0, rgba("white", gl.alpha));
        hl.addColorStop(1, rgba("white", 0));
        c.fillStyle = hl;
        layer((s, x, y) => c.fillText(s, x, y));
      }
      c.restore();
    },
  };
}
