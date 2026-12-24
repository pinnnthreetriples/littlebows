// The ruby that starts the reels: the stone with the light that lives in it, its signs (the round arrow, the square of «stop» with the spins still to come, a ticket with a
// plus), and the small stones of its bezel that count a row. What it shows is a function of what a press does now (`modes`); nothing is made after the constructor.
import { Container, type Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { deskLook } from "../../design/parts/reelsDesk";
import { approach, clamp01, mixTint, outCubic, TAU } from "../../fx/curves";
import { Digits, long } from "./digits";
import { spr } from "./parts";

const D = reelsLook.console, L = deskLook, F = L.fire, P = L.pips, TEN = 10, NEAR = 0.004; // not-look: ten digits; a share that is as good as reached
/** what the ruby does at a press, as it is seen on it (design/parts/reels.ts `modes`) */
export type Mode = keyof typeof D.modes;

export class Ruby {
  /** the stone and what lies in it; whoever scales it presses it into its bed */
  readonly gem = new Container({ label: "gem" });
  readonly arrow: Sprite;
  /** what is added to it: over all the console, in the run of its lights */
  readonly fire = new Container({ label: "fire" });
  readonly pips = new Container({ label: "pips" });
  private readonly stone = spr("rl_gem");
  private readonly hot = spr("rl_gem_hot");
  private readonly glints: Sprite[];
  private readonly count = new Digits("rl_dl", D.count.most, L.digit.box);
  private readonly frame = spr("rl_stop");
  private readonly full = spr("rl_stop_in");
  private readonly want = new Container({ label: "want" });
  private readonly small: Sprite[];
  /** of each small stone: whether it burns, how brightly, what is left of its going out */
  private readonly on = new Uint8Array(P.n);
  private readonly lit = new Float32Array(P.n);
  private readonly gone = new Float32Array(P.n);
  private chase = 1;
  now: Mode = "rest";
  held = false;
  /** how strongly it calls «press me», 0..1 (life.ts) */
  beat = 0;
  /** what is left of its first quick turn */
  whirl = 0;
  /** what is left of a press */
  private energy = 0;
  private clock = 0;
  private counted = -1;
  private dull = 0;
  private spent = 0;
  private heat = 0;
  private glint = 0;
  private pace = 0;
  private turned = 0;
  private lean = 0;

  constructor() {
    const { gem, count, want } = this, Q = D.want, B = Q.plus;
    gem.position.set(D.gem.x, D.gem.y);
    want.rotation = Q.turn;
    want.addChild(spr("rl_ticket", Q.x, Q.y, Q.k), spr("rl_rim_round", B.x, B.y, B.k), spr("rl_btn_plus", B.x, B.y, B.k), spr("rl_i_plus", B.x, B.y, B.k));
    count.alpha = this.frame.alpha = this.full.alpha = want.alpha = 0;
    gem.addChild(this.stone, this.frame, this.full, count, want);
    this.arrow = spr("rl_arrow", D.arrow.x, D.arrow.y, D.arrow.k);
    this.glints = F.glints.map((name) => spr(name));
    this.fire.addChild(this.hot, ...this.glints);
    for (const s of this.fire.children) s.blendMode = "add";
    this.small = Array.from({ length: P.n }, (_, i) => {
      const a = (i / P.n) * TAU - Math.PI / 2, s = spr("rl_pip", P.x + P.r * Math.cos(a), P.y + P.r * Math.sin(a));
      s.visible = false;
      return s;
    });
    this.pips.addChild(...this.small);
  }
  /** `n`: how many spins are still to come. True: the number in it is a new one */
  mode(m: Mode, n: number): boolean {
    this.now = m;
    if (!D.modes[m].count || n === this.counted) return false;
    this.counted = n;
    this.write(n);
    return true;
  }
  /** where the number lies: it hops */
  get number(): Container {
    return this.count;
  }
  private write(n: number): void {
    const C = D.count, T = L.digit.wide, H = reelsLook.digit.h, len = Math.min(C.most, long(n));
    let sum = D.gap * (len - 1);
    for (let i = 0, v = n; i < len; i++, v = Math.floor(v / TEN)) sum += T[v % TEN];
    const k = Math.min(C.digit, C.room / sum);
    let x = (sum / 2) * k;
    this.count.begin();
    for (let i = 0, v = n; i < len; i++, v = Math.floor(v / TEN)) {
      const w = T[v % TEN] * k;
      this.count.put(v % TEN, x - w / 2, 0, k, k, -H, H);
      x -= w + D.gap * k;
    }
    this.count.end();
  }
  /** the reels start: it flares, a light runs round its bezel */
  go(): void {
    this.energy = 1;
    this.chase = 0;
  }
  /** The spins of a row, evenly round the ruby; those that are over have gone out, from the top on. One spin alone needs none. */
  row(total: number, left: number): void {
    const { on, gone } = this;
    for (let i = 0; i < P.n; i++) {
      // the spin this small stone stands for, if it does
      const spin = total > 1 && total <= P.n ? Math.round((i * total) / P.n) : -1, mine = spin >= 0 && spin < total && Math.round((spin * P.n) / total) === i, burns = mine && spin >= total - left;
      if (on[i] && mine && !burns) gone[i] = 1;
      on[i] = burns ? 1 : 0;
    }
  }
  /** `dusk`: how dark the console is under what stands over the reels */
  step(dt: number, dusk: number): void {
    const M = D.modes[this.now], near = 1 - Math.exp(-dt * D.modeRate), { gem, arrow, stone } = this, G = D.gem;
    this.energy = approach(this.energy, 0, F.press.rate, dt);
    const dull = this.toward(this.dull, Math.max(M.dull, this.held ? G.held : 0) * (1 - this.energy), near);
    if (dull !== this.dull) stone.tint = mixTint(0xffffff, D.gem.dull, (this.dull = dull)); // not-look: from no tint
    const spent = this.toward(this.spent, M.spent, near);
    if (spent !== this.spent) arrow.tint = this.frame.tint = this.full.tint = mixTint(0xffffff, D.arrow.spent, (this.spent = spent)); // not-look: from no tint
    this.see(arrow, M.arrow, near);
    this.see(this.count, M.count ? 1 : 0, near);
    this.see(this.frame, M.frame, near);
    this.see(this.full, M.full, near);
    // the ticket comes once the arrow has gone: two signs are never half seen together
    this.see(this.want, M.want && arrow.alpha < D.want.after ? 1 : 0, near);
    if (M.turn) this.turned = (this.turned + D.arrow.rate * M.quick * dt) % TAU;
    else if (this.turned) {
      // on round to where it stands upright
      this.turned += (TAU - this.turned + D.arrow.homeLeast) * D.arrow.home * dt;
      if (this.turned >= TAU) this.turned = 0;
    }
    const lean = this.turned + this.whirl;
    if (lean || lean !== this.lean) arrow.rotation = this.lean = lean;
    // smaller is deeper: it goes down into its bed, and jumps out of it
    gem.y = G.y + (1 - gem.scale.y) * G.fall;
    arrow.y = D.arrow.y + (1 - arrow.scale.y / D.arrow.k) * G.fall;
    this.burn(dt, near, dusk);
    this.count20(dt);
  }
  /** the fire in its heart, the flashes of its facets as the light goes round */
  private burn(dt: number, near: number, dusk: number): void {
    const M = D.modes[this.now], { fire, hot, glints, gem, stone, energy } = this, N = glints.length;
    this.heat = this.toward(this.heat, M.heat, near);
    this.glint = this.toward(this.glint, M.glint, near);
    this.pace = this.toward(this.pace, M.pace, near);
    this.clock += dt * (this.pace + F.press.pace * energy);
    fire.position.copyFrom(gem.position);
    fire.scale.set(gem.scale.x * stone.scale.x, gem.scale.y * stone.scale.y);
    const lit = 1 - F.dusk * dusk;
    hot.alpha = clamp01(this.heat + F.beat * this.beat + F.press.heat * energy) * lit;
    hot.visible = hot.alpha > NEAR;
    const a = Math.min(1, this.glint + F.press.glint * energy) * lit;
    for (let i = 0; i < N; i++) {
      // each picture is seen for two steps of the light: it comes as the one before it goes
      const at = this.clock - i, round = Math.floor((at + 1) / N), u = 1 - Math.abs(at - round * N), s = glints[i];
      s.visible = u > 0 && a > NEAR;
      if (!s.visible) continue;
      s.alpha = a * u * (2 - u);
      s.rotation = (round % 4) * F.quarter; // not-look: four quarters
    }
  }
  private count20(dt: number): void {
    const { small, on, lit, gone } = this, C = P.chase, O = P.out;
    this.chase = Math.min(1, this.chase + dt / C.s);
    const run = this.chase < 1 ? outCubic(this.chase) * (P.n + C.wide) : -P.n;
    for (let i = 0; i < P.n; i++) {
      lit[i] = this.toward(lit[i], on[i], 1 - Math.exp(-dt * P.rate));
      gone[i] = Math.max(0, gone[i] - dt / O.s);
      const wave = C.a * Math.max(0, 1 - Math.abs(run - i) / C.wide), s = small[i];
      s.alpha = Math.max(lit[i], wave, gone[i]);
      s.visible = s.alpha > NEAR;
      s.scale.set(1 + O.k * gone[i] * (1 - gone[i]) * 4); // not-look: the top of its arc is 1
    }
  }
  private toward(v: number, to: number, near: number): number {
    return Math.abs(to - v) < NEAR ? to : v + (to - v) * near;
  }
  private see(o: Container, to: number, near: number): void {
    if (o.alpha !== to) o.alpha = this.toward(o.alpha, to, near);
    o.visible = o.alpha > 0;
  }
}
