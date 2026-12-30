// The parts of the console that move: the clockwork, the great dial and the drapes behind its buttons; the scallops and tassels under its arch, the rope and the beads that run along it, its lamps, stars, end stones
// and scrolls; the petals and the ring of lamps round the ruby. Where they stand: design/parts/reelsDeskRig.ts; how they move with what the reels do: deskMoves.ts. All of them are sprites and two small meshes in
// the run of the console's own pictures; nothing is made after the constructor.
import { Container, Sprite } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { movesLook } from "../../design/parts/reelsDeskMoves";
import { rigLook } from "../../design/parts/reelsDeskRig";
import { clamp01, lerp, mixTint, TAU } from "../../fx/curves";
import { DeskMoves } from "./deskMoves";
import { part, spr, swapArt } from "./parts";
import { Curve, Strand } from "./strand";

const L = rigLook, D = reelsLook.console, P = movesLook.petals, X = D.gem.x, Y = D.gem.y, NEAR = 0.01, ALL = reelsLook.cols.length; // not-look: a light nobody sees
type Spot = readonly [number, number, number];
/** a part, how it leans at rest, which side it is on (1: the left one, as it is told; -1: its mirror) */
interface Piece { s: Sprite; lean: number; side: 1 | -1 }
interface Spark { s: Sprite; k: number; a: number }

const mirror = (x: number, side: number): number => X + side * (x - X);
/** on both sides, from left to right; a mirrored picture is turned over */
function pair(art: ArtName, spots: readonly Spot[], ax = 0.5, ay = 0.5): Piece[] {
  const make = ([x, y, lean]: Spot, side: 1 | -1): Piece => {
    const s = spr(art, mirror(x, side), y);
    s.anchor.set(ax, ay);
    s.scale.x = side;
    s.rotation = side * lean;
    return { s, lean, side };
  };
  return [...spots.map((p) => make(p, 1)), ...[...spots].reverse().map((p) => make(p, -1))];
}
/** what stands from its upper left corner */
function flat(art: ArtName, x: number, y: number): Sprite {
  const s = spr(art, x, y);
  s.anchor.set(0);
  return s;
}
const sprites = (of: readonly Piece[]): Sprite[] => of.map((p) => p.s);

export class DeskRig {
  /** from the back: the clockwork and the cloth, the seats of the plates; the arch with all that runs along it and hangs from it; the petals; the ring round the ruby; the lights, added over it all */
  readonly works = new Container({ label: "works" });
  readonly arch = new Container({ label: "deskArch" });
  readonly crown = new Container({ label: "petals" });
  readonly ring = new Container({ label: "ring" });
  readonly lights = new Container({ label: "rigLights" });
  readonly moves: DeskMoves;
  private readonly dial = spr("rl_dk_num", X, Y);
  private readonly wheels: { s: Sprite; art: ArtName; /** which reel turns it */ reel: number; /** rad a tooth of its train turns it by */ step: number }[];
  private readonly drapes: Piece[];
  private readonly far: Piece[];
  private readonly seats: { s: Sprite; art: ArtName }[];
  private readonly leaves: Piece[];
  private readonly knot: Sprite;
  private readonly archImg: Sprite;
  private readonly footImg: Sprite;
  private readonly lozs: Piece[];
  private readonly ringImg: Sprite;
  private readonly scallops = pair("rl_dk_scallop", L.scallops, 0.5, 0);
  private readonly rosettes = pair("rl_dk_rosette", L.rosettes, 0.5, L.hang);
  private readonly tassels = pair("rl_dk_tassel", L.tassels, 0.5, L.loop);
  private readonly scrolls = pair("rl_dk_scroll", L.scrolls, L.eye.x, L.eye.y);
  private readonly stones = pair("rl_dk_stone", L.stones);
  private readonly stars = pair("rl_dk_star", L.stars);
  /** the stars, then the end stones: they flip over */
  private readonly coins = [...this.stars, ...this.stones];
  private readonly rope = new Strand("rl_dk_rope", new Curve(L.rope.path), L.rope.h, X);
  private readonly beads = new Strand("rl_dk_bead", new Curve(L.beads.path), L.beads.h, X);
  /** the arch's lamps as they burn, over the dark ones of its picture; the same round the ruby, with their light */
  private readonly lit: Sprite[];
  private readonly lamps: Sprite[];
  private readonly shine: Sprite[];
  private readonly halo = new Container({ label: "halo" });
  private readonly petals: Sprite[];
  private readonly rubies: Sprite[];
  private readonly sparks: Spark[];
  /** those of the sparks that go round with the rubies: from this one on */
  private readonly round: number;
  private demo = false;
  private readonly bow = (u: number): number => this.moves.string(u);

