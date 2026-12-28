// The light and the weight of a spin: the ruby that bursts, the light that lets each reel go, the lines of speed and the round of a running drum, what a blow does (the whole
// reel flashes, a bar of light runs up it, gold up the paper, sparks and dust to the sides, light up the hoops, the field gives), the symbols that may make a line. Every piece
// is made once and stands in one of three layers, so that a blow costs no draw call more: `behind` and `over` are drawn with the symbols, `glare`
// (added to the picture) lies over them inside the field, `air` with the lamps. What happens only writes how old a piece is; `step` moves it.
import { Container, type Sprite, Texture } from "pixi.js";
import { tex } from "../../core/assets";
import { ONE, reelsLook } from "../../design/parts/reels";
import { rushLook } from "../../design/parts/reelsRush";
import { spinLook } from "../../design/parts/reelsSpin";
import { approach, bell, clamp01, lerp, mod, outCubic, outQuad, smooth, TAU } from "../../fx/curves";
import { Flickers } from "../../fx/flicker";
import { Emitter, fly, scaled } from "../../fx/particles";
import { blit } from "../../ui/pixi/painter";
import { ember } from "./ember";
import { lightTex } from "./lights";
import { bake, blink, burst, down, middle, spr, tapRing, whiteLight } from "./parts";
import { type Cell, LID, type Reel } from "./reel";

const L = spinLook, N = L.colors, G = reelsLook.console, B = L.blow, H = L.hope, P = L.press, U = L.rush, C = L.climb, REELS = reelsLook.cols.length, ARCHED = reelsLook.arch.bulbs.length;
const EDGES = reelsLook.edges, SIDES = [-1, 1] as const;
/** a piece that is not on: its age */
const OFF = -1;

export interface SpinHost {
  reels: readonly Reel[];
  sparks: Emitter;
  bulbs: readonly Sprite[];
}

const washTex = (): Texture => bake("rl:spinWash", 8, 256, (c) => { // not-look: a strip to be stretched
  c.fillStyle = down(c, 0, 256, B.wash.stops); // not-look: all of it
  c.fillRect(0, 0, 8, 256); // not-look: as above
}, 1); // not-look: a unit left off the picture's clear edge
const lineTex = (): Texture => bake("rl:spinRush", U.w * 2, U.h, (c) => {
  const w = U.w * 2, g = down(c, 0, U.h, L.rushStops);
  c.fillStyle = g;
  // a drawn-out drop: thin at the top, round and soft at the foot
  for (let i = 0; i < U.w; i++) {
    c.globalAlpha = 1 / U.w;
    c.beginPath();
    c.ellipse(w / 2, U.h / 2, (w / 2) * (1 - i / U.w), U.h / 2, 0, 0, TAU);
    c.fill();
    c.globalAlpha = 2 / U.w;
  }
});

/** the round of a running drum: dark where it turns away over the top and under the foot, a little at its sides */
const duskTex = (): Texture => bake("rl:spinDusk", 128, 384, (c) => { // not-look: a small picture to be stretched
  const D = L.dusk, w = 128, h = 384; // not-look: all of it
  for (let x = 0; x < w; x++) {
    const side = D.side * Math.abs((2 * x + 1) / w - 1) ** 3, g = c.createLinearGradient(0, 0, 0, h);
    for (const [at, a] of D.stops) g.addColorStop(at, `rgba(${D.color},${1 - (1 - a) * (1 - side)})`);
    c.fillStyle = g;
    c.fillRect(x, 0, 1, h);
  }
}, 1); // not-look: a unit left off the picture's clear edge

