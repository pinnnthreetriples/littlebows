// The works of the clockwork of «Завод»: every part of it is a sprite of its own on its own springs. What a tap does to them depends on how far it is wound
// (`beat`, the taps it holds), not on the time: a slow finger sees the same as a quick one, and a new tap only moves the goals, so nothing is cut short
// and nothing piles up. In the storm the parts fly apart from where they are and come home one after another. Nothing is made after the constructor.
import { Container, type Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { worksLook } from "../../design/parts/reelsWorks";
import { bell, clamp01, lerp, outBack, outCubic, TAU } from "../../fx/curves";
import { spr } from "./parts";

const L = worksLook, G = L.gear, T = L.taps, F = L.fling, TOOTH = TAU / G.teeth;
export type Mood = "wind" | "breath" | "storm";
/** how far from the middle, where round it, its own turn, its size */
const X = 0, A = 1, R = 2, K = 3, N = 4;
type Kind = "quarter" | "screw" | "pinion" | "pawl" | "gear" | "spring" | "stone" | "key";
type Pose = readonly [number, number, number, number];

class Part {
  readonly goal = new Float32Array(N);
  readonly at = new Float32Array(N);
  readonly v = new Float32Array(N);
  /** where it was when it burst */
  readonly from = new Float32Array(N);
  /** when it comes home, whether it has */
  back = 0;
  home = true;
  /** it is going to strike: in so long */
  hit = -1;
  constructor(readonly s: Sprite, readonly kind: Kind, readonly i: number, readonly out: Pose) {
    this.goal[K] = 1;
  }
  jump(): void {
    this.at.set(this.goal);
    this.v.fill(0);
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
  /** where parts have struck in this frame, from the middle, and how hard (0..1; 1: the last of them); read by its owner */
  readonly hitX = new Float32Array(L.hits);
  readonly hitY = new Float32Array(L.hits);
  readonly hitK = new Float32Array(L.hits);
  hits = 0;
  /** how far the dial is open, for what burns round it */
  open = 0;
  private readonly parts: Part[] = [];
  private readonly quarters: Part[];
  private readonly screws: Part[];
  private readonly pinions: Part[];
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

  constructor() {
    super({ label: "windWorks" });
    const put = (art: ArtName, kind: Kind, i: number, out: Pose): Part => {
      const p = new Part(spr(art), kind, i, out);
      this.parts.push(p);
      this.addChild(p.s);
      return p;
    };
    const plate = spr("rl_wd_plate"), C = L.tint;
    plate.tint = C.plate;
    this.addChild(plate);
    this.quarters = F.quarter.map((o, i) => put("rl_wd_quarter", "quarter", i, o));
    this.pinions = F.pinion.map((o, i) => put(L.pinions[i].art, "pinion", i, o));
    this.screws = F.screw.map((o, i) => put("rl_wd_screw", "screw", i, o));
    put("rl_wd_cog", "gear", 0, F.gear);
    this.pawl = put("rl_wd_pawl", "pawl", 0, F.pawl);
    this.pawl.s.anchor.x = L.pawl.axle;
    this.spring = put("rl_wd_spring", "spring", 0, F.spring);
    this.stone = put("rl_wd_stone", "stone", 0, F.stone);
    this.key = put("rl_wd_key", "key", 0, F.key);
    for (const p of this.parts) if (p.kind === "gear") p.s.tint = C.cog;
    for (const p of [...this.pinions, this.pawl]) p.s.tint = C.small;
    this.glintOn = this.stone;
    this.glint.blendMode = "add";
    this.fresh();
  }
  /** it is thrown in: unwound, its parts still on their way to their places */
  fresh(): void {
    this.mood = "wind";
    this.beat = this.goal = this.turn = this.v = this.t = this.tickT = this.float = this.hits = this.strain = this.open = 0;
    this.slipT = -1;
    this.shutting = this.key.s.visible = false;
    this.pose(false);
    for (const p of this.parts) {
      p.jump();
      p.hit = -1;
      p.home = true;
    }
    for (const q of this.quarters) q.at[X] += L.enter.quarter;
    for (const s of this.screws) s.at[X] = L.enter.screw;
  }
  /** a tap from the side (dx, dy): the gear is thrown on, the pawl jumps, the quarter under the finger gives */
  tap(dx: number, dy: number): void {
    const P = L.tap;
    this.goal += TOOTH * P.teeth;
    this.pawl.v[R] += L.pawl.kick;
    this.slipT = -1;
    for (let i = 0; i < this.quarters.length; i++) {
      const a = this.side(i), near = Math.max(0, Math.cos(a) * dx + Math.sin(a) * dy);
      this.quarters[i].v[X] += P.kick * near * near;
    }
    for (const p of this.screws) p.v[X] += P.all * (p.i % 2 ? 1 : -1);
    for (const p of this.pinions) p.v[K] += P.swell;
    this.stone.v[K] -= L.stone.press;
  }
  /** the glove shows how: the gear goes a tooth on, and slips back, for nobody winds it */
  poke(): void {
    this.goal += TOOTH * L.slip.teeth;
    this.pawl.v[R] += L.pawl.kick;
    this.slipT = L.slip.s;
    // and a screw starts, the dial gives: this is what a tap does
    const s = this.screws[this.poked++ % this.screws.length];
    s.v[R] -= L.slip.screw;
    s.v[K] += L.slip.swell;
    for (const q of this.quarters) q.v[X] += L.slip.open;
  }
  /** it bursts from where it is */
  burst(): void {
    this.mood = "storm";
    this.t = 0;
    const H = F.at;
    for (const p of this.parts) {
      p.from.set(p.at);
      p.home = false;
      p.back = H[p.kind] + p.i * H.lag;
      p.hit = -1;
    }
    this.pose(true);
  }
  /** it is to go: whatever is open shuts, the screws go in, the small gears under the great one; the key stays if it is in */
  shut(): void {
    this.shutting = true;
    this.mood = "wind";
    this.beat = 0;
    for (const p of this.parts) p.home = true;
    this.pose(false);
  }
  /** in the storm: the last part has come home */
  get whole(): boolean {
    return this.key.home;
  }
  private side(i: number): number {
    return (i - 1) * (TAU / 4);
  }
  /** the goals: by the taps it holds, or all of it together and running (`whole`) */
  private pose(whole: boolean): void {
    const b = whole ? 0 : this.beat, breath = this.mood === "breath", B = L.breath, Q = L.quarter, S = L.screw;
    for (const p of this.quarters) {
      const { goal: g, i } = p, wide = b >= T.key;
      g[X] = Q.x + (breath ? B.quarter : wide ? Q.out[1] + Q.out[2] * (Math.min(b, T.all) - T.key) : b >= T.open ? Q.out[0] : 0);
      g[A] = this.side(i);
      g[R] = i * (TAU / 4) + (wide && !breath ? Q.tilt * (i % 2 ? 1 : -1) : 0);
      g[K] = 1;
    }
    for (const p of this.screws) {
      const { goal: g, i } = p, out = b >= T.screw + i;
      g[X] = !out ? S.x : breath ? B.screw : b >= T.all - 1 ? S.wide : S.out;
      g[A] = S.a + this.side(i) + (out ? this.float : 0);
      g[R] = out ? -S.turns * TAU / 2 : 0;
      g[K] = out && !breath ? S.k : 1;
    }
    for (const p of this.pinions) {
      const { goal: g, i } = p, P = L.pinions[i], out = whole || b >= T.pinion + i, far = G.pitch * (1 + P.teeth / G.teeth);
      g[X] = out ? far * (breath ? B.pinion : 1) : L.hidden.x;
      g[A] = P.a;
      g[R] = 0;
      g[K] = out ? 1 : L.hidden.k;
    }
    const p = this.pawl.goal, w = this.spring.goal, s = this.stone.goal, k = this.key.goal, Z = L.spring, C = L.key;
    p[X] = L.pawl.x;
    p[A] = L.pawl.a;
    p[R] = L.pawl.rot;
    p[K] = 1;
    const tight = b < T.tight ? 0 : Math.min(b, T.all) - T.tight + 1;
    w[R] = -Z.turn * tight - (breath ? Z.turn * 2 : 0);
    w[K] = breath ? Z.tight : Z.k[Math.min(Z.k.length - 1, Math.ceil(tight / 2))];
    s[K] = b < T.stone || breath ? L.stone.low : b >= T.turn ? L.stone.high : L.stone.up;
    const on = whole || b >= T.key || (this.shutting && this.key.s.visible);
    k[K] = on ? 1 : C.from;
    if (!this.shutting) k[R] = whole ? 0 : C.turn * clamp01(b - T.turn + 1) + C.turn * Math.max(0, Math.min(b, T.all - 1) - T.turn) + (b >= T.all ? C.jam : 0);
    if (on && !this.key.s.visible) {
      this.key.jump();
      this.key.at[K] = C.from;
    }
    this.key.s.visible = on;
  }
  /** it holds `taps` now: what each new one sets off */
  private wind(taps: number): void {
    const now = Math.floor(taps + 0.05), was = this.beat; // not-look: the rounding of a share
    // it runs down a tap later than it was wound, so that a part does not flutter on the edge
    if (now > was) this.beat = now;
    else if (taps < was - 1.2) this.beat = was - 1; // not-look: as above
    else return;
    if (this.beat < was) return;
    for (let b = was + 1; b <= now; b++) {
      if (b < T.screw + this.screws.length) this.screws[b - T.screw].hit = 0;
      else if (b === T.stone) this.stone.hit = 0;
      else if (b === T.open) for (const q of this.quarters) q.hit = q.i * 0.025; // not-look: one after another
      else if (b < T.pinion + this.pinions.length) this.pinions[b - T.pinion].hit = 0.11; // not-look: when it bites
      else if (b === T.key) this.key.hit = 0.1; // not-look: when it is in
      else this.late(b - T.turn);
    }
  }
  /** the taps that turn the key: a blow of its own to each */
  private late(i: number): void {
    const E = L.late;
    if (i === 0) {
      this.spring.v[K] += E.spring;
      this.stone.v[K] += E.swell;
      this.stone.hit = 0;
    } else if (i === 1) {
      this.pawl.v[R] += E.pawl;
      this.pawl.v[K] += E.swell;
      this.pawl.hit = 0;
    } else if (i === 2) {
      this.goal += TOOTH * E.leap;
      for (const p of this.pinions) {
        p.v[K] += E.swell;
        p.hit = p.i * 0.02; // not-look: one after another
      }
    } else if (i === 3) for (const p of this.screws) p.hit = p.i * 0.02; // not-look: as above
  }
  private strike(p: Part, k: number): void {
    if (this.hits >= this.hitK.length) return;
    // a small gear strikes where it bites
    const x = p.kind === "pinion" ? G.pitch : p.at[X], i = this.hits++;
    this.hitX[i] = Math.cos(p.at[A]) * x;
    this.hitY[i] = Math.sin(p.at[A]) * x;
    this.hitK[i] = k;
  }
  /** `taps`: how many it holds; `heat` 0..1: how hard it is strained */
  step(dt: number, mood: Mood, taps: number, heat: number): void {
    this.hits = 0;
    this.clock += dt;
    if (!this.shutting && mood !== this.mood && mood !== "storm") {
      this.mood = mood;
      this.t = 0;
      if (mood === "breath") this.beat = T.all;
    }
    this.t += dt;
    const storm = this.mood === "storm", breath = this.mood === "breath";
    // the key jams: for a moment nothing moves
    if (breath && this.t < L.jam) return this.draw(heat);
    if (!storm) {
      if (!breath && !this.shutting) this.wind(taps);
      this.float += (this.beat ? L.screw.float * (1 + 3 * heat) : 0) * dt;
      this.pose(false);
    }
    this.run(dt, storm, breath, heat);
    for (let left = Math.min(dt, 0.05); left > 0; left -= L.step) { // not-look: a long frame does not throw the springs
      const h = Math.min(left, L.step);
      this.v += ((this.goal - this.turn) * L.gearStiff - this.v * L.gearDamp) * h;
      this.turn += this.v * h;
      for (let i = 0; i < this.parts.length; i++) if (this.parts[i].home) this.parts[i].spring(h);
    }
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      if (!p.home) this.flung(p);
      if (p.hit < 0) continue;
      p.hit -= dt;
      if (p.hit <= 0) {
        p.hit = -1;
        this.strike(p, L.land.bite);
      }
    }
    this.strain = breath && this.t > L.breath.still ? 0 : storm ? 0 : lerp(L.strain.far[0], L.strain.far[1], heat * heat);
    this.draw(heat);
    this.shine(dt, heat);
  }
  /** the great gear: ticks as a clock, runs back while it draws breath, runs in the storm once it is whole */
  private run(dt: number, storm: boolean, breath: boolean, heat: number): void {
    if (storm) {
      const on = clamp01((this.t - F.at.gear) / F.home), u = clamp01((this.t - F.at.key) / L.run.s);
      this.goal += on * lerp(L.run.from, L.run.to, u) * dt;
      if (this.key.home) this.key.goal[R] += L.key.unwind * u * dt;
      return;
    }
    if (breath) {
      this.goal += L.breath.back * dt;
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
  /** out, a drift, and home over its place */
  private flung(p: Part): void {
    const { from, goal, at, out: O } = p, u = outCubic(this.t / F.s), d = 1 + F.drift * Math.max(0, this.t - F.s), q = clamp01((this.t - p.back) / F.home), b = q <= 0 ? 0 : outBack(q, F.over);
    // what stood in the middle has no side of its own to leave from
    const side = from[X] ? O[1] + Math.round((from[A] - O[1]) / TAU) * TAU : O[1], a = (from[X] ? lerp(from[A], side, u) : side) + F.orbit * this.t;
    const x = lerp(from[X], O[0], u) * d, r = from[R] + O[2] * u + Math.sign(O[2]) * F.spin * this.t, k = lerp(from[K], O[3], u);
    // a whole number of turns is not unwound on the way home
    const near = goal[R] + Math.round((r - goal[R]) / TAU) * TAU;
    at[X] = lerp(x, goal[X], b);
    at[A] = lerp(a, goal[X] ? goal[A] + Math.round((a - goal[A]) / TAU) * TAU : a, outCubic(q));
    at[R] = lerp(r, near, outCubic(q));
    at[K] = lerp(k, goal[K], b);
    if (q < 1) return;
    p.home = true;
    p.jump();
    this.strike(p, p.kind === "key" ? 1 : L.land.burst);
    // what stands already feels the blow
    for (let i = 0; i < this.quarters.length; i++) this.quarters[i].v[X] += L.tap.all;
  }
  private draw(heat: number): void {
    const { parts, turn } = this;
    let open = 0;
    for (let i = 0; i < parts.length; i++) {
      const { s, at, kind, i: n } = parts[i], x = at[X], a = at[A], z = this.strain * Math.sin(this.clock * L.strain.hz * (1 + 0.13 * i) + i * 2); // not-look: not one like another
      let r = at[R], k = at[K];
      if (kind === "gear") r += turn;
      else if (kind === "spring") r += turn;
      else if (kind === "stone") {
        r += turn * L.stone.turn;
        k *= 1 + L.stone.bob * (1 + 2 * heat) * Math.sin(this.clock * L.strain.beat);
      } else if (kind === "pinion") {
        // its gap stands where the tooth of the great gear is
        const m = L.pinions[n].teeth;
        r += a + Math.PI - (Math.PI + G.teeth * (turn - a)) / m;
      } else if (kind === "quarter") open += at[X] - L.quarter.x;
      s.position.set(Math.cos(a) * x + z, Math.sin(a) * x + z * (i % 2 ? 1 : -1));
      s.rotation = r;
      s.scale.set(Math.max(0, k)); // not-look: the spring may throw it past nothing
    }
    this.open = open / this.quarters.length;
  }
  private shine(dt: number, heat: number): void {
    const S = L.glint, { glint } = this;
    this.glintT += dt;
    const u = this.glintT / S.s;
    if (this.glintT > S.s + lerp(S.every[0], S.every[1], heat)) {
      this.glintT = 0;
      this.glintOn = this.parts[Math.floor(Math.random() * this.parts.length)];
    }
    glint.visible = u < 1 && this.glintOn.s.visible;
    if (!glint.visible) return;
    const { at } = this.glintOn, x = at[X];
    glint.position.set(Math.cos(at[A]) * x, Math.sin(at[A]) * x);
    glint.scale.set(S.k * bell(u));
    glint.rotation = S.turn * u;
  }
}
