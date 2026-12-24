// One gear of «Лови шестерёнки», made of its pieces: four quarters of a toothed rim with a thickness, the enamel ring, the honey stone in its collar, four
// screws on the joints; the crowned ones have a ring of diamonds and a crown. `open` says how far it has come apart: the enamel comes first, then the
// rim, the screws are the last to go in and the first to go out. The rim and the stone turn against each other, the whole sways about an axis of its own.
// The glow and the tail lie under all the gears, the gleam and the ring that says «tap me» over them. A frame only turns what is made.
import { Container, type Sprite } from "pixi.js";
import { gearsLook } from "../../../design/parts/reelsGears";
import { bell, clamp01, lerp, mixTint, outCubic, outQuad, smooth, TAU } from "../../../fx/curves";
import { spr } from "../parts";

const G = gearsLook.gear, H = G.halo, T = G.tail, C = G.call, L = G.light, R = G.rim, Q = G.royal, P = G.parts, B = gearsLook.take.apart, FOUR = 4;

/** how a piece flies: how fast, how far off its own way, how it turns, how much sooner it is home */
interface Law { v: number; off: number; turn: number; soon: number }
/** a piece: its picture, the way it flies out (rad from the top of the wheel), how far its middle is from the wheel's */
interface Piece { s: Sprite; way: number; r: number; law: Law }
const LAWS: readonly Law[] = P.laws;

