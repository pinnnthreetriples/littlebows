// The arch with «WIN» out of its parts: the band with its rope, beads, stars, rosettes and bulbs, the swags behind it, the palmettes and scrolls on it, the wings, the crown and the great ruby over the board with the word,
// the plate the counter turns in. Where they stand: design/parts/reelsArch.ts; how they move with what the reels do: archMoves.ts. All of them are sprites and two small meshes; nothing is made after the constructor.
// The console is put together the same way (deskRig.ts) and lends its rope, bead, star, rosette, scroll, palmette and bulb.
import { Container, Rectangle, type Sprite, Texture } from "pixi.js";
import type { ArtName } from "../../design/art";
import { reelsLook } from "../../design/parts/reels";
import { archLook as L } from "../../design/parts/reelsArch";
import { archMoves as P } from "../../design/parts/reelsArchMoves";
import type { Moment } from "../../design/parts/reelsDeskMoves";
import { approach, clamp01, lerp, mixTint, mod } from "../../fx/curves";
import { ArchMoves, type Limbs } from "./archMoves";
import type { Glint } from "./glint";
import { middle, part, spr } from "./parts";
import { Curve, Strand } from "./strand";

const X = L.x, R = reelsLook.arch, S = L.spark, WIDE = reelsLook.stage.w, NEAR = 0.01, CON = L.con; // not-look: a light nobody sees
type Spot = readonly [number, number, number];
interface Pin { readonly x: number; readonly y: number }
/** a part, how it leans as it is painted, its side (1: the left one, as it is told; -1: its mirror), its size */
interface Piece { s: Sprite; lean: number; side: 1 | -1; k: number }
/** a light on a part: where on it, how big */
interface Spark { s: Sprite; k: number; on: Piece; x: number; y: number }

const mirror = (x: number, side: number): number => X + side * (x - X);
/** on both sides, from left to right; a mirrored picture is turned over (`over`: the left one is, for it is painted for the right side) */
function pair(art: ArtName, spots: readonly Spot[], pin: Pin = { x: 0.5, y: 0.5 }, k = 1, over = 1): Piece[] {
  const make = ([x, y, lean]: Spot, side: 1 | -1): Piece => {
    const s = pinned(art, mirror(x, side), y, pin, k);
    s.scale.x = side * over * k;
    s.rotation = side * lean;
    return { s, lean, side, k };
  };
  return [...spots.map((p) => make(p, 1)), ...[...spots].reverse().map((p) => make(p, -1))];
}
function pinned(art: ArtName, x: number, y: number, pin: Pin, k = 1): Sprite {
  const s = spr(art, x, y, k);
  s.anchor.set(pin.x, pin.y);
  return s;
}
const CORNER: Pin = { x: 0, y: 0 };
const flat = (art: ArtName, [x, y]: readonly [number, number]): Sprite => pinned(art, x, y, CORNER);
const stand = (art: ArtName, [x, y]: readonly [number, number]): Sprite => spr(art, x, y);
const sprites = (of: readonly Piece[]): Sprite[] => of.map((p) => p.s);
const xs = (of: readonly Piece[]): number[] => of.map((p) => p.s.x);

