// The works of the clockwork of «Завод»: every part of it is a sprite of its own. What a tap does to them depends on how far it is wound (`beat`, the taps
// it holds), not on the time, so a slow finger sees the same as a quick one. A tap throws all of it open at once and it slams shut (`gap`, over the places of
// the parts); the part the tap changes flies to its new place on an arc of its own. A flight home gathers speed all the way: it ends in a blow, never in a brake;
// what is left of the speed goes into the squash, the recoil and the neighbours. In the storm the parts are blown apart, hang, and slam home faster and faster,
// the key last. Nothing is made after the constructor.
import { Container, Matrix, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { worksLook } from "../../design/parts/reelsWorks";
import { bell, clamp01, lerp, outQuad, ring, TAU } from "../../fx/curves";
import { spr } from "./parts";

const L = worksLook, G = L.gear, T = L.taps, F = L.fling, C = L.clap, M = L.move, Q = L.squash, TOOTH = TAU / G.teeth;
export type Mood = "wind" | "breath" | "storm";
/** how far from the middle, where round it, its own turn, its size */
const X = 0, A = 1, R = 2, K = 3, N = 4;
type Kind = "quarter" | "screw" | "pinion" | "pawl" | "gear" | "spring" | "stone" | "key";
type Pose = readonly [number, number, number, number];
type Move = (typeof M)[keyof typeof M];

const MAT = new Matrix();
/** puts a picture there, stretched `long` times along the way (dx, dy) and `wide` times across it */
export function smear(s: Container, x: number, y: number, r: number, k: number, dx: number, dy: number, long: number, wide: number): void {
  const c = Math.cos(r) * k, n = Math.sin(r) * k, e = long - wide, xx = wide + e * dx * dx, xy = e * dx * dy, yy = wide + e * dy * dy;
  s.setFromMatrix(MAT.set(xx * c + xy * n, xy * c + yy * n, xy * c - xx * n, yy * c - xy * n, x, y));
}

class Part {
  readonly goal = new Float32Array(N);
  readonly at = new Float32Array(N);
  readonly v = new Float32Array(N);
  /** where its flight began */
  readonly from = new Float32Array(N);
  /** where it was drawn in the frame before */
  readonly was = new Float32Array(N);
  /** when it is to be home in the storm, how long it flies there; it is blown out */
  back = 0;
  flight = 0;
  home = true;
  /** its flight: its age (-1: none), how long, its curve, how far it swings out, how near it comes on the way, how hard it strikes */
  mt = -1;
  private move: Move = M.home;
  private s = 1;
  blow = 0;
  /** since it struck; how hard */
  sq = 1;
  sqK = 0;
  constructor(readonly s2d: Sprite, readonly kind: Kind, readonly i: number, readonly out: Pose) {
    this.goal[K] = 1;
  }
  jump(): void {
    this.at.set(this.goal);
    this.was.set(this.goal);
    this.v.fill(0);
    this.mt = -1;
    this.sq = 1;
  }
  /** it sets out for its goal; `late`: it should have started so long ago */
  go(m: Move, blow = 0, s: number = m.s, late = 0): void {
    // whole turns are not unwound on the way
    for (let i = A; i <= R; i++) {
      const n = i === R && m.turns ? 0 : Math.round((this.at[i] - this.goal[i]) / TAU) * TAU;
      this.at[i] -= n;
      this.was[i] -= n;
    }
    this.from.set(this.at);
    this.move = m;
    this.s = s;
    this.blow = blow;
    this.mt = late;
    this.home = true;
  }
  /** true: it has struck its place */
  fly(dt: number): boolean {
    const { from, goal, at, move: m } = this;
    this.mt += dt;
    const u = clamp01(this.mt / this.s), e = m.pow > 0 ? u ** m.pow : 1 - (1 - u) ** -m.pow, w = m.pow > 0 ? u ** L.hook : e, b = bell(u);
    at[X] = lerp(from[X], goal[X], e);
    at[A] = lerp(from[A], goal[A], w) + m.arc * b;
    at[R] = lerp(from[R], goal[R], w);
    at[K] = lerp(from[K], goal[K], e) + m.near * b;
    if (u < 1) return false;
    this.mt = -1;
    this.v.fill(0);
    return true;
  }
  spring(h: number): void {
    const { goal, at, v } = this;
    for (let i = 0; i < N; i++) {
      v[i] += ((goal[i] - at[i]) * L.stiff - v[i] * L.damp) * h;
      at[i] += v[i] * h;
    }
  }
}

export class Works extends Container {
  /** the glint, for the layer of the lights */
  readonly glint = spr("rl_twinkle");
  /** where parts have struck in this frame, from the middle, and how hard (0: only sparks; 1: the last of them); read by its owner */
  readonly hitX = new Float32Array(L.hits);
  readonly hitY = new Float32Array(L.hits);
  readonly hitK = new Float32Array(L.hits);
  hits = 0;
  /** in this frame the dial has slammed shut */
  clapped = false;
  /** how far the dial is open, for what burns round it */
  open = 0;
  private readonly parts: Part[] = [];
  private readonly ghosts: Sprite[] = [];
  private readonly quarters: Part[];
  private readonly screws: Part[];
  private readonly pinions: Part[];
  private readonly gear: Part;
  private readonly pawl: Part;
  private readonly spring: Part;
  private readonly stone: Part;
  private readonly key: Part;
  /** the great gear: where it is to be, where it is, how fast */
  private goal = 0;
  private turn = 0;
  private v = 0;
  private beat = 0;
  private mood: Mood = "wind";
  private t = 0;
  private clock = 0;
  private tickT = 0;
  private slipT = -1;
  private float = 0;
  private glintT = 0;
  private glintOn: Part;
  private strain = 0;
  private shutting = false;
  private poked = 0;
  /** the dial thrown open: how far now, how far it was and is to be, since when (-1: shut), from which side */
  private gap = 0;
  private gapFrom = 0;
  private gapTo = 0;
  private gapT = -1;
  private sideX = 0;
  private sideY = 0;
  /** all stands still for so long */
  private stop = 0;
  private sucked = false;
  private turned = false;
  private clasped = false;

  constructor() {
    super({ label: "windWorks" });
    const put = (art: ArtName, kind: Kind, i: number, out: Pose): Part => {
      const p = new Part(spr(art), kind, i, out);
      this.parts.push(p);
      this.addChild(p.s2d);
      return p;
    };
    const plate = spr("rl_wd_plate"), tint = L.tint, trail = new Container({ label: "ghost" });
    plate.tint = tint.plate;
    this.addChild(plate, trail);
    for (let i = 0; i < L.ghost.n; i++) {
      const g = spr("rl_wd_screw");
      g.visible = false;
      this.ghosts.push(g);
      trail.addChild(g);
    }
    this.quarters = F.quarter.map((o, i) => put("rl_wd_quarter", "quarter", i, o));
    this.pinions = F.pinion.map((o, i) => put(L.pinions[i].art, "pinion", i, o));
    this.screws = F.screw.map((o, i) => put("rl_wd_screw", "screw", i, o));
    this.gear = put("rl_wd_cog", "gear", 0, F.gear);
    this.pawl = put("rl_wd_pawl", "pawl", 0, F.pawl);
    this.pawl.s2d.anchor.x = L.pawl.axle;
    this.spring = put("rl_wd_spring", "spring", 0, F.spring);
    this.stone = put("rl_wd_stone", "stone", 0, F.stone);
    this.key = put("rl_wd_key", "key", 0, F.key);
    this.gear.s2d.tint = tint.cog;
    for (const p of [...this.pinions, this.pawl]) p.s2d.tint = tint.small;
    this.glintOn = this.stone;
    this.glint.blendMode = "add";
    this.fresh();
  }
  /** it is thrown in: unwound, its parts still on their way to their places */
  fresh(): void {
    this.mood = "wind";
    this.beat = this.goal = this.turn = this.v = this.t = this.tickT = this.float = this.hits = this.strain = this.open = this.gap = this.stop = 0;
    this.slipT = this.gapT = -1;
    this.shutting = this.key.s2d.visible = this.clapped = false;
    this.pose(false);
    for (const p of this.parts) {
      p.jump();
      p.home = true;
    }
    for (const q of this.quarters) {
      q.at[X] += L.enter.quarter;
      q.go(M.enter);
    }
    for (const s of this.screws) {
      s.at[X] = L.enter.screw;
      s.go(M.enter);
    }
  }
  /** all of it is thrown open and slams shut; again in the middle of it: from where it is */
  clap(k: number): void {
    const to = lerp(C.far[0], C.far[1], Math.min(1, this.beat / T.all)) * k;
    this.gapFrom = Math.max(this.gap, to * C.first);
    // the blow that was to come comes now
    if (this.gapT > 0) this.slam();
    this.gapTo = Math.max(to, this.gapFrom);
    this.gap = this.gapFrom;
    this.gapT = 0;
    this.stop = 0;
  }
  /** a tap from the side (dx, dy): it is thrown open under the finger, the gear on, the pawl jumps */
  tap(dx: number, dy: number): void {
    // nothing disturbs the breath, nor the parts on their way home
    if (this.mood === "breath" || (this.mood === "storm" && !this.whole)) return;
    this.goal += TOOTH * L.tap.teeth;
    this.pawl.v[R] += L.pawl.kick;
    this.slipT = -1;
    this.sideX = dx;
    this.sideY = dy;
    this.clap(this.mood === "storm" ? C.calm : 1);
  }
  /** the glove shows how: it opens as for a tap, the gear goes a tooth on, and slips back, for nobody winds it */
  poke(): void {
    this.goal += TOOTH * L.slip.teeth;
    this.pawl.v[R] += L.pawl.kick;
    this.slipT = L.slip.s;
    // and a screw starts: this is what a tap does
    const s = this.screws[this.poked++ % this.screws.length];
    s.v[R] -= L.slip.screw;
    s.v[K] += L.slip.swell;
    this.clap(1);
  }
  /** it bursts from where it is */
  burst(): void {
    this.mood = "storm";
    this.t = this.gap = this.stop = 0;
    this.gapT = -1;
    this.sideX = this.sideY = 0;
    this.turned = this.clasped = false;
    this.pose(true);
    // the key falls a quarter short: it is turned when it is in
    this.key.goal[R] = -L.key.turn;
    for (const p of this.parts) {
      p.from.set(p.at);
      p.home = false;
      p.mt = -1;
      p.back = F.at[p.kind][p.i];
      p.flight = F.home[p.kind];
    }
  }
  /** it is to go: whatever is open shuts, the screws go in, the small gears under the great one; the key stays if it is in */
  shut(): void {
    this.shutting = true;
    this.mood = "wind";
    this.beat = 0;
    this.ungap();
    this.pose(false);
    for (const p of this.parts) p.go(M.shut);
  }
  /** in the storm: the last part has come home */
  get whole(): boolean {
    return this.key.home && this.key.mt < 0;
  }
  private side(i: number): number {
    return (i - 1) * (TAU / 4);
  }
  /** the goals: by the taps it holds, or all of it together and running (`whole`) */
  private pose(whole: boolean): void {
    const b = whole ? 0 : this.beat, breath = this.mood === "breath", B = L.breath, U = L.quarter, S = L.screw;
    for (const p of this.quarters) {
      const { goal: g, i } = p, wide = b >= T.key;
      g[X] = U.x + (breath ? B.quarter : wide ? U.out[1] + U.out[2] * (Math.min(b, T.all) - T.key) : b >= T.open ? U.out[0] : 0);
      g[A] = this.side(i);
      g[R] = i * (TAU / 4) + (wide && !breath ? U.tilt * (i % 2 ? 1 : -1) : 0);
      g[K] = 1;
    }
    for (const p of this.screws) {
      const { goal: g, i } = p, out = b >= T.screw + i;
      g[X] = !out ? S.x : breath ? B.screw : b >= T.all - 1 ? S.wide : S.out;
      g[A] = S.a + this.side(i) + (out ? this.float : 0);
      g[R] = out ? -S.turns * TAU : 0;
      g[K] = out && !breath ? S.k : 1;
    }
    for (const p of this.pinions) {
      const { goal: g, i } = p, P = L.pinions[i], out = whole || b >= T.pinion + i, far = G.pitch * (1 + P.teeth / G.teeth);
      g[X] = out ? far * (breath ? B.pinion : 1) : L.hidden.x;
      g[A] = P.a;
      g[R] = 0;
      g[K] = out ? 1 : L.hidden.k;
    }
    const p = this.pawl.goal, w = this.spring.goal, s = this.stone.goal, k = this.key.goal, Z = L.spring, H = L.key;
    p[X] = L.pawl.x;
    p[A] = L.pawl.a;
    p[R] = L.pawl.rot;
    p[K] = 1;
    const tight = b < T.tight ? 0 : Math.min(b, T.all) - T.tight + 1;
    w[R] = -Z.turn * tight - (breath ? Z.turn * 2 : 0);
    w[K] = breath ? Z.tight : Z.k[Math.min(Z.k.length - 1, Math.ceil(tight / 2))];
    s[K] = b < T.stone || breath ? L.stone.low : b >= T.turn ? L.stone.high : L.stone.up;
    const on = whole || b >= T.key || (this.shutting && this.key.s2d.visible);
    k[K] = on ? 1 : H.from;
    if (!this.shutting) k[R] = whole ? 0 : H.turn * clamp01(b - T.turn + 1) + H.turn * Math.max(0, Math.min(b, T.all - 1) - T.turn) + (b >= T.all ? H.jam : 0);
    if (on && !this.key.s2d.visible) {
      this.key.jump();
      this.key.at[K] = this.key.was[K] = H.from;
    }
    this.key.s2d.visible = on;
  }
  /** it holds `taps` now: what each new one sets off */
  private wind(taps: number): void {
    const now = Math.floor(taps + 0.05), was = this.beat; // not-look: the rounding of a share
    // it runs down a tap later than it was wound, so that a part does not flutter on the edge
    if (now > was) this.beat = now;
    else if (taps < was - 1.2) this.beat = was - 1; // not-look: as above
    else return;
    this.pose(false);
    if (this.beat < was) {
      // what comes loose last goes home first, with a blow
      const p = this.changed(was);
      if (p) p.go(M.home, L.land.bite);
      return;
    }
    for (let b = was + 1; b <= now; b++) {
      const p = this.changed(b), B = L.land.bite;
      if (p && p.kind === "screw") p.go(M.screw);
      else if (p && p.kind === "pinion") p.go(M.pinion, B);
      else if (p && p.kind === "key") {
        // the dial shuts on it as it strikes
        this.clap(C.wide);
        p.go(M.key, L.land.key);
      }
      else if (p) p.go(M.rise, B);
      else if (b === T.open) this.clap(C.wide);
      else this.late(b - T.turn);
    }
  }
  /** the part that this tap sets loose, or puts in */
  private changed(b: number): Part | null {
    if (b < T.screw + this.screws.length) return this.screws[b - T.screw];
    if (b === T.stone) return this.stone;
    if (b >= T.pinion && b < T.pinion + this.pinions.length) return this.pinions[b - T.pinion];
    return b === T.tight ? this.spring : b === T.key ? this.key : null;
  }
  /** the taps that turn the key: a blow of its own to each */
  private late(i: number): void {
    const E = L.late, B = L.land.bite;
    if (i < 0 || i > E.last) return;
    this.key.go(M.turn);
    this.spring.go(M.rise);
    if (i === 0) this.stone.go(M.rise, B);
    else if (i === 1) {
      this.pawl.v[R] += E.pawl;
      this.pawl.v[K] += E.swell;
      this.strike(this.pawl, B);
    } else if (i === 2) {
      this.goal += TOOTH * E.leap;
      for (const p of this.pinions) p.go(M.leap, B);
    } else if (i === E.last) for (const p of this.screws) p.go(M.rise, B);
  }
  private strike(p: Part, k: number): void {
    if (this.hits >= this.hitK.length) return;
    // a small gear strikes where it bites
    const x = p.kind === "pinion" ? G.pitch : p.at[X], i = this.hits++;
    this.hitX[i] = Math.cos(p.at[A]) * x;
    this.hitY[i] = Math.sin(p.at[A]) * x;
    this.hitK[i] = k;
  }
  /** a part is in its place: it is crushed, springs off, and its neighbours feel it */
  private struck(p: Part): void {
    if (!p.blow) return;
    this.strike(p, p.blow);
    p.sq = 0;
    p.sqK = p.kind === "key" ? Q.key : Q.part;
    if (p.at[X] && p.kind !== "screw") p.v[X] += L.land.off;
    for (let i = 0; i < this.quarters.length; i++) {
      const q = this.quarters[i], near = Math.max(0, Math.cos(q.at[A] - p.at[A]));
      if (q !== p && q.home && q.mt < 0) q.v[X] += L.land.nudge * near;
    }
    if (p.kind === "pinion") this.v -= L.land.recoil;
    if (p.kind === "key") this.stop = this.mood === "storm" ? L.land.stopLast : L.land.stopKey;
  }
  /** the dial slams shut */
  private slam(): void {
    this.gapT = -1;
    this.gap = 0;
    this.clapped = true;
    for (let i = 0; i < this.quarters.length; i++) {
      const q = this.quarters[i];
      if (!q.home) continue;
      q.sq = 0;
      q.sqK = Q.clap;
      q.v[X] += C.off;
      // sparks out of two of the seams
      if (i % 2 === this.beat % 2 && this.screws[i].home) this.strike(this.screws[i], 0);
    }
  }
  /** what is thrown open sets out from where it is seen */
  private ungap(): void {
    if (this.gap) {
      for (const p of this.parts) {
        p.at[X] = p.was[X];
        p.at[A] = p.was[A];
        if (p.kind === "quarter") p.at[R] = p.was[R];
      }
    }
    this.gapT = -1;
    this.gap = 0;
  }
  private gaped(dt: number): void {
    if (this.gapT < 0) return;
    this.gapT += dt;
    const u = (this.gapT - C.shutAt) / C.shutS;
    if (u >= 1) this.slam();
    else this.gap = u <= 0 ? lerp(this.gapFrom, this.gapTo, outQuad(this.gapT / C.openS)) : this.gapTo * (1 - u ** C.pow);
  }
  /** `taps`: how many it holds; `heat` 0..1: how hard it is strained */
  step(dt: number, mood: Mood, taps: number, heat: number): void {
    this.hits = 0;
    this.clapped = false;
    this.clock += dt;
    if (!this.shutting && mood !== this.mood && mood !== "storm") {
      this.mood = mood;
      this.t = 0;
      if (mood === "breath") {
        this.beat = T.all;
        this.sucked = false;
      }
    }
    // a hard blow stops the picture
    if (this.stop > 0) {
      this.stop -= dt;
      return this.draw(dt, heat);
    }
    this.t += dt;
    const storm = this.mood === "storm", breath = this.mood === "breath";
    // the key jams: for a moment nothing moves
    if (breath && this.t < L.jam) return this.draw(dt, heat);
    if (!storm) {
      if (!breath && !this.shutting) this.wind(taps);
      this.float += (this.beat ? L.screw.float * (1 + 3 * heat) : 0) * dt;
      this.pose(false);
    }
    if (breath && !this.sucked) this.suck();
    this.run(dt, storm, breath, heat);
    this.gaped(dt);
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      p.sq += dt;
      if (!p.home) this.flung(p);
      else if (p.mt >= 0 && p.fly(dt)) this.struck(p);
    }
    for (let left = Math.min(dt, 0.05); left > 0; left -= L.step) { // not-look: a long frame does not throw the springs
      const h = Math.min(left, L.step);
      this.v = Math.min(G.fastest, this.v + ((this.goal - this.turn) * L.gearStiff - this.v * L.gearDamp) * h);
      this.turn += this.v * h;
      for (let i = 0; i < this.parts.length; i++) if (this.parts[i].home && this.parts[i].mt < 0) this.parts[i].spring(h);
    }
    this.strain = breath || storm ? 0 : lerp(L.strain.far[0], L.strain.far[1], heat * heat);
    this.draw(dt, heat);
    this.shine(dt, heat);
  }
  /** all is drawn in at once, and is still */
  private suck(): void {
    this.sucked = true;
    this.ungap();
    this.goal = this.turn - L.breath.back;
    for (const p of this.parts) p.go(M.suck);
  }
  /** the great gear: ticks as a clock, runs in the storm once it is whole */
  private run(dt: number, storm: boolean, breath: boolean, heat: number): void {
    if (breath) return;
    if (storm) {
      const { key } = this, u = this.whole ? clamp01((this.t - key.back) / L.run.s) : 0;
      // for the key to fall in it stands
      if (this.gear.home && (this.whole || this.t < F.hushAt)) this.goal += lerp(L.run.from, L.run.to, u) * dt;
      // the dial opens for the key and shuts on it in the same blow
      if (!this.clasped && this.t >= key.back - C.shutAt - C.shutS) {
        this.clasped = true;
        this.clap(C.last);
      }
      if (!this.whole) return;
      if (!this.turned) {
        this.turned = true;
        key.goal[R] += L.key.turn;
        key.go(M.turn);
      } else if (key.mt < 0) key.goal[R] += L.key.unwind * u * dt;
      return;
    }
    if (this.slipT >= 0) {
      this.slipT -= dt;
      if (this.slipT < 0) this.goal -= TOOTH * L.slip.teeth;
    }
    this.tickT += dt;
    if (this.tickT < lerp(L.tick.every[0], L.tick.every[1], heat)) return;
    this.tickT = 0;
    this.goal += TOOTH * L.tick.teeth;
    this.pawl.v[R] += L.pawl.tick;
  }
  /** blown out, a short hang, a pull outwards, and it goes home */
  private flung(p: Part): void {
    const { from, at, out: O } = p, t = this.t, u = 1 - (1 - clamp01(t / F.s)) ** F.pow, hang = Math.max(0, t - F.s), leave = p.back - p.flight, pull = clamp01((t - leave + F.pullS) / F.pullS);
    // what stood in the middle has no side of its own to leave from
    const side = from[X] ? O[1] + Math.round((from[A] - O[1]) / TAU) * TAU : O[1];
    at[X] = lerp(from[X], O[0], u) + F.drift * hang + F.pull * pull * pull;
    at[A] = (from[X] ? lerp(from[A], side, u) : side) + F.orbit * t;
    at[R] = from[R] + O[2] * outQuad(t / F.turnS) + Math.sign(O[2]) * F.spin * t;
    at[K] = lerp(from[K], O[3], u) + F.near * hang;
    if (t < leave) return;
    // what belongs in the middle falls straight in
    if (!p.goal[X]) p.goal[A] = at[A];
    p.go(p.kind === "key" ? M.last : M.back, p.kind === "key" ? 1 : p.kind === "quarter" ? L.land.big : L.land.burst, p.flight, t - leave);
  }
  private draw(dt: number, heat: number): void {
    const { parts, turn, gap } = this, shutter = L.ghost.s / Math.max(dt, L.ghost.s);
    let open = 0, ghost = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], { s2d: s, at, was, kind, i: n } = p, z = this.strain * Math.sin(this.clock * L.strain.hz * (1 + 0.13 * i) + i * 2); // not-look: not one like another
      let x = at[X], a = at[A], r = at[R], k = at[K];
      if (p.home && gap && (p.mt < 0 || this.mood !== "storm")) {
        // it opens the most under the finger, and on an arc
        const own = C.share[kind], near = 1 + C.lean * (Math.cos(a) * this.sideX + Math.sin(a) * this.sideY);
        if (x) x += gap * own * near;
        else k *= 1 + gap * C.rise * own;
        if (kind !== "pinion" && kind !== "gear") a += gap * C.swirl * own;
        if (kind === "quarter") r += gap * C.tilt * (n % 2 ? 1 : -1);
      }
      if (kind === "gear" || kind === "spring") r += turn;
      else if (kind === "stone") {
        r += turn * L.stone.turn;
        k *= 1 + L.stone.bob * (1 + 2 * heat) * Math.sin(this.clock * L.strain.beat);
      } else if (kind === "pinion" && p.home) {
        // its gap stands where the tooth of the great gear is
        const P = L.pinions[n];
        r += P.a + Math.PI - (Math.PI + G.teeth * (turn - P.a)) / P.teeth;
      } else if (kind === "quarter") open += x - L.quarter.x;
      k = Math.max(0, k); // not-look: the spring may throw it past nothing
      const px = Math.cos(a) * x, py = Math.sin(a) * x, dx = px - Math.cos(was[A]) * was[X], dy = py - Math.sin(was[A]) * was[X], far = Math.hypot(dx, dy) * shutter;
      // crushed along the way it came
      const q = p.sq < Q.s ? p.sqK * ring(p.sq, Q.hz, Q.damp) : 0;
      if (q) smear(s, px + z, py + z, r, k, x ? Math.cos(a) : 1, x ? Math.sin(a) : 0, 1 - q, 1 + q * Q.across);
      else if (far > L.ghost.from) {
        const long = 1 + Math.min(L.ghost.long, far * L.ghost.grow), d = Math.hypot(dx, dy);
        smear(s, px, py, r, k, dx / d, dy / d, long, 1 / Math.sqrt(long));
      } else {
        if (s.skew.x || s.skew.y) s.skew.set(0);
        s.position.set(px + z, py + z * (i % 2 ? 1 : -1));
        s.rotation = r;
        s.scale.set(k);
      }
      if (far > L.ghost.from && s.visible) ghost = this.trail(p, ghost, x, a, r, k, shutter);
      was[X] = x;
      was[A] = a;
      was[R] = r;
      was[K] = k;
    }
    for (let i = ghost; i < this.ghosts.length; i++) this.ghosts[i].visible = false;
    this.open = open / this.quarters.length;
  }
  /** where it has just been: fainter and fainter; returns how many of them are in use */
  private trail(p: Part, used: number, x: number, a: number, r: number, k: number, shutter: number): number {
    const H = L.ghost, { was, s2d } = p, n = p.kind === "quarter" ? H.a.length : H.a.length - 1;
    // a turn too quick to follow is not drawn as one
    const spun = Math.max(-H.turn, Math.min(H.turn, r - was[R]));
    for (let j = 0; j < n && used < this.ghosts.length; j++, used++) {
      const g = this.ghosts[used], u = (j + 1) * H.gap * shutter, gx = x - (x - was[X]) * u, ga = a - (a - was[A]) * u;
      g.texture = s2d.texture;
      g.anchor.copyFrom(s2d.anchor);
      g.tint = s2d.tint;
      g.position.set(Math.cos(ga) * gx, Math.sin(ga) * gx);
      g.rotation = r - spun * u;
      g.scale.set(k - (k - was[K]) * u);
      g.alpha = H.a[j];
      g.visible = true;
    }
    return used;
  }
  private shine(dt: number, heat: number): void {
    const S = L.glint, { glint } = this;
    this.glintT += dt;
    const u = this.glintT / S.s;
    if (this.glintT > S.s + lerp(S.every[0], S.every[1], heat)) {
      this.glintT = 0;
      this.glintOn = this.parts[Math.floor(Math.random() * this.parts.length)];
    }
    glint.visible = u < 1 && this.glintOn.s2d.visible;
    if (!glint.visible) return;
    const { was } = this.glintOn, x = was[X];
    glint.position.set(Math.cos(was[A]) * x, Math.sin(was[A]) * x);
    glint.scale.set(S.k * bell(u));
    glint.rotation = S.turn * u;
  }
}