/** the dark box a hopeful symbol shines in: near black inside, a double gold edge, a leaf with a ruby on each corner */
const boxTex = (h: number): Texture => bake(`rl:spinBox:${h}`, H.box.w, h, (c) => {
  const { w, r, pad, line, fill, edge, rim, seat, thread, groove, inner, leaf } = H.box;
  const lined = (inset: number, width: number, style: string | CanvasGradient): void => {
    c.beginPath();
    c.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, Math.max(1, r + pad - inset));
    c.lineWidth = width;
    c.strokeStyle = style;
    c.stroke();
  };
  const gold = down(c, 0, h, edge);
  c.beginPath();
  c.roundRect(pad, pad, w - 2 * pad, h - 2 * pad, r);
  c.fillStyle = down(c, 0, h, fill);
  c.fill();
  // the velvet is deeper at its edges
  c.save();
  c.clip();
  c.strokeStyle = `rgba(${rim.color},${rim.a})`;
  for (let i = 1; i <= rim.n; i++) {
    c.lineWidth = (2 * rim.far * i) / rim.n;
    c.stroke();
  }
  c.restore();
  lined(pad, seat.line, seat.color);
  lined(pad + (line + groove.line) / 2, groove.line, groove.color);
  lined(pad + line / 2 + groove.line + inner.line / 2, inner.line, inner.color);
  lined(pad, line, gold);
  lined(pad - thread.up, thread.line, thread.color);
  const T = leaf.tongue, at = pad + leaf.in;
  for (const [x, y] of [[at, at], [w - at, at], [at, h - at], [w - at, h - at]] as const) {
    const sx = x < w / 2 ? 1 : -1, sy = y < h / 2 ? 1 : -1;
    // widest at the leaf, out to a point along the line
    const tongue = (dx: number, dy: number, wide: number, to: number): void => {
      const mid = lerp(T.from, to, 0.4); // not-look: where it bends in
      c.beginPath();
      c.moveTo(x + dx * T.from + dy * wide, y + dy * T.from + dx * wide);
      c.quadraticCurveTo(x + dx * mid + dy * wide, y + dy * mid + dx * wide, x + dx * to, y + dy * to);
      c.quadraticCurveTo(x + dx * mid - dy * wide, y + dy * mid - dx * wide, x + dx * T.from - dy * wide, y + dy * T.from - dx * wide);
      c.fill();
    };
    for (const [style, wide, to] of [[seat.color, T.wide + T.seat, T.to + T.seat], [gold, T.wide, T.to], [thread.color, thread.line, T.to]] as const) {
      c.fillStyle = style;
      tongue(sx, 0, wide, to);
      tongue(0, sy, wide, to);
    }
    blit(c, "rl_col_joint", x - leaf.size / 2, y - leaf.size / 2, leaf.size, leaf.size);
  }
});

interface Light { box: readonly Sprite[]; t: number; k: number }
interface Hope { cell: Cell | null; /** its reel */ col: number; dark: Sprite; halo: Sprite; rays: Sprite; glint: Sprite; /** its own colour over it, with every beat of the wait */ flush: Sprite; t: number; more: number; /** how lit and how sure it is seen now: both come to where they are told to go */ lit: number; sure: number; held: boolean; out: number; y: number }
interface Drop { s: Sprite; y: number; v: number; far: number }

export class SpinFx {
  /** under the symbols, over them (both drawn as they are), added to the picture over them; with the lamps */
  readonly behind = new Flickers({ label: "spinBehind" });
  readonly over = new Container({ label: "spinOver" });
  readonly glare = new Flickers({ label: "spinGlare" });
  readonly air = new Container({ label: "spinAir" });
  readonly dust = new Emitter(false, true);
  private readonly washes: Light[];
  private readonly feet: Light[];
  private readonly rails: Light[];
  private readonly drops: Drop[][];
  private readonly dusks: Sprite[];
  /** the light that runs up the gold on both sides of each drum at speed */
  private readonly climbers: Sprite[];
  /** the flash of a whole reel, the bar that runs up it */
  private readonly sheets: Light[];
  private readonly bars: Light[];
  private readonly hopes: Hope[];
  private readonly core = middle(whiteLight());
  private readonly star = spr("rl_vd_burst");
  private readonly rings = [middle(tapRing()), middle(tapRing())];
  /** s since the press for the reels that are not let go yet; how many have been */
  private goT: number = OFF;
  private gone = 0;
  private pressT: number = OFF;
  private readonly lamps = new Float32Array(REELS);
  private quick = false;
  /** how much gold rushes by: more on a chance won with the gears */
  private gilt = 1;
  /** how hard the reels are driven («Завод»): more and wider lines */
  heat = 0;
  /** how fast all of it runs, 0..1 (windFx.ts); how far the light that climbs the bars has come */
  pace = 0;
  private climbed = 0;
  /** it was wound to the top in this spin */
  private wound = false;
  private emberT = 0;
  private gap = 0;
  private top = 0;
  private foot = 0;
  private cell = 0;
  private gemX = 0;
  private gemY = 0;
  private clock = 0;
  /** what may make a line: how it is counted */
  private used = 0;
  /** how high the lights behind them burn, 0..1 */
  private fuel = 1;
  /** the fourth reel is waited for; how much of its own light it turns in, 0..1: there is no dusk on it */
  private waited = false;
  lone = 0;
  /** how far the winners step back from the frame of the wait, 0..1 */
  push = 0;
  private jolt = 0;
  private joltT: number = OFF;
  private joltS = 1;
  /** how far the field has given now */
  sag = 0;