export class ArchRig {
  /** from the back: the shadow and the velvet, the swags, the band and what runs along it; its middle, which gives under a blow: the plate with the counter, the board, the crest */
  readonly body = new Container({ label: "archBody" });
  private readonly core = new Container({ label: "archCore" });
  /** the bulbs as they burn, with the dark glasses over them: beside the arch, so that they keep their light as the room goes dark round the last reel */
  readonly lamps = new Container({ label: "archLamps" });
  /** the lights over it, all added: its bulbs' first (the lamps of the theatre play them), then the sparks */
  readonly lights = new Container({ label: "archLights" });
  readonly bulbs: Sprite[] = R.bulbs.map(([x, y]) => {
    const s = spr("rl_glow", x, y, L.bulb.k);
    s.tint = L.bulb.tint;
    return s;
  });
  readonly moves: ArchMoves;
  private readonly shade = flat("rl_ar_shade", L.shade);
  private readonly cloth = flat("rl_ar_cloth", L.cloth);
  private readonly band = flat("rl_ar_band", L.band);
  /** the two ends of the band alone, of the same picture */
  private readonly tips = [0, 1].map((right) => {
    const t = part("rl_ar_band"), f = t.frame, w = L.ends.band, k = w / t.orig.width, s = middle(new Texture({ source: t.source, frame: new Rectangle(f.x + (right ? f.width * (1 - k) : 0), f.y, f.width * k, f.height), orig: new Rectangle(0, 0, w, t.orig.height) }), right ? WIDE - w : 0, L.band[1]);
    s.anchor.set(0);
    return s;
  });
  private readonly swags = pair("rl_ar_swag", L.swags.at, L.swags.pin);
  private readonly rope = new Strand("rl_dk_rope", new Curve(L.rope.path), L.rope.h, X);
  private readonly row = new Curve(L.beads.path);
  private readonly beads = new Strand("rl_dk_bead", this.row, L.beads.h, X);
  private readonly stars = pair("rl_dk_star", L.stars, undefined, CON.star);
  private readonly drops = pair("rl_dk_rosette", L.rosettes.at, { x: 0.5, y: L.rosettes.hang }, CON.rosette);
  private readonly scrolls = pair("rl_dk_scroll", L.scrolls.at, undefined, CON.scroll, -1);
  private readonly palms = pair("rl_ar_palm", L.palms.at, L.palms.pin);
  private readonly wings = pair("rl_ar_wing", L.wings.at, L.wings.pin);
  private readonly orns = pair("rl_dk_orn", L.orns, undefined, CON.orn);
  private readonly sides = pair("rl_ar_side", L.sides.at, L.sides.pin);
  private readonly plate = stand("rl_ar_plate", L.plate);
  private readonly board = stand("rl_ar_board", L.board);
  private readonly crown = pinned("rl_ar_crown", L.crown.x, L.crown.y, L.crown.pin);
  private readonly crest = stand("rl_ar_crest", L.crest);
  private readonly ruby = stand("rl_ar_ruby", L.ruby);
  /** the word and the same as it burns */
  private readonly word = pinned("rl_ar_win", L.word.x, L.word.y, L.word.pin);
  private readonly fire = pinned("rl_ar_lit", L.word.x, L.word.y, L.word.lit);
  /** the bulbs as they burn, over the dark ones of the band */
  private readonly lit = R.bulbs.map(([x, y]) => spr("rl_dk_bulb", x, y, CON.bulb));
  private readonly sparks: Spark[];
  private readonly red = spr("rl_glow", L.ruby[0], L.ruby[1]);
  private readonly wink = spr("rl_twinkle", L.ruby[0] + S.ruby.star.x, L.ruby[1] + S.ruby.star.y);
  /** what runs over the beads */
  private readonly runs = Array.from({ length: 2 * P.glints.n }, () => spr("rl_twinkle"));
  /** the light of the word as it is slammed */
  private readonly flash = spr("rl_glow", L.word.x, L.board[1]);
  private readonly spot = new Float32Array(2);
  /** units along the rope and the beads to where the ends stop */
  private readonly inner: { rope: number; beads: number };
  /** only the ends of the arch are seen */
  private ends = false;
  /** how much the word burns, 0..1 */
  private burnt = 0;
  private burnT = 0;
  private readonly bow = (u: number): number => this.moves.string(u);

