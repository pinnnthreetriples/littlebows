// What fills the air of a big win: lights thrown off a blow's rim, rockets, paper out of the corners, dust and glints. All of it goes into the
// theatre's own two emitters; nothing here is a sprite.
import { reelsLook } from "../../../design/parts/reels";
import { bigLook } from "../../../design/parts/reelsBig";
import { lerp, TAU } from "../../../fx/curves";
import { Emitter, scaled } from "../../../fx/particles";
import { rnd } from "./flying";

const L = bigLook.streak, R = bigLook.blow.rim, F = bigLook.fire, D = bigLook.dust, Z = bigLook.twinkle, P = bigLook.paper, H = bigLook.hundred, W = reelsLook.stage.w;
const pick = <T>(all: readonly T[]): T => all[Math.floor(Math.random() * all.length)];

export class Air {
  /** where the show's middle is on the stage; how big it is drawn; how far it is drawn out; half the field's height */
  x = 0;
  y = 0;
  k = 1;
  half = 1;
  /** rockets on their way up: where each opens, when, its colour */
  private readonly up = Array.from({ length: F.most }, () => ({ x: 0, y: 0, t: 0, tint: 0, near: false }));
  private readonly owed = { dust: 0, glint: 0, fire: 0, draught: 0, burn: 0 };
  private salvo = 0;
  /** one of so many opens before the words, but high at a side */
  private next = 0;
  /** how many have opened */
  opened = 0;
  /** rockets and paper that fly behind the words and the number: the show's own two emitters, about its middle */
  readonly fires = new Emitter(true, true);
  readonly papers = new Emitter(false, true);
  /** `sparks`, `flakes`: the theatre's, before everything */
  constructor(private readonly sparks: Emitter, private readonly flakes: Emitter) {}
  clear(): void {
    this.owed.dust = this.owed.glint = this.owed.fire = this.owed.draught = this.owed.burn = this.salvo = 0;
    for (const r of this.up) r.t = 0;
    this.fires.clear();
    this.papers.clear();
  }
  /** lights that fly from a blow's rim, up and to the sides: they cover neither its letters nor the sum under it; `k`: how wide the rim is; `behind`: other words stand over it, they fly behind them */
  spray(x: number, y: number, n: number, k: number, behind = false): void {
    const to = behind ? this.fires : this.sparks, ox = behind ? 0 : this.x, oy = behind ? 0 : this.y;
    for (let i = 0, m = scaled(n); i < m; i++) {
      const a = ((i + Math.random()) / m) * TAU, c = Math.cos(a), s = Math.sin(a), q = s > R.down ? -s : s, v = rnd(L.vMin, L.vMax);
      to.add({ art: "rl_fm_streak", x: ox + x + c * R.x * k * this.k, y: oy + y + q * R.y * this.k, vx: c * v, vy: q * v * lerp(R.flat, 1, Math.abs(q)), g: L.g, drag: L.drag, size: rnd(L.sizeMin, L.sizeMax), life: rnd(L.lifeMin, L.lifeMax), fade: L.fade, align: true });
    }
  }
  /** a few lights that jump off the number's two ends */
  edge(y: number, n: number): void {
    for (let i = 0, m = scaled(n); i < m; i++) {
      const d = i % 2 ? 1 : -1, v = rnd(L.vMin, L.vMax) / 2;
      this.sparks.add({ art: "rl_fm_streak", x: this.x + d * Z.sumW * this.k, y: this.y + y + rnd(-1, 1) * Z.sumH * this.k, vx: d * v, vy: rnd(-1, 1) * v, g: L.g, drag: L.drag, size: L.sizeMin, life: L.lifeMin, fade: L.fade, align: true }); // not-look: to either side
    }
  }
  hundred(y: number): void {
    this.edge(y, H.streaks);
  }
  /** lights that are drawn into a point at `y`; `rate`: how many a second */
  draught(dt: number, y: number, rate: number): void {
    const S = bigLook.draught, { owed } = this;
    for (owed.draught += (dt * rate * scaled(100)) / 100; owed.draught >= 1; owed.draught--) {
      const a = rnd(S.fan[0], S.fan[1]), v = S.from / S.s;
      this.sparks.add({ art: "rl_fm_streak", x: this.x + Math.cos(a) * S.from, y: this.y + y + Math.sin(a) * S.from, vx: -Math.cos(a) * v, vy: -Math.sin(a) * v, g: 0, size: rnd(S.size, S.sizeMax), life: S.s, fade: S.fade, align: true });
    }
  }
  /** so many rockets go up one after another */
  fire(n: number): void {
    this.salvo += n;
    this.owed.fire = F.lag;
  }
  /** no more rockets go up: it is all going away */
  hold(): void {
    this.salvo = 0;
  }
  private launch(): void {
    const r = this.up.find((o) => o.t <= 0), U = F.up, near = this.next++ % F.front === 1, [x, y] = near ? F.near : [F.x, F.y];
    if (!r) return;
    r.near = near;
    r.x = rnd(x[0], x[1]) * (Math.random() < 0.5 ? -1 : 1);
    r.y = rnd(y[0], y[1]) * this.k;
    r.t = U.s;
    r.tint = pick(F.tints);
    this.fires.add({ art: "rl_fm_streak", tint: r.tint, x: r.x, y: r.y + U.from, vy: -U.from / U.s, vx: 0, g: 0, size: U.size, life: U.s, fade: F.fade * 9, align: true }); // not-look: it is bright to its end
  }
  private open(px: number, py: number, tint: number, near: boolean): void {
    this.opened++;
    // its lines never lie over the letters: of one that is near only the glints fly before them
    const { fires } = this, front = near ? this.sparks : fires, turn = Math.random(), x = px, y = py, ox = near ? this.x : 0, oy = near ? this.y : 0;
    fires.add({ art: "rl_vd_burst", tint, alpha: F.flashA, x, y, g: 0, vr: 0, size: F.flash, grow: 0.5, life: 0.4, fade: 3 }); // not-look: a short flash
    for (let i = 0, n = scaled(F.n); i < n; i++) {
      const a = (i / n) * TAU + turn, v = F.v * (i % 2 ? 1 : 0.6) * rnd(0.92, 1.05); // not-look: two rings, not quite even
      fires.add({ art: "rl_fm_streak", tint, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: F.g, drag: F.drag, size: rnd(F.size, F.sizeMax), life: F.life * rnd(0.7, 1), fade: F.fade, align: true }); // not-look: a share of the look's life
    }
    for (let i = 0, n = scaled(F.glints); i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0, F.vMin);
      front.add({ art: "fx_glint", tint, x: ox + x, y: oy + y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: F.g / 2, drag: F.drag / 2, size: F.glint * rnd(0.5, 1), life: F.life * 1.4, fade: F.fade, vr: 3 }); // not-look: a glint outlives the streaks
    }
  }
  /** paper out of both lower corners */
  paper(n: number): void {
    for (let i = 0, m = scaled(n); i < m; i++) {
      // most of it flies behind the words; what is before them stays at the sides
      const d = i % 2 ? 1 : -1, near = i % P.front < 2, a = -Math.PI / 2 - d * (near ? P.side * Math.random() : P.lean + rnd(-P.spread, P.spread)), v = rnd(P.vMin, P.v);
      (near ? this.flakes : this.papers).add({ art: P.arts[i % P.arts.length], x: (near ? this.x : 0) + (d * W) / 2, y: (near ? this.y : 0) + this.half, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: P.g, drag: P.drag, size: rnd(P.size, P.sizeMax), life: P.life * rnd(0.7, 1), fade: P.fade, vf: rnd(-P.flip, P.flip), sway: near ? 0 : P.sway, vr: rnd(-3, 3) }); // not-look: they do not go out together
    }
  }
  /** the fire behind the number of the show `i`: its middle, half its width */
  burn(dt: number, i: number, y: number, half: number): void {
    const S = bigLook.sum.fire, { owed } = this;
    for (owed.burn += (dt * S.rate[i] * scaled(100)) / 100; owed.burn >= 1; owed.burn--) this.fires.add({ art: "rl_glow", tint: pick(S.tints[i]), x: rnd(-half, half), y: y + rnd(-S.h, S.h) * this.k, vx: rnd(-S.side, S.side), vy: -S.up * rnd(0.5, 1), g: 0, size: rnd(S.size, S.sizeMax) * this.k, grow: S.grow, life: S.life, fade: S.fade, alpha: S.a }); // frame-ok: a tongue is born
  }
  /** what never stops while it lasts: dust, glints on the letters (at `title`) and round the number (at `sum`), rockets; `dust`, `every`: how much of it (0: none) */
  step(dt: number, dust: number, title: number, sum: number, every: number): void {
    const { owed, sparks, up } = this;
    owed.dust += (dt * dust * scaled(100)) / 100;
    for (; owed.dust >= 1; owed.dust--) {
      const u = Math.random();
      sparks.add({ art: "rl_glow", tint: pick(D.tints), x: rnd(0, W), y: this.y + rnd(-1, 1) * this.half, vx: rnd(-D.v, D.v), vy: -D.up * Math.random(), g: 0, size: lerp(D.size, D.sizeMax, u * u), life: D.life, fade: D.fade, alpha: D.a * (1 - u * D.soft) }); // frame-ok: a light is born
    }
    owed.glint += dust > 0 ? dt : 0;
    if (owed.glint > Z.every) {
      owed.glint = 0;
      const high = Math.random() < 0.6; // not-look: more of them on the title
      sparks.add({ art: "fx_glint", x: this.x + rnd(-1, 1) * (high ? Z.w : Z.sumW) * this.k, y: this.y + (high ? title + rnd(-Z.h, Z.h) * this.k : sum + (Math.random() < 0.5 ? -Z.sumH : Z.sumH) * this.k), g: 0, size: rnd(Z.size, Z.sizeMax), grow: Z.grow, life: Z.life, fade: Z.fade, vr: Z.turn }); // frame-ok: a glint is born
    }
    if (this.salvo > 0 || every > 0) {
      owed.fire += dt;
      if (owed.fire > (this.salvo > 0 ? F.lag : every)) {
        owed.fire = 0;
        this.salvo = Math.max(0, this.salvo - 1);
        this.launch();
      }
    }
    this.fires.step(dt * 1000);
    this.papers.step(dt * 1000);
    for (let i = 0; i < up.length; i++) {
      const r = up[i];
      if (r.t > 0 && (r.t -= dt) <= 0) this.open(r.x, r.y, r.tint, r.near);
    }
  }
}