  constructor(private readonly h: SpinHost) {
    const gold = (s: Sprite, tint: number): Sprite => {
      s.tint = tint;
      s.visible = false;
      return s;
    };
    this.dusks = reelsLook.cols.map((_, i) => {
      const s = blink(duskTex(), EDGES[i]);
      s.anchor.set(0);
      s.visible = false;
      return s;
    });
    this.washes = reelsLook.cols.map((_, i) => {
      const s = gold(blink(washTex(), EDGES[i]), 0xffffff); // not-look: no tint
      s.anchor.set(0, 1);
      return { box: [s], t: OFF, k: 1 };
    });
    this.hopes = Array.from({ length: H.most }, () => ({ cell: null, col: 0, dark: gold(blink(Texture.EMPTY), 0xffffff), halo: gold(blink(ember()), 0xffffff), rays: gold(blink("rl_vd_burst"), 0xffffff), glint: gold(blink(tex("fx_glint")), N.white), flush: gold(blink("rl_glow"), N.white), t: OFF, more: 0, lit: 0, sure: 0, held: false, out: 0, y: 0 })); // not-look: no tint
    this.behind.addChild(...this.washes.map((w) => w.box[0]), ...this.hopes.map((o) => o.dark), ...this.hopes.map((o) => o.halo), ...this.hopes.map((o) => o.rays));
    this.sheets = reelsLook.cols.map((x) => ({ box: [gold(blink(lightTex("sheet"), x), B.sheet.tint)], t: OFF, k: 1 }));
    this.bars = reelsLook.cols.map((x) => ({ box: [gold(blink(lightTex("bar"), x), B.bar.tint)], t: OFF, k: 1 }));
    const runs = new Flickers({ label: "spinRuns" });
    runs.addChild(...this.dusks);
    this.drops = reelsLook.cols.map(() => Array.from({ length: U.n }, (_, i) => {
      const s = gold(blink(lineTex()), i % 2 ? N.rose : N.gold);
      s.anchor.set(0.5, 1);
      runs.addChild(s);
      return { s, y: 0, v: 1, far: i % 2 ? U.a : U.gold };
    }));
    this.climbers = EDGES.map((x, i) => {
      const s = gold(blink(lightTex("comet"), x), C.tints[i]);
      s.setSize(C.w, C.h);
      s.scale.y *= -1;
      runs.addChild(s);
      return s;
    });
    this.over.addChild(runs, this.dust, ...this.sheets.map((l) => l.box[0]), ...this.bars.map((l) => l.box[0]));
    this.feet = reelsLook.cols.map((x) => ({ box: [gold(blink("rl_glow", x), N.ember), gold(blink(whiteLight(), x), N.white), gold(blink("rl_vd_burst", x), 0xffffff)], t: OFF, k: 1 })); // not-look: no tint
    this.rails = EDGES.map((x) => ({ box: [gold(blink("rl_glow", x), N.gold), gold(blink(whiteLight(), x), N.white)], t: OFF, k: 1 }));
    this.glare.addChild(...this.feet.flatMap((f) => f.box), ...this.rails.flatMap((r) => r.box), ...this.hopes.map((o) => o.flush), ...this.hopes.map((o) => o.glint));
    for (const s of this.glare.children) s.blendMode = "add";
    this.core.tint = N.emerald;
    this.star.tint = N.mint;
    for (const o of this.rings) o.tint = N.emerald;
    this.air.addChild(this.core, this.star, ...this.rings);
    for (const o of this.air.children) {
      o.blendMode = "add";
      o.visible = false;
    }
    for (const c of [this.behind, this.over, this.glare, this.air]) c.eventMode = "none";
  }
  /** `foot`: where the console begins */
  place(top: number, foot: number): void {
    this.top = top;
    this.foot = foot;
    this.cell = (foot + G.over - top) / REELS;
    const box = boxTex(Math.max(1, Math.round(this.cell / H.box.step)) * H.box.step);
    for (const o of this.hopes) o.dark.texture = box;
    this.gemX = G.gem.x * G.k;
    this.gemY = foot + G.gem.y * G.k;
    this.washes.forEach((w, i) => {
      w.box[0].y = foot + L.foot[i];
      w.box[0].width = EDGES[i + 1] - EDGES[i];
    });
    this.dusks.forEach((s, i) => {
      s.y = top - reelsLook.paper.above;
      s.setSize(EDGES[i + 1] - EDGES[i], foot + reelsLook.field.down - s.y);
    });
    const from = top - reelsLook.paper.above, tall = foot + reelsLook.field.down - from;
    this.sheets.forEach((l, i) => {
      l.box[0].position.set((EDGES[i] + EDGES[i + 1]) / 2, from + tall / 2);
      l.box[0].setSize(EDGES[i + 1] - EDGES[i], tall);
    });
    this.bars.forEach((l, i) => {
      l.box[0].x = (EDGES[i] + EDGES[i + 1]) / 2;
      l.box[0].setSize(EDGES[i + 1] - EDGES[i], B.bar.h);
    });
    this.feet.forEach((f, i) => {
      for (const s of f.box) s.y = foot + L.foot[i];
    });
    for (const s of this.air.children) s.position.set(this.gemX, this.gemY);
  }

