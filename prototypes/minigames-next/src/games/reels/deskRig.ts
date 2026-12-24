// The parts of the console that move: the clockwork behind its buttons, the tassels, the rope and the beads that run along its arch, the small stones, the scrolls, the petals round the ruby.
// Where they stand: design/parts/reelsDeskRig.ts; how they move with what the reels do: deskMoves.ts. All of them are sprites and two small meshes in the run of the console's own pictures; nothing is made after the constructor.
import { Container, Sprite } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { movesLook } from "../../design/parts/reelsDeskMoves";
import { rigLook } from "../../design/parts/reelsDeskRig";
import { lerp, mixTint, TAU } from "../../fx/curves";
import { DeskMoves } from "./deskMoves";
import { part, spr } from "./parts";
import { Curve, Strand } from "./strand";

const L = rigLook, D = reelsLook.console, P = movesLook.petals, X = D.gem.x, NEAR = 0.01; // not-look: a light nobody sees
/** both sides of the console: the left one as it is told, the right one in the mirror */
const SIDES = [1, -1] as const;
const mirror = (x: number, side: 1 | -1): number => X + side * (x - X);
/** what is told for the left side, for both of them */
const both = <T, U>(of: readonly T[], make: (t: T, side: 1 | -1) => U): U[] => SIDES.flatMap((side) => of.map((t) => make(t, side)));

interface Wheel { s: Sprite; /** which reel turns it */ reel: number; /** rad a tooth of its train turns it by */ step: number; off: number }

export class DeskRig {
  /** behind the plates: the clockwork; then the arch with what runs along it and hangs from it; round the ruby, under its ring; the lights, added over it all */
  readonly works = new Container({ label: "works" });
  readonly arch = new Container({ label: "deskArch" });
  readonly crown = new Container({ label: "petals" });
  readonly lights = new Container({ label: "rigLights" });
  readonly moves: DeskMoves;
  private readonly wheels: Wheel[];
  private readonly petals: Sprite[];
  private readonly curls: Sprite[];
  private readonly tassels: Sprite[];
  private readonly gems: Sprite[];
  private readonly sparks: Sprite[];
  private readonly rope: Strand;
  private readonly beads: Strand;
  private readonly bow = (u: number): number => this.moves.string(u);
  constructor() {
    const { works, arch, crown, lights } = this, last = reelsLook.cols.length - 1;
    this.wheels = both(L.wheels, (w, side) => {
      const s = spr(w.art, mirror(w.x, side), w.y, w.k);
      s.tint = w.tint;
      return { s, reel: side > 0 ? w.train : last - w.train, step: (side * w.dir * TAU) / w.teeth, off: (w.off * TAU) / w.teeth };
    });
    works.addChild(...this.wheels.map((w) => w.s));
    this.tassels = both(L.tassels, (t, side) => {
      const s = spr("rl_dk_tassel", mirror(t.x, side), t.y, t.k);
      s.anchor.set(0.5, 0);
      return s;
    });
    const curve = new Curve(L.arch);
    this.beads = new Strand("rl_dk_bead", curve, L.beads.h, L.beads.over, X);
    this.rope = new Strand("rl_dk_rope", curve, L.rope.h, L.rope.over, X);
    const base = spr("rl_dk_arch");
    base.anchor.set(0);
    base.y = D.baseY;
    this.gems = both(L.gems, (g, side) => spr("rl_wa_loz", mirror(g.x, side), g.y, g.k));
    this.curls = both(L.curls, (c, side) => {
      const s = spr("rl_dk_curl", mirror(c.x, side), c.y, c.k);
      s.anchor.set(L.eye.x, L.eye.y);
      s.scale.x *= side;
      return s;
    });
    arch.addChild(...this.tassels, this.beads, base, this.rope, ...this.gems, ...this.curls);
    const Q = L.petals;
    this.petals = Array.from({ length: Q.n }, (_, i) => {
      const s = new Sprite(part(Q.art[i % 2]));
      s.anchor.set(0.5, 1);
      return s;
    });
    // the inner ring's smaller ones stand between the outer ones, behind them
    crown.addChild(...this.petals.filter((_, i) => i % 2), ...this.petals.filter((_, i) => !(i % 2)));
    const stars = both(L.stars, ([x, y], side) => ({ x: mirror(x, side), y }));
    this.sparks = [...this.gems.map((g) => {
      const s = spr("rl_glow", g.x, g.y);
      s.tint = L.spark.rubyTint;
      return s;
    }), ...stars.map(({ x, y }) => {
      const s = spr("rl_twinkle", x, y);
      s.tint = L.spark.tint;
      return s;
    })];
    for (const s of this.sparks) s.blendMode = "add";
    lights.addChild(...this.sparks);
    this.moves = new DeskMoves({
      x: X, reels: reelsLook.cols.map((x) => x / D.k), petals: Q.n, curls: both(L.curls, (c, side) => [mirror(c.x, side), c.side] as const), tassels: this.tassels.map((t) => t.x), gems: this.sparks.map((s) => s.x),
    });
    this.pose();
  }
  /** `dusk`: how dark the console is under what stands over the reels */
  step(dt: number, pace: number, hits: number, gone: number, dusk: number): void {
    this.moves.step(dt, pace, hits, gone);
    this.pose(1 - dusk);
  }
  private pose(lit = 1): void {
    const { moves: m, wheels, petals, curls, tassels, gems, sparks } = this, Q = L.petals, S = L.spark;
    for (let i = 0; i < wheels.length; i++) wheels[i].s.rotation = wheels[i].off + wheels[i].step * m.trains.x[wheels[i].reel];
    for (let i = 0; i < petals.length; i++) {
      const s = petals[i], r = i % 2, a = (i / petals.length) * TAU + m.rings[r], u = Math.max(0, Math.min(1.25, (m.petals.x[i] + 1) / 2)), far = Q.r[r] + lerp(P.out[0], P.out[1], u), k = Q.k[r]; // not-look: from shut to wide open, and a little over it
      s.position.set(X + far * Math.sin(a), D.gem.y - far * Math.cos(a));
      s.rotation = a;
      s.scale.set(k, k * lerp(P.long[0], P.long[1], u));
      s.tint = mixTint(P.shut, 0xffffff, Math.min(1, u * 2)); // not-look: no tint; from the middle on it is in full light
    }
    this.rope.run(m.rope.x[0], m.hum > 0.05 ? this.bow : null); // not-look: nobody sees less
    this.beads.run(m.rope.x[0] * movesLook.rope.beads);
    for (let i = 0; i < curls.length; i++) {
      const c = L.curls[i % L.curls.length], side = i < L.curls.length ? 1 : -1;
      curls[i].rotation = side * (c.turn + c.side * m.curls.x[i]);
    }
    for (let i = 0; i < tassels.length; i++) {
      const k = L.tassels[i % L.tassels.length].k, W = movesLook.swing;
      tassels[i].rotation = Math.max(-W.most, Math.min(W.most, m.tassels.x[i]));
      tassels[i].scale.y = k * (1 + Math.max(-W.cord.most, Math.min(W.cord.most, m.cords.x[i])));
    }
    for (let i = 0; i < sparks.length; i++) {
      const a = m.glow(i) * lit, s = sparks[i], ruby = i < gems.length;
      s.visible = a > NEAR;
      if (ruby) gems[i].scale.set(L.gems[i % L.gems.length].k * (1 + movesLook.gems.k * a));
      if (!s.visible) continue;
      s.alpha = a;
      s.scale.set((ruby ? S.ruby : S.k) * (0.5 + 0.5 * a)); // not-look: half as big as it goes out
    }
  }
}