export class Cog {
  /** the wheel itself (`wheel` turns in it, so that an edge can press it from its own side); what shines under it; what shines over it */
  readonly box = new Container({ label: "gear" });
  private readonly wheel = new Container({ label: "gearWheel" });
  readonly under = new Container({ label: "gearGlow" });
  readonly over = new Container({ label: "gearGleam" });
  private readonly halo: Sprite;
  private readonly tail: Sprite;
  /** through its depth: the dark outline, the side, the face, the stone that stands out of it */
  private readonly flats: Container[] = [];
  private readonly rims: Piece[][] = [];
  private readonly enamel: Piece[];
  private readonly screws: Piece[];
  private readonly crown: Sprite | null = null;
  private readonly hub = spr("rl_pt_hub");
  private readonly gleam = spr("rl_wd_gear");
  private readonly shine = new Container({ label: "gleamFlat" });
  private readonly call = spr("rl_bw_hoop");
  private spin = 0;
  private readonly way: number;
  private readonly hz: number;
  readonly royal: boolean;
  /** its own share of the working size: no two are quite alike */
  readonly own: number;
  constructor(private readonly i: number) {
    const royal = (this.royal = i % G.royalEvery === G.royalEvery - 1);
    this.way = i % 2 ? 1 : -1;
    this.hz = lerp(G.tiltHz[0], G.tiltHz[1], (i * 0.618) % 1); // not-look: spread evenly over the range
    this.own = G.k * G.sizes[i % G.sizes.length];
    this.halo = spr("rl_glow");
    this.halo.tint = H.tints[royal ? 1 : 0];
    this.tail = spr("rl_fm_streak");
    this.tail.anchor.x = T.ax;
    this.under.addChild(this.halo, this.tail);
    for (let j = 0; j <= R.n; j++) {
      const flat = new Container(), face = j === R.n, set: Piece[] = [];
      for (let q = 0; q < FOUR; q++) {
        const s = spr(face ? "rl_pt_rim" : "rl_pt_side");
        if (!face) s.tint = j ? mixTint(R.dark, R.tint, j / R.n) : R.ink;
        flat.addChild(s);
        set.push({ s, way: (q / FOUR) * TAU, r: face ? P.rim : P.side, law: LAWS[q] });
      }
      this.rims.push(set);
      this.flats.push(flat);
      this.wheel.addChild(flat);
    }
    const face = this.flats[R.n], top = new Container();
    this.enamel = royal ? [{ s: spr("rl_pt_ring1"), way: 0, r: 0, law: LAWS[0] }] : [0, 1].map((h) => ({ s: spr("rl_pt_band"), way: h * Math.PI, r: P.band, law: LAWS[h * 3] }));
    this.screws = Array.from({ length: FOUR }, (_, q) => ({ s: spr("rl_pt_screw"), way: ((q + 0.5) / FOUR) * TAU, r: P.screw.r, law: LAWS[FOUR - 1 - q] }));
    // the enamel is under the rim: the rim's edge holds it
    for (const o of this.enamel) face.addChildAt(o.s, 0);
    for (const o of this.screws) face.addChild(o.s);
    if (royal) face.addChildAt((this.crown = spr("rl_pt_crown")), 0);
    top.addChild(this.hub);
    this.flats.push(top);
    this.wheel.addChild(top);
    this.box.addChild(this.wheel);
    this.gleam.scale.set(G.d / this.gleam.texture.orig.width);
    this.shine.addChild(this.gleam);
    this.over.addChild(this.shine, this.call);
    for (const s of [this.halo, this.tail, this.gleam, this.call]) s.blendMode = "add";
    this.box.cursor = "pointer";
    this.hide();
  }
  hide(): void {
    this.box.visible = this.under.visible = this.over.visible = false;
  }
  /** `x`, `y`: where; `k`: how big; `near`: 0 deep in the dial, 1 out of it; `vx`, `vy`: how fast it goes; `spin`: how it turns, rad a s; `t`: s since it was thrown; `open`: 0 whole, 1 in pieces; `asks`: it calls the finger; `px`, `py`: how much an edge presses it from the side, from above or below */
  pose(x: number, y: number, k: number, near: number, vx: number, vy: number, spin: number, t: number, dt: number, open: number, asks: boolean, px = 0, py = 0): void {
    const { box, wheel, under, over, i } = this;
    this.spin += dt * spin;
    const tilt = G.tilt * Math.sin(t * this.hz * 2 + i), axis = i + t * G.axisHz * this.way, c = Math.cos(tilt), s = Math.sin(tilt), out = c < 0 ? -s : s, flat = Math.abs(c) < G.flat ? (c < 0 ? -G.flat : G.flat) : c;
    const beat = asks ? ((t + i * 0.37) % C.every) / C.s : 1, size = k * (1 + (asks ? C.swell * bell(beat * 2) : 0)); // not-look: they do not all call at once
    // how much the face looks at the lamp, up on the left: -1 to 1
    const lit = out * (Math.cos(axis) * L.x + Math.sin(axis) * L.y), turn = this.spin - axis;
    box.visible = under.visible = over.visible = true;
    box.position.set(x, y);
    over.position.set(x, y);
    under.position.set(x, y);
    wheel.rotation = this.shine.rotation = axis;
    // what is pressed from one side gives way to the others
    box.scale.set(size * (1 - px + py / 2), size * (1 - py + px / 2));
    over.scale.copyFrom(box.scale);
    this.lean(out, flat);
    this.paint(mixTint(L.deep, mixTint(L.dark, L.full, clamp01(L.rest + L.amp * lit)), clamp01(near)));
    this.spread(turn, open);
    if (this.crown) this.wear(this.crown, Q.rock * Math.sin(t * Q.hz + i) + clamp01(Math.abs(vx) / G.run) * Math.sign(vx) * Q.lean - axis, open * P.crown.far);
    this.hub.visible = true;
    this.hub.rotation = -turn * P.hub.turn;
    this.hub.scale.set(P.hub.k);
    this.shine.scale.x = flat;
    this.gleam.rotation = turn;
    const off = (lit - L.at) / L.w;
    // the joints close with a flash, as it comes out of the depth
    this.gleam.alpha = open > 0 && near < 1 ? P.lock.a * clamp01(1 - open / P.lock.from) : L.a * Math.exp(-off * off);
    this.gleam.visible = this.gleam.alpha > gearsLook.few;
    this.halo.scale.set(H.k * Math.min(size, H.most));
    this.halo.alpha = (H.a + H.amp * Math.sin(t * H.hz + i)) * clamp01(near);
    const v = Math.hypot(vx, vy), quick = clamp01((v - T.from) / (T.full - T.from));
    this.tail.visible = quick > gearsLook.few;
    this.tail.rotation = Math.atan2(vy, vx);
    this.tail.scale.set(T.k * size * (0.4 + quick), T.wide * size); // not-look: a slow one keeps a short tail
    this.tail.alpha = T.a * quick;
    this.call.visible = asks && beat < 1;
    this.call.scale.set(lerp(C.from, C.to, outCubic(beat)));
    this.call.alpha = C.a * (1 - beat) * (1 - beat);
  }
  /** its flats slide over one another as it sways */
  private lean(out: number, flat: number): void {
    for (let j = 0; j < this.flats.length; j++) {
      const f = this.flats[j];
      f.x = out * R.depth * ((j || 1) / R.n - 0.5); // not-look: it turns about its middle
      f.scale.x = flat;
    }
  }
  private paint(tint: number): void {
    const { screws, enamel } = this, face = this.rims[R.n];
    for (let q = 0; q < FOUR; q++) face[q].s.tint = screws[q].s.tint = tint;
    for (let h = 0; h < enamel.length; h++) enamel[h].s.tint = tint;
    this.hub.tint = tint;
    if (this.crown) this.crown.tint = tint;
  }
  /** a piece on its way out, `u` 0 at its place, 1 `far` out of it: on a bow, as fast as its own law says */
  private set(o: Piece, turn: number, u: number, far: number, tumble: number): void {
    const { law } = o, a = o.way + turn, b = a + law.off * u, r = o.r + far * law.v * u;
    o.s.position.set(Math.sin(b) * r, -Math.cos(b) * r);
    o.s.rotation = a + law.turn * tumble * u;
  }
  /** all the quarters, through the depth */
  private quarters(turn: number, u: number, far: number, tumble: number, soon: number): void {
    for (let q = 0; q < FOUR; q++) {
      const late = LAWS[q].soon * soon, w = clamp01((u - late) / (1 - late));
      for (let j = 0; j <= R.n; j++) this.set(this.rims[j][q], turn, w, far, tumble);
    }
  }
  private wear(crown: Sprite, a: number, far: number): void {
    crown.position.set(Math.sin(a) * (P.crown.r + far), -Math.cos(a) * (P.crown.r + far));
    crown.rotation = a;
  }
  private spread(turn: number, open: number): void {
    // whole again after a catch
    if (this.rims[0][0].s.scale.x !== 1) for (let j = 0; j <= R.n; j++) for (let q = 0; q < FOUR; q++) this.rims[j][q].s.scale.set(1); // not-look: its own size
    const { enamel, screws } = this, band = clamp01((open - P.bandLate) / (1 - P.bandLate)), out = clamp01(open * P.screw.early);
    this.quarters(turn, open, P.rimFar, P.tumble, 1);
    for (let h = 0; h < enamel.length; h++) this.set(enamel[h], enamel.length > 1 ? turn : -turn * P.hub.turn, band, P.bandFar, P.tumble);
    for (let q = 0; q < FOUR; q++) {
      const o = screws[q];
      this.set(o, turn, out, P.screw.far, P.screw.turn);
      // the farther the smaller at last: half clear before the dial's number it would be dirt on it
      o.s.scale.set(P.screw.k * (1 + out) * (1 - smooth(P.screw.gone, 1, open)));
    }
  }
  /** Caught, `t` s ago: it stands white under the finger for three frames and swells, the screws shoot out, then the quarters, the enamel and the crown; the stone has gone to the dial. `awayX`, `awayY`: the way from the dial. False: nothing of it is left. */
  burst(x: number, y: number, k: number, t: number, awayX: number, awayY: number): boolean {
    const u = clamp01((t - B.at) / B.s), swell = 1 + B.swell * outQuad(t / B.at) * (1 - u), far = outQuad(u), s = u * B.s, push = far * B.away, gone = clamp01((1 - u) / B.fade), { box, over, crown } = this, turn = this.spin - this.wheel.rotation;
    box.visible = u < 1;
    this.under.visible = false;
    over.visible = t < B.at + B.glow;
    if (u >= 1) return false;
    box.position.set(x + awayX * push, y + awayY * push + (B.g * s * s) / 2);
    box.scale.set(k * swell);
    box.alpha = gone;
    over.position.set(x, y);
    over.scale.set(k * swell);
    over.alpha = 1;
    this.call.visible = false;
    this.gleam.visible = true;
    this.gleam.alpha = 1 - clamp01((t - B.at) / B.glow);
    // it is seen from the front as it goes: the pieces are read
    this.lean(0, 1);
    this.paint(mixTint(L.full, B.dim, u));
    this.hub.visible = u <= 0;
    this.quarters(turn, far, B.rim, B.turn, 0);
    for (let j = 0; j <= R.n; j++) for (let q = 0; q < FOUR; q++) this.rims[j][q].s.scale.set(lerp(1, B.small, far));
    for (let h = 0; h < this.enamel.length; h++) this.set(this.enamel[h], turn, far, B.band, B.turn * 2);
    for (let q = 0; q < FOUR; q++) {
      const o = this.screws[q];
      this.set(o, turn, far, B.screw, P.screw.turn);
      o.s.scale.set(P.screw.k * lerp(1, 2, far) * (1 - smooth(P.screw.gone, 1 - B.fade, u)));
    }
    if (crown) this.wear(crown, -this.wheel.rotation + u * B.turn, far * B.crown);
    return true;
  }
  fade(a: number): void {
    this.box.alpha = this.under.alpha = this.over.alpha = a;
  }
}