  // ---- what happens ----
  /** The ruby is pressed: it bursts, and the reels are let go one after another. */
  launch(quick: boolean, gap: number, charged = false): void {
    this.quick = quick;
    for (const r of this.h.reels) r.brisk = quick;
    this.gilt = charged ? L.charged.rush : 1;
    this.gap = gap;
    this.wound = false;
    this.used = 0;
    for (const o of this.hopes) this.quit(o);
    this.pressT = -P.at;
    this.goT = 0;
    this.gone = 0;
    for (const reel of this.drops) for (const d of reel) d.y = OFF;
  }
  private flight(): number {
    const M = this.quick ? L.reel.quick : L.reel;
    return M.pullS + M.holdS;
  }
  /** the magic has come to the reel `i`: it is let go */
  private kick(i: number): void {
    const x = reelsLook.cols[i], y = this.foot + L.foot[i], k = B.quick;
    this.flare(this.feet[i], k);
    this.flash(i, k, N.rose);
    this.flare(this.rails[i], k);
    this.flare(this.rails[i + 1], k);
    this.lamps[i] = 1;
    this.shake(-L.recoil.up[i] * (this.quick ? L.recoil.quick : 1), 0);
    if (!this.quick) burst(this.h.sparks, x, y, P.sparks);
  }
  private flash(i: number, k: number, tint: number): void {
    this.sheets[i].box[0].tint = tint;
    this.flare(this.sheets[i], k);
  }
  private flare(l: Light, k: number): void {
    l.t = 0;
    l.k = k;
    for (let i = 0; i < l.box.length; i++) l.box[i].visible = true;
  }
  /** The reel `i` has struck: each one harder than the one before; `power`: a share of it (a drum that has only dropped into its place). */
  blow(i: number, power = 1): void {
    const x = reelsLook.cols[i], y = this.foot + L.foot[i], k = power * B.power[i] * (this.quick ? B.quick : this.waited ? B.waited : 1), S = B.streaks, D = B.dust, E = B.embers, heavy = this.wound;
    this.flare(this.feet[i], k);
    this.flare(this.washes[i], Math.min(1, k));
    this.flash(i, this.quick ? B.sheet.quick : Math.min(1, k + 0.1), B.sheet.tint); // not-look: the weakest is seen too
    this.flare(this.bars[i], Math.min(1, k + 0.1)); // not-look: as above
    this.flare(this.rails[i], k);
    this.flare(this.rails[i + 1], k);
    this.lamps[i] = 1;
    this.shake(B.jolt.y * k * (heavy ? B.wound.jolt : 1), 0);
    if (this.quick && i === REELS - 1) this.chord();
    for (const side of SIDES) {
      const at = x + side * (EDGES[i + 1] - EDGES[i]) * S.side;
      for (let n = 0, m = scaled(S.n * k * (heavy ? B.wound.sparks : 1)); n < m; n++) {
        const a = -Math.PI / 2 + side * lerp(S.out[0], S.out[1], Math.random()), v = lerp(S.vMin, S.vMax, Math.random()) * Math.sqrt(k);
        this.h.sparks.add({ art: S.arts[0], x: at, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: S.g, drag: S.drag, size: lerp(S.sizeMin, S.sizeMax, Math.random()), life: lerp(S.lifeMin, S.lifeMax, Math.random()), fade: S.fade, align: true, tint: heavy && n % 2 ? B.wound.tint : 0xffffff }); // not-look: no tint
      }
      for (let n = 0, m = scaled(E.n * k * (this.quick ? B.quick : heavy ? B.wound.sparks : 1)); n < m; n++) {
        const a = -Math.PI / 2 + side * lerp(E.out[0], E.out[1], Math.random()), v = lerp(E.vMin, E.vMax, Math.random()) * Math.sqrt(k);
        this.h.sparks.add({ art: "rl_glow", x: at, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: E.g, drag: E.drag, vr: 0, size: lerp(E.sizeMin, E.sizeMax, Math.random()), life: lerp(E.lifeMin, E.lifeMax, Math.random()), fade: E.fade, tint: n % 2 ? (heavy ? B.wound.tint : N.rose) : N.gold });
      }
      if (!this.quick) for (let n = 0, m = scaled(D.n * k * (heavy ? B.wound.dust : 1)); n < m; n++)
        this.dust.add({ art: "rl_smoke", x: at, y: y - D.up * Math.random(), vx: side * D.v * (0.3 + Math.random()), vy: -D.up * 2 * Math.random(), g: -D.up, drag: D.drag, size: lerp(D.size, D.sizeMax, Math.random()) * k, life: D.life, fade: D.fade, grow: D.grow, alpha: D.a, tint: D.tint }); // not-look: not one like another
    }
  }
  /** nothing has come: as the symbols spring up again, `wait` s from now, a soft light runs up the reels, one after another */
  breeze(wait: number): void {
    this.airT = -wait;
    this.aired = 0;
  }
  private airT = 0;
  private aired: number = REELS;
  private breath(dt: number): void {
    const S = L.reel.shrug;
    if (this.aired === REELS) return;
    this.airT += dt;
    // a spin that has begun meanwhile has its own light
    if (this.h.reels[this.aired].speed > 0) return void (this.aired = REELS);
    if (this.airT >= this.aired * S.reel) this.flare(this.bars[this.aired++], S.light);
  }
  /** the last blow of a quick spin: all the reels answer it together, each in its own light */
  private chord(): void {
    const Q = B.chord;
    for (let c = 0; c < REELS; c++) {
      this.flash(c, Q.k, L.jewel[this.h.reels[c].row(Q.row).id]);
      this.flare(this.bars[c], Q.k);
      this.flare(this.feet[c], Q.k);
      this.lamps[c] = 1;
    }
    for (let e = 0; e < EDGES.length; e++) this.flare(this.rails[e], Q.k);
  }
  /** The field gives by `y` units and comes back; the greater of two blows is seen. */
  shake(y: number, s: number): void {
    if (this.joltT !== OFF && Math.abs(y) < Math.abs(this.sag)) return;
    this.jolt = y;
    this.joltS = Math.max(B.jolt.s, s / 6); // not-look: s: how long until it stands again, six times the way down
    this.joltT = 0;
  }
  /** `cell` may stand on a line: gold behind it and a leap, `more` 0..1 how much; it goes out by itself unless it is `held`. `y`: where it will rest */
  hope(cell: Cell, y: number, more: number, held: boolean, wait = 0): void {
    let o = this.hopes.find((q) => q.cell === cell && q.t !== OFF);
    if (!o) {
      o = this.hopes[this.used++ % this.hopes.length];
      this.quit(o);
    }
    if (!o.cell) o.sure = more;
    o.lit *= 1 - o.out;
    o.cell = cell;
    o.flush.tint = L.jewel[cell.id];
    o.col = EDGES.findIndex((x) => x > cell.x) - 1;
    o.y = y;
    o.t = -wait;
    o.more = more;
    o.held = held;
    o.out = 0;
  }
  /** gently releases every held hope glow so it fades out cleanly */
  fadeHopes(): void {
    for (let i = 0; i < this.hopes.length; i++) this.hopes[i].held = false;
  }
  /** the light of a win has come for this one: it lets it go */
  pass(cell: Cell): void {
    for (let i = 0; i < this.hopes.length; i++) if (this.hopes[i].cell === cell) this.hopes[i].held = false;
  }
  /** the wait is over: they stand in their places again, at once */
  release(): void {
    this.push = 0;
    for (const o of this.hopes) if (o.cell && o.col < REELS - 1) o.cell.x = reelsLook.cols[o.col];
  }
  private quit(o: Hope): void {
    if (o.cell && o.t !== OFF) {
      o.cell.pivot.y = 0;
      o.cell.scale.set(ONE.x);
    }
    o.t = OFF;
    o.lit = o.out = 0;
    o.cell = null;
    o.dark.visible = o.halo.visible = o.rays.visible = o.glint.visible = o.flush.visible = false;
  }