  constructor(/** the lights of the arch's lamps */ private readonly bulbs: readonly Sprite[]) {
    const { works, arch, crown, ring, lights, halo } = this, Q = L.petals, R = L.lamps, U = L.rubies, S = L.spark, far = (this.far = pair("rl_dk_star_back", L.far));
    this.wheels = [1, -1].flatMap((side) => L.wheels.map((w) => {
      const s = spr(w.art, mirror(w.x, side), w.y);
      return { s, art: w.art, reel: side > 0 ? w.train : ALL - 1 - w.train, step: (side * w.dir * TAU) / w.teeth };
    }));
    this.drapes = pair("rl_dk_drape", [[L.drape.x, L.drape.y, 0]], 0, 0);
    this.seats = L.seats.map(([art, x, y]) => ({ s: spr(art, x, y), art }));
    this.leaves = pair("rl_dk_orn", L.leaves);
    this.knot = spr("rl_dk_ruby", L.knot[0], L.knot[1]);
    works.addChild(
      this.dial, ...this.wheels.map((w) => w.s), ...sprites(far), ...sprites(this.drapes), flat("rl_dk_shade", L.shade.x, L.shade.y), ...sprites(this.scallops), ...sprites(this.tassels),
      ...this.seats.map((q) => q.s), ...sprites(this.leaves), this.knot,
    );
    this.lit = this.bulbs.map((b) => spr("rl_dk_bulb", b.x, b.y));
    this.archImg = flat("rl_dk_arch", 0, D.baseY);
    this.lozs = pair("rl_dk_loz", L.stones);
    this.footImg = flat("rl_dk_foot", 0, L.foot);
    // the middle star and the middle rosette stand on the ruby's own line: its petals cover them
    arch.addChild(
      this.archImg, this.beads, ...sprites(this.rosettes), this.rope, ...sprites(this.stars), ...sprites(this.scrolls), ...sprites(this.lozs), ...sprites(this.stones),
      flat("rl_dk_shade2", L.shade2.x, L.shade2.y), ...this.lit, this.footImg,
    );
    this.petals = Array.from({ length: Q.n }, (_, i) => {
      const s = new Sprite(part(Q.art[i % 2]));
      s.anchor.set(0.5, 1);
      return s;
    });
    this.rubies = Array.from({ length: U.n }, () => spr("rl_dk_ruby"));
    crown.addChild(...this.petals.filter((_, i) => i % 2), ...this.petals.filter((_, i) => !(i % 2)), ...this.rubies);
    // round the ruby
    const about = (art: ArtName, k: number): Sprite[] => Array.from({ length: R.n }, (_, i) => {
      const a = (i / R.n) * TAU;
      return spr(art, R.r * Math.sin(a), -R.r * Math.cos(a), k);
    });
    this.lamps = about("rl_dk_bulb", R.k);
    this.shine = about("rl_glow", R.glow);
    ring.position.set(X, Y);
    halo.position.set(X, Y);
    this.ringImg = spr("rl_dk_ring");
    ring.addChild(this.ringImg, ...this.lamps);
    halo.addChild(...this.shine);
    for (const s of this.shine) {
      s.tint = R.tint;
      s.blendMode = "add";
    }
    const spark = (art: ArtName, K: { readonly k: number; readonly tint: number }) => (x: number, y: number): Spark => {
      const s = spr(art, x, y, K.k);
      s.tint = K.tint;
      s.blendMode = "add";
      return { s, k: K.k, a: 0 };
    };
    const on = (of: readonly Piece[], make: (x: number, y: number) => Spark): Spark[] => of.map((p) => make(p.s.x, p.s.y));
    this.sparks = [...on(this.stars, spark("rl_twinkle", S.star)), ...on(this.stones, spark("rl_glow", S.stone)), ...on(far, spark("rl_twinkle", S.far)), spark("rl_glow", S.knot)(L.knot[0], L.knot[1])];
    this.round = this.sparks.length;
    this.sparks.push(...this.rubies.map(() => spark("rl_glow", S.ruby)(X, Y)));
    lights.addChild(halo, ...this.sparks.map((k) => k.s));
    const xs = (of: readonly Piece[]): number[] => of.map((p) => p.s.x);
    this.moves = new DeskMoves({
      x: X, reels: reelsLook.cols.map((x) => x / D.k), petals: Q.n, curls: xs(this.scrolls), tassels: xs(this.tassels), scallops: xs(this.scallops), coins: xs(this.coins), gems: this.sparks.map((k) => k.s.x), lamps: R.n,
    });
    this.pose(1);
  }
  /** Switches the console rig between warm gold and cold brushed-silver demo mode (leaving the right tickets seat warm gold). */
  setDemo(on: boolean): void {
    if (this.demo === on) return;
    this.demo = on;
    swapArt(this.dial, "rl_dk_num", on);
    for (let i = 0; i < this.wheels.length; i++) swapArt(this.wheels[i].s, this.wheels[i].art, on);
    for (let i = 0; i < this.far.length; i++) swapArt(this.far[i].s, "rl_dk_star_back", on);
    for (let i = 0; i < this.drapes.length; i++) swapArt(this.drapes[i].s, "rl_dk_drape", on);
    for (let i = 0; i < this.scallops.length; i++) swapArt(this.scallops[i].s, "rl_dk_scallop", on);
    for (let i = 0; i < this.tassels.length; i++) swapArt(this.tassels[i].s, "rl_dk_tassel", on);
    // seats[1] is the right-side tickets cradle: keep it warm gold as the conversion focal point
    for (let i = 0; i < this.seats.length; i++) if (i !== 1) swapArt(this.seats[i].s, this.seats[i].art, on);
    for (let i = 0; i < this.leaves.length; i++) swapArt(this.leaves[i].s, "rl_dk_orn", on);
    swapArt(this.knot, "rl_dk_ruby", on);
    swapArt(this.archImg, "rl_dk_arch", on);
    swapArt(this.footImg, "rl_dk_foot", on);
    swapArt(this.ringImg, "rl_dk_ring", on);
    swapArt(this.rope, "rl_dk_rope", on);
    swapArt(this.beads, "rl_dk_bead", on);
    for (let i = 0; i < this.rosettes.length; i++) swapArt(this.rosettes[i].s, "rl_dk_rosette", on);
    for (let i = 0; i < this.stars.length; i++) swapArt(this.stars[i].s, "rl_dk_star", on);
    for (let i = 0; i < this.scrolls.length; i++) swapArt(this.scrolls[i].s, "rl_dk_scroll", on);
    for (let i = 0; i < this.lozs.length; i++) swapArt(this.lozs[i].s, "rl_dk_loz", on);
    for (let i = 0; i < this.stones.length; i++) swapArt(this.stones[i].s, "rl_dk_stone", on);
    for (let i = 0; i < this.petals.length; i++) swapArt(this.petals[i], L.petals.art[i % 2], on);
    for (let i = 0; i < this.rubies.length; i++) swapArt(this.rubies[i], "rl_dk_ruby", on);
    this.lights.visible = !on;
    if (on) {
      for (let i = 0; i < this.lit.length; i++) this.lit[i].visible = false;
      for (let i = 0; i < this.lamps.length; i++) this.lamps[i].visible = false;
    }
  }
  /** `dusk`: how dark the console is under what stands over the reels */
  step(dt: number, pace: number, hits: number, gone: number, dusk: number): void {
    this.moves.step(dt, pace, hits, gone);
    this.pose(1 - dusk);
  }
  private pose(light: number): void {
    const { moves: m, wheels, scrolls, coins, tassels, drapes } = this;
    this.dial.rotation = Math.max(-movesLook.dial.most, Math.min(movesLook.dial.most, m.dial.x[0]));
    for (let i = 0; i < wheels.length; i++) wheels[i].s.rotation = wheels[i].step * m.trains.x[wheels[i].reel];
    this.cloth();
    for (let i = 0; i < tassels.length; i++) {
      tassels[i].s.rotation = m.tassels.angle(i);
      tassels[i].s.scale.y = m.tassels.long(i);
      drapes[i].s.rotation = L.drape.lean * m.tassels.angle(i);
    }
    this.rope.run(m.rope.x[0], m.hum > 0.05 ? this.bow : null); // not-look: nobody sees less
    this.beads.run(m.rope.x[0] * movesLook.rope.beads);
    for (let i = 0; i < scrolls.length; i++) scrolls[i].s.rotation = scrolls[i].side * (scrolls[i].lean + m.curls.x[i]);
    // a coin that turns over is seen by its width
    for (let i = 0; i < coins.length; i++) coins[i].s.scale.x = coins[i].side * Math.cos(m.coins.x[i]);
    this.flower();
    this.burn(light);
  }
  private cloth(): void {
    const { scallops, rosettes, moves: m } = this, V = m.valance, half = rosettes.length / 2;
    for (let i = 0; i < scallops.length; i++) {
      const { s, side, lean } = scallops[i];
      s.rotation = side * lean + V.angle(i);
      s.scale.y = V.long(i);
    }
    for (let i = 0; i < rosettes.length; i++) {
      // between two scallops: it goes with both; the two sides have one scallop more each than rosettes
      const at = i < half ? i : i + 1, { s, side, lean } = rosettes[i];
      s.rotation = side * lean + V.angle(at) + V.angle(at + 1);
    }
  }
  private flower(): void {
    const { petals, rubies, sparks, moves: m } = this, Q = L.petals, U = L.rubies, n = petals.length;
    for (let i = 0; i < n; i++) {
      const s = petals[i], r = i % 2, a = (i / n) * TAU + m.rings[r], u = Math.max(-1, Math.min(1.3, m.petals.x[i])), v = u + 1, far = Q.r[r] + (u < 0 ? lerp(P.out[0], P.out[1], v) : lerp(P.out[1], P.out[2], u)); // not-look: from shut to wide open, and a little over it
      s.position.set(X + far * Math.sin(a), Y - far * Math.cos(a));
      s.rotation = a;
      s.scale.y = u < 0 ? lerp(P.long[0], P.long[1], v) : lerp(P.long[1], P.long[2], u);
      s.tint = mixTint(P.shut, 0xffffff, Math.min(1, v)); // not-look: no tint
    }
    for (let i = 0; i < rubies.length; i++) {
      const s = rubies[i], a = ((i + 0.5) / U.n) * TAU + m.rings[0], x = X + U.r * Math.sin(a), y = Y - U.r * Math.cos(a), o = this.round + i; // not-look: between two petals
      s.position.set(x, y);
      s.scale.set(U.k * (1 + movesLook.gems.k * m.glow(o)));
      sparks[o].s.position.set(x, y);
    }
  }
  private burn(light: number): void {
    const { sparks, stones, lit, bulbs, lamps, shine, moves: m } = this, first = this.stars.length;
    if (this.demo) {
      for (let i = 0; i < lit.length; i++) lit[i].visible = false;
      for (let i = 0; i < lamps.length; i++) lamps[i].visible = false;
      return;
    }
    for (let i = 0; i < sparks.length; i++) {
      const { s, k } = sparks[i], a = m.glow(i) * light;
      s.visible = a > NEAR;
      if (!s.visible) continue;
      s.alpha = a;
      s.scale.set(k * (0.5 + 0.5 * a)); // not-look: half as big as it goes out
    }
    for (let i = 0; i < stones.length; i++) stones[i].s.scale.y = 1 + movesLook.gems.k * 0.4 * m.glow(first + i); // not-look: a great stone swells less than a small one
    // the lamps' own lights are set anew every frame (machine.ts)
    for (let i = 0; i < lit.length; i++) this.lamp(lit[i], clamp01((bulbs[i].alpha *= m.dim) * D.lampK));
    this.halo.rotation = this.ring.rotation;
    for (let i = 0; i < lamps.length; i++) {
      const a = m.lamps[i];
      this.lamp(lamps[i], a);
      this.lamp(shine[i], a * L.lamps.a * light);
    }
  }
  private lamp(s: Sprite, a: number): void {
    s.visible = a > NEAR;
    s.alpha = a;
  }
}