  constructor(counter: Container, /** what lies over its bulbs and is not its own */ covers: Container) {
    const { body, core, lights } = this;
    core.addChild(
      ...sprites(this.wings), this.plate, ...sprites(this.orns), counter, this.board, ...sprites(this.sides), stand("rl_ar_shade_front", L.shadeFront), this.crown, this.crest, this.ruby, this.word, this.fire,
    );
    body.addChild(
      this.shade, this.cloth, ...sprites(this.swags), this.band, ...this.tips, this.beads, this.rope, ...sprites(this.stars), ...sprites(this.drops), ...sprites(this.scrolls), ...sprites(this.palms), core,
    );
    this.lamps.addChild(...this.lit, covers);
    for (const s of this.tips) s.visible = false;
    this.fire.visible = false;
    const spark = (art: ArtName, k: number, tint: number, x = 0, y = 0) => (on: Piece): Spark => {
      const s = spr(art, on.s.x, on.s.y);
      s.tint = tint;
      return { s, k, on, x, y };
    };
    const gem = (g: { readonly x: number; readonly y: number; readonly k: number }): ((on: Piece) => Spark) => spark("rl_glow", g.k, S.gem, g.x, g.y);
    this.sparks = [
      ...this.stars.map(spark("rl_twinkle", S.star.k, S.star.tint)), ...this.drops.map(spark("rl_glow", S.rosette.k, S.rosette.tint)), ...this.orns.map(spark("rl_glow", S.orn.k, S.orn.tint)),
      ...this.scrolls.map(gem(L.scrolls.gem)), ...this.palms.map(gem(L.palms.gem)), ...this.wings.map(gem(L.wings.gem)), ...this.sides.map(gem(L.sides.gem)),
    ];
    this.red.tint = S.ruby.tint;
    this.wink.tint = S.ruby.star.tint;
    this.flash.tint = P.word.flash.tint;
    for (const s of this.runs) s.tint = S.bead.tint;
    lights.addChild(...this.bulbs, ...this.sparks.map((k) => k.s), this.red, this.wink, ...this.runs, this.flash);
    for (const s of lights.children) s.blendMode = "add";
    this.flash.visible = false;
    this.moves = new ArchMoves({
      x: X, reels: reelsLook.cols, wings: xs(this.wings), palms: xs(this.palms), scrolls: xs(this.scrolls), sides: xs(this.sides), swags: xs(this.swags), drops: xs(this.drops), stars: xs(this.stars), gems: this.sparks.map((k) => k.on.s.x),
    });
    this.inner = { rope: this.along(new Curve(L.rope.path), L.ends.band), beads: this.along(this.row, L.ends.band) };
    this.pose(1);
  }
  /** units along the curve to where it passes `x` */
  private along(c: Curve, x: number): number {
    let d = 0;
    for (; d < c.long; d++) {
      c.point(d, 0, this.spot, 0);
      if (this.spot[0] >= x) break;
    }
    return d;
  }
  /** the arch without its middle (the discount's own sign hangs there), or whole again */
  strip(ends: boolean): void {
    this.ends = ends;
    const seen = (of: readonly Piece[]): void => of.forEach(({ s }) => (s.visible = !ends || Math.abs(s.x - X) > X - L.ends.parts));
    for (const c of [this.core, this.cloth, this.shade, this.band, this.red, this.wink]) c.visible = !ends;
    for (const s of this.tips) s.visible = ends;
    for (const of of [this.stars, this.drops, this.palms]) seen(of);
    for (const { s } of this.scrolls) s.visible = !ends;
    this.rope.reach = ends ? this.inner.rope : Infinity;
    this.beads.reach = ends ? this.inner.beads : Infinity;
    const shown = reelsLook.sale.sign.arch as readonly number[];
    this.bulbs.forEach((l, i) => (l.visible = !ends || shown.includes(i)));
    this.lit.forEach((l, i) => (l.renderable = !ends || Math.abs(R.bulbs[i][0] - X) > X - L.ends.parts));
  }
  /** the word burns as much as there is a win, 0..1: it is slammed on its board as the win comes, trembles like a flame, and goes out slowly */
  burn(dt: number, to: number): void {
    const F = R.sign, { fire, moves } = this;
    if (to > P.word.again && this.burnt < P.word.again && this.core.visible) moves.slam();
    this.burnT += dt;
    this.burnt = approach(this.burnt, to, to > this.burnt ? F.up : F.down, dt);
    fire.visible = this.burnt > 0.004; // not-look: nobody sees less
    fire.alpha = this.burnt * (1 - F.waver * (0.5 + 0.5 * Math.sin(this.burnT * F.w))); // not-look: from nothing to all of it
  }
  /** the light that runs over all the theatre begins its way here, `s` long */
  sheen(g: Glint, s: number): void {
    if (this.ends) return;
    const run = (o: Sprite): void => {
      const { x, y } = o.anchor, w = (0.5 - x) * o.texture.width * o.scale.x, h = (0.5 - y) * o.texture.height * o.scale.y, c = Math.cos(o.rotation), n = Math.sin(o.rotation); // not-look: its middle
      // a part is met as the light comes to its place, and is quicker to cross than all of the arch
      g.add(o.texture, o.x + w * c - h * n, o.y + w * n + h * c, o.scale.x, o.scale.y, s * 0.55 * (o.x / WIDE), s * 0.6, 1, o.rotation); // not-look: shares of its way
    };
    for (const o of [...this.tips, ...sprites(this.wings), ...sprites(this.palms), ...sprites(this.sides), this.board, this.crest, this.ruby, this.crown, this.word]) run(o);
  }
  /** how many pictures the light meets here */
  static readonly shines = 13; // not-look: a count
  /** `hits`: how many reels stand; `dusk`: how much of its light is left */
  step(dt: number, now: Moment, pace: number, hits: number, light: number): void {
    this.moves.now = now;
    this.moves.step(dt, pace, hits);
    this.pose(light);
  }
  private pose(light: number): void {
    const { moves: m, core, stars, drops, swags, ends } = this, B = P.body.most;
    core.y = Math.max(-B, Math.min(B, m.body.x[0]));
    for (let i = 0; i < swags.length; i++) {
      const { s, side, lean } = swags[i];
      s.rotation = side * lean + m.swags.angle(i);
      s.scale.y = m.swags.long(i);
    }
    this.rope.run(m.rope.x[0], m.hum > 0.05 ? this.bow : null); // not-look: nobody sees less
    this.beads.run(m.rope.x[0] * P.rope.beads);
    // a coin that turns over is seen by its width
    for (let i = 0; i < stars.length; i++) stars[i].s.scale.x = stars[i].side * stars[i].k * Math.cos(m.coins.x[i]);
    for (let i = 0; i < drops.length; i++) {
      const { s, side, lean, k } = drops[i];
      s.rotation = side * lean + m.drops.angle(i);
      s.scale.y = k * m.drops.long(i);
    }
    this.limb(this.wings, m.wings, -P.wing.turn, P.wing.k, P.wing.k);
    this.limb(this.palms, m.palms, -P.palm.turn, P.palm.wide, P.palm.tall);
    this.limb(this.scrolls, m.scrolls, P.scroll.turn, 0, 0);
    this.limb(this.sides, m.sides, -P.side.turn, 0, 0);
    this.head();
    this.burning(light);
    if (!ends) this.running(light);
  }
  /** a kind of carved parts: `turn`, `wide`, `tall`: what one spread wide has more of each (it leans away from the crest) */
  private limb(of: readonly Piece[], by: Limbs, turn: number, wide: number, tall: number): void {
    for (let i = 0; i < of.length; i++) {
      const { s, side, lean, k } = of[i], u = by.at(i);
      s.rotation = side * (lean - turn * u);
      if (wide) s.scale.set(side * k * (1 + wide * u), k * (1 + tall * u));
    }
  }
  /** the crown, the great ruby, the word */
  private head(): void {
    const { moves: m, crown, ruby, word, fire } = this, C = P.crown, H = P.heart, W = P.word, u = m.crown.at(0), up = P.hop.up * u;
    crown.y = L.crown.y - up;
    crown.rotation = P.hop.tilt * m.tilt.x[0];
    crown.scale.set(1 + P.hop.k * u * (C.most[1] - 1), 1 + P.hop.k * u); // not-look: it gets wider as it opens
    ruby.scale.set(1 + H.k * Math.min(1.2, m.heart)); // not-look: it stays in its bed
    ruby.tint = mixTint(0xffffff, H.dull, m.dull); // not-look: no tint
    const k = 1 + Math.max(-W.most / 2, Math.min(W.most, m.word.x[0])), y = L.word.y - W.down * Math.max(0, k - 1) / W.from; // not-look: it is lifted by as much as it is big
    word.scale.set(k);
    fire.scale.set(k);
    word.y = fire.y = y;
  }
  private burning(light: number): void {
    const { sparks, lit, bulbs, red, wink, flash, moves: m, core } = this, F = P.word.flash;
    for (let i = 0; i < sparks.length; i++) {
      const { s, k, on, x, y } = sparks[i], a = on.s.visible && (core.visible || on.s.parent !== core) ? m.glow(i) * light : 0;
      s.visible = a > NEAR;
      if (!s.visible) continue;
      // it goes where the stone goes with its part
      const o = on.s, c = Math.cos(o.rotation), n = Math.sin(o.rotation), px = x * o.scale.x, py = y * o.scale.y;
      s.position.set(o.x + px * c - py * n, o.y + px * n + py * c + (o.parent === core ? core.y : 0));
      s.alpha = a;
      s.scale.set(k * (0.55 + 0.45 * a)); // not-look: half as big as it goes out
    }
    // the bulbs' own lights are set anew every frame (machine.ts)
    for (let i = 0; i < lit.length; i++) this.dim(lit[i], clamp01(bulbs[i].alpha * L.bulb.lit));
    const h = Math.min(1.25, m.heart) * light, top = core.y; // not-look: a little over all of it
    red.y = L.ruby[1] + top;
    red.scale.set(S.ruby.k * (0.7 + 0.3 * h)); // not-look: smaller as it goes out
    red.alpha = Math.min(1, 0.85 * h); // not-look: the stone is seen through its light
    wink.y = L.ruby[1] + S.ruby.star.y + top;
    wink.scale.set(S.ruby.star.k * h);
    wink.alpha = clamp01(h * h);
    const u = clamp01(m.slammed / F.s);
    flash.visible = u < 1 && core.visible;
    flash.alpha = F.a * (1 - u) ** 2;
    flash.scale.set(F.k * lerp(0.6, 1.15, u), F.k * F.tall * lerp(0.6, 1, u)); // not-look: it runs out from behind the word
  }
  /** the lights over the beads: brightest on a bead, all but out between two */
  private running(light: number): void {
    const { runs, moves: m, row, spot, beads } = this, G = P.glints, long = row.long, pitch = L.beads.h, slid = m.rope.x[0] * P.rope.beads;
    for (let i = 0; i < runs.length; i++) {
      const s = runs[i], n = i >> 1, side = i % 2 ? 1 : -1, d = long - mod(m.glint + (n / G.n) * long, long), on = 0.5 + 0.5 * Math.cos(((d - slid) / pitch - 0.5) * 2 * Math.PI), a = m.bright * light * lerp(G.low, 1, on) * clamp01((long - d) / 60); // not-look: it comes out from under the crest
      s.visible = a > NEAR && beads.visible;
      if (!s.visible) continue;
      row.point(d, 0, spot, 0);
      s.position.set(side < 0 ? spot[0] : 2 * X - spot[0], spot[1]);
      s.alpha = a;
      s.scale.set(S.bead.k * (0.6 + 0.4 * on)); // not-look: a little smaller between two beads
    }
  }
  private dim(s: Sprite, a: number): void {
    s.visible = a > NEAR;
    s.alpha = a;
  }
}