  // ---- every frame ----
  /** `beat`: how much what is held swells now, 0..1; `wait`: the fourth reel is waited for (after it they burn evenly, until the win takes them) */
  step(dt: number, beat: number, wait: boolean): void {
    this.clock += dt;
    this.waited = wait;
    if (this.heat > B.wound.from) this.wound = true;
    this.fuel = approach(this.fuel, wait ? beat : 1, H.rate * 2, dt);
    this.pressed(dt);
    this.lit(dt);
    this.rush(dt);
    this.hoped(dt, beat);
    this.breath(dt);
    this.dust.step(dt * 1000); // not-look: it counts in ms
    this.sag = 0;
    if (this.joltT !== OFF) {
      this.joltT += dt;
      const u = this.joltT / this.joltS;
      // down in a moment, back slower and slower
      this.sag = this.jolt * u * Math.exp(1 - u);
      if (u > 9) this.joltT = OFF; // not-look: as good as still
    }
  }
  private pressed(dt: number): void {
    if (this.pressT !== OFF) {
      const before = this.pressT, t = (this.pressT += dt), C = P.core, S = P.star, R = P.ring, u = clamp01(t / C.s), s = clamp01(t / S.s);
      if (t >= 0 && before < 0) {
        for (const o of this.air.children) o.visible = true;
        fly(this.h.sparks, P.streaks, this.gemX, this.gemY, this.quick ? P.n / 2 : P.n);
        burst(this.h.sparks, this.gemX, this.gemY, P.sparks);
      }
      this.core.scale.set(C.k * (0.5 + 0.5 * outCubic(u))); // not-look: it swells from its middle
      this.core.alpha = C.a * (1 - u) ** 2;
      this.star.scale.set(lerp(S.from, S.k, outCubic(s)));
      this.star.rotation = S.turn * s;
      this.star.alpha = S.a * (1 - s) ** 1.5; // not-look: quick at first
      let on = u < 1 || s < 1;
      for (let i = 0; i < this.rings.length; i++) {
        const o = this.rings[i], q = clamp01((t - i * R.lag) / R.s);
        o.scale.set(lerp(R.from, R.to, outCubic(q)));
        o.alpha = q > 0 ? R.a * (1 - q) ** 2 : 0;
        on ||= q < 1;
      }
      if (!on) {
        this.pressT = OFF;
        for (const o of this.air.children) o.visible = false;
      }
    }
    if (this.goT === OFF) return;
    this.goT += dt;
    while (this.gone < REELS && this.goT >= this.flight() + this.gone * this.gap) this.kick(this.gone++);
    if (this.gone === REELS) this.goT = OFF;
  }
  private lit(dt: number): void {
    const W = B.wash, F = B.line, S = B.star, R = L.rail;
    for (let i = 0; i < this.washes.length; i++) {
      const w = this.washes[i], f = this.feet[i], s = w.box[0];
      if (w.t !== OFF) {
        w.t += dt;
        const u = w.t / W.s;
        s.height = W.h * lerp(W.from, 1, outCubic(u)) * Math.min(1, w.k + 0.2); // not-look: a weak one is not a low one
        s.alpha = Math.min(1, W.a * w.k) * clamp01(w.t / W.inS) * (1 - clamp01(u)) ** 1.6; // not-look: quick at first
        if (u >= 1) this.out(w);
      }
      this.flashed(this.sheets[i], this.bars[i], dt);
      if (f.t === OFF) continue;
      f.t += dt;
      const u = clamp01(f.t / F.s), v = clamp01(f.t / S.s), wide = lerp(0.35, 1, outCubic(u * 1.6)); // not-look: from the middle to the sides
      f.box[0].scale.set(F.w * wide, F.h * (1 + f.k));
      f.box[0].alpha = F.a * f.k * (1 - u);
      f.box[1].scale.set(F.heart[0] * wide, F.heart[1] * (1 + f.k) * (1 - u / 2));
      f.box[1].alpha = Math.min(1, f.k + 0.2) * (1 - u * u); // not-look: a weak one is still white
      f.box[2].scale.set(S.k * f.k * (0.5 + 0.5 * outCubic(v)));
      f.box[2].rotation = S.turn * v + i;
      f.box[2].alpha = S.a * (1 - v) * f.k;
      if (u >= 1 && v >= 1) this.out(f);
    }
    for (let i = 0; i < this.rails.length; i++) {
      const r = this.rails[i];
      if (r.t === OFF) continue;
      r.t += dt;
      const u = r.t / R.s, q = outQuad(u), y = lerp(this.foot + L.foot[0], this.top, q), a = R.a * r.k * (1 - clamp01(u)) ** 0.7 * Math.min(1, r.t * 30); // not-look: it lights up in two frames
      r.box[0].y = r.box[1].y = y;
      r.box[0].scale.set(R.w, R.h * (0.4 + bell(u) * 0.6)); // not-look: longest half way
      r.box[1].scale.set(R.w * R.heart * 0.5, R.h * R.heart); // not-look: the hoop is thin
      r.box[0].alpha = r.box[1].alpha = Math.min(1, a);
      if (u >= 1) this.out(r);
    }
    for (let i = 0; i < REELS; i++) {
      if (this.lamps[i] <= 0) continue;
      this.lamps[i] -= dt / B.lamps.s;
      const a = B.lamps.a * clamp01(this.lamps[i]) ** 2, b = this.h.bulbs, arch = ARCHED / REELS, own = (b.length - ARCHED) / REELS;
      for (let n = 0; n < arch; n++) b[arch * i + n].alpha = Math.max(b[arch * i + n].alpha, a);
      for (let n = 0; n < own; n++) {
        const l = b[ARCHED + own * i + n];
        l.alpha = Math.max(l.alpha, a);
      }
    }
  }
  /** a whole reel in light, the bar that runs up it */
  private flashed(sheet: Light, bar: Light, dt: number): void {
    const S = B.sheet, U = B.bar;
    if (sheet.t !== OFF) {
      sheet.box[0].alpha = S.a * sheet.k * (1 - outQuad(sheet.t / S.s));
      sheet.t += dt;
      if (sheet.t > S.s) this.out(sheet);
    }
    if (bar.t === OFF) return;
    bar.t += dt;
    const u = clamp01((bar.t - U.late) / U.s), s = bar.box[0];
    s.y = lerp(this.foot, this.top - U.h, 1 - 2 ** (-7 * u)); // not-look: quick at first, it slows at the arch
    s.alpha = U.a * bar.k * (1 - u ** 3);
    if (u >= 1) this.out(bar);
  }
  private out(l: Light): void {
    l.t = OFF;
    for (let i = 0; i < l.box.length; i++) l.box[i].visible = false;
  }
  /** the chance that is played for now burns on the counter: the arch's lamps run in to it, embers rise off its edge */
  private glow(dt: number): void {
    const E = L.charged.ember, C = reelsLook.arch.counter, A = L.charged.arch, b = this.h.bulbs, n = reelsLook.arch.bulbs.length, on = smooth(U.from, U.to, this.h.reels[REELS - 1].speed);
    for (let i = 0; i < n; i++) b[i].alpha = Math.max(b[i].alpha, on * lerp(A.low, 1, Math.max(0, Math.sin(this.clock * A.w + Math.abs(i - (n - 1) / 2) * A.step)) ** 2));
    this.emberT += dt;
    if (this.emberT < E.every) return;
    this.emberT = 0;
    const side = Math.random() < 0.5 ? -1 : 1;
    this.h.sparks.add({ art: "rl_glow", x: C.x + side * lerp(E.x[0], E.x[1], Math.random()), y: C.y - E.y, vx: side * E.v * Math.random(), vy: -E.up * (0.4 + Math.random()), g: 0, size: lerp(E.size, E.sizeMax, Math.random()), life: E.life, fade: E.fade, sway: E.sway, tint: N.gold }); // frame-ok: an ember is born // not-look: they differ
  }
  /** one after another they run up the columns, against the stream, as quickly as the reels are driven. `v`: how fast the drum beside it runs */
  private climb(i: number, v: number): void {
    const s = this.climbers[i], k = smooth(C.from, C.to, v), u = mod(this.climbed - i * C.lag, 1) / C.way;
    s.visible = k > 0 && u < 1;
    if (!s.visible) return;
    s.y = lerp(this.foot + C.h / 2, this.top - C.h / 2, u);
    s.alpha = C.a * k;
  }
  /** the lines of speed: as strong as the reel is quick, they fall past the symbols */
  private rush(dt: number): void {
    if (this.gilt > 1 && this.h.reels[REELS - 1].speed > U.from) this.glow(dt);
    const low = this.foot + L.foot[0] + U.h;
    this.climbed += dt / (this.quick ? C.quick : lerp(rushLook.climb[0], rushLook.climb[1], this.pace));
    for (let i = 0; i < REELS; i++) {
      const v = this.h.reels[i].speed, k = smooth(U.from, U.to, v), all = this.drops[i], dusk = this.dusks[i], own = i === REELS - 1 ? 1 - this.lone : 1;
      this.climb(i + 1, v);
      if (!i) this.climb(0, v);
      dusk.alpha = L.dusk.a * smooth(L.dusk.from, L.dusk.to, v) * own * (1 - rushLook.smear.dusk * this.pace);
      dusk.visible = dusk.alpha > 0;
      for (let n = 0; n < all.length; n++) {
        const d = all[n];
        if (d.s.visible !== k > 0) d.s.visible = k > 0;
        if (k <= 0) continue;
        if (d.y === OFF || d.y > low) {
          const first = d.y === OFF;
          d.v = 1 + U.vary * Math.random();
          d.y = first ? lerp(this.top, low, Math.random()) : this.top - U.up * Math.random();
          d.s.x = lerp(EDGES[i] + U.edge, EDGES[i + 1] - U.edge, Math.random());
          // rose at rest, gold and amber as the watch drives them
          d.s.tint = n % 2 ? (this.heat > U.gilt ? N.ember : N.rose) : N.gold;
        }
        d.y += v * U.v * d.v * dt * 3; // not-look: three to a CSS px
        d.s.y = d.y;
        d.s.alpha = Math.min(1, d.far * (this.gilt + U.heat * this.heat) * k);
        d.s.scale.y = U.wide * k;
        d.s.scale.x = (this.gilt > 1 ? L.charged.wide : ONE.x) + this.heat;
      }
    }
  }
  private hoped(dt: number, beat: number): void {
    const J = H.leap;
    for (let i = 0; i < this.hopes.length; i++) {
      const o = this.hopes[i], c = o.cell;
      if (o.t === OFF && !c) continue;
      if (!c) continue;
      o.t += dt;
      if (o.t < 0) continue;
      if (!o.held && o.t > (o.more > H.pair ? 0 : H.pairS)) o.out += dt / H.outS;
      if (o.out >= 1 && o.t > J.at + J.s) {
        this.quit(o);
        continue;
      }
      o.lit = Math.min(1, o.lit + dt / (3 * H.inS));
      o.sure = approach(o.sure, o.more, H.rate, dt);
      const on = clamp01(3 * o.lit) * clamp01(1 - o.out), a = on * lerp(H.pair, 1, o.sure), k = 1 + H.breath * beat, grow = outCubic(o.lit); // not-look: it opens three times as long as it lights up
      o.dark.visible = o.halo.visible = o.rays.visible = true;
      const back = o.held && o.col < REELS - 1 ? outQuad(Math.min(1, this.push)) : 0, less = 1 - L.tense.push.k * back;
      if (back > 0) c.x = reelsLook.cols[o.col] - L.tense.push.x[o.col] * back;
      const wide = EDGES[1] * H.box.k * less, tall = this.cell * H.box.k * less, open = lerp(H.box.from, 1, grow);
      // in the first row it begins under the counter: its two upper leaves are seen whole
      const cap = Math.max(0, LID - (o.y - (tall * open) / 2));
      o.dark.setSize(wide * open, tall * open - cap);
      o.dark.position.set(c.x, o.y + cap / 2);
      o.dark.alpha = on * H.box.a;
      o.halo.position.set(c.x, o.y);
      o.rays.position.set(c.x, o.y);
      o.halo.setSize(wide * H.ember.kx * grow * k, tall * H.ember.ky * grow * k);
      o.rays.scale.set(H.rays * grow * k * less);
      o.rays.rotation = this.clock * H.turn + i;
      // it burns lower and higher with the heart of the wait
      o.halo.alpha = a * lerp(H.low, H.high, Math.max(this.fuel, o.held ? beat : 0));
      o.rays.alpha = a * H.rayA;
      const F = H.flush, lit = back > 0 ? beat * lerp(F.a[0], F.a[1], Math.min(1, this.push)) : o.held ? beat * F.a[0] : 0;
      o.flush.visible = lit > 0;
      if (lit > 0) {
        o.flush.position.set(c.x, o.y);
        o.flush.scale.set(F.k * less);
        o.flush.alpha = lit;
      }
      const g = o.t / H.glint.s;
      o.glint.visible = g < 1;
      if (g < 1) {
        o.glint.position.set(c.x + this.h.reels[0].x / 2, o.y - this.h.reels[0].x / 2); // not-look: the corner of the symbol
        o.glint.scale.set(H.glint.k * bell(g));
        o.glint.rotation = g;
      }
      // it is pressed by the blow, leaps, lands soft
      const t = o.t - J.at, u = clamp01(t / J.s), up = bell(u), press = u > J.down ? bell((u - J.down) / (1 - J.down)) : 0; // not-look: it gives a little as it comes down
      if (t < 0 || (u >= 1 && (!o.held || (beat <= 0 && !back)))) {
        if (u >= 1) c.pivot.y = 0;
        continue;
      }
      const big = 1 + (J.k + J.kMore * o.more) * up + (o.held && u >= 1 ? L.tense.pulse * beat : 0) - (1 - less) - (1 - H.box.sym) * back;
      // under the arch there is no room over it: it leaps at the player and down, the counter never cuts it
      c.pivot.y = Math.min((J.up + J.upMore * o.more) * up, Math.max(-J.down1 * up, o.y - c.half * big - LID));
      c.scale.set(big + J.squash * press * 0.5, big - J.squash * press * 0.5);
    }
  }
}
