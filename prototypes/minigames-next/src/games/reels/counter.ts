// The arch's counter: digits on drums that hang on one shaft, a gear at each end of it, glass over them. At least four drums are always there, the row always in the
// middle; a place the sum has no digit for shows a nought stamped into its enamel. The drums have weight: they come after the number and swing as they stop. In place of a sum it can
// say a gift («−20%», a video, a key).
import { Container, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { winLook } from "../../design/parts/reelsWin";
import { revueLook } from "../../design/parts/reelsRevue";
import { approach, bell, clamp01, lerp, mixTint, outBack, outCubic, outQuad, TAU } from "../../fx/curves";
import { Digits, digitAt, long, Roll } from "./digits";
import { bake, blink, middle, spr, swapArt } from "./parts";
import { shock } from "./win/ring";

const C = reelsLook.arch.counter, BLANK = -1, K = winLook.counter, E = spinLook.charged.edge, SIGNS = reelsLook.digit.signs, L = C.land, SIGN0 = 10, QUIET = 3, OFF = -Infinity; // not-look: frames; it is not
/** the pictures among its glyphs (-1: nothing) */
const PICS = { video: -2, key: -3 } as const, PCT = SIGN0 + SIGNS.indexOf("%");
/** a sign or a digit of the word, or a picture in its cell */
export type Glyph = string | "video" | "key";
/** `old`: what stood in it before and rolls out as the new one rolls in (also out of a cell that folds), `lit`: whether it was bright; -1: nothing. `rot`: how far the drum has
 *  turned (12.4: the 2 is 0.4 of its way to the 3), `v`: how fast it turns, digits a s; `swing`: s since it stopped with a jerk */
interface Slot { bg: Sprite; glass: Sprite; open: number; from: number; goal: number; t: number; x: number; glyph: number; drop: number; old: number; lit: boolean; rot: number; v: number; swing: number }
/** how many drums a sum has */
const places = (v: number): number => Math.min(C.most, Math.max(C.least, long(v)));
/** how many cells so many signs stand in: no fewer than the least, with as much air on both sides */
const cells = (n: number): number => (n >= C.least ? n : n && (C.least - n) % 2 ? C.least + 1 : C.least);

/** the edge of its plate as a line of light, to be tinted */
const edge = (): Texture => {
  const w = E.w + 2 * E.pad, h = E.h + 2 * E.pad;
  return bake("rl:counterEdge", w, h, (c) => {
    for (const [line, a] of E.line) {
      c.beginPath();
      c.roundRect(E.pad, E.pad, E.w, E.h, E.h / 2);
      c.lineWidth = line;
      c.globalAlpha = a;
      c.strokeStyle = "#fff"; // not-look: white, its tint gives the colour
      c.stroke();
    }
  });
};

export class Counter extends Container {
  private readonly digits = new Digits("rl_dw", C.most * 2);
  /** the noughts before the sum, and the whole of it at rest: stamped into the enamel */
  private readonly dim = new Digits("rl_nought", C.most * 2);
  /** the sum's digits once more in light, as it lands */
  private readonly flare = new Digits("rl_dw", C.most * 2);
  private readonly roll = new Roll();
  private readonly slots: Slot[] = [];
  /** a gear at each end of the shaft, a small one that bites into it */
  private readonly shafts: Sprite[];
  private readonly gears: Sprite[];
  private readonly pinions: Sprite[];
  private demo = false;
  private readonly icons: Record<"video" | "key", Sprite>;
  private icon: { s: Sprite; slot: number; t: number; k: number } | null = null;
  private count = 0;
  private turn = 0;
  private said = false;
  /** it says nothing: the sum stands somewhere else */
  private mute = false;
  private dirty = true;
  private hit: number = C.punch.s;
  private top: number = C.punch.k;
  /** the light on it, for the layer over the arch: it is warmer and warmer as it counts; the blow at its end */
  readonly light = new Container({ label: "counterLight" });
  private readonly glow = spr("rl_glow", C.x, C.y);
  private readonly burst = spr("rl_vd_burst", C.x, C.y);
  private readonly hoop = middle(shock(), C.x, C.y);
  private readonly edge = blink(edge(), E.x, E.y);
  private readonly runner = blink("rl_fm_streak");
  /** how warm it is, 0..1, and how warm it is to be; s since a star's knock, since the last blow */
  private warm = 0;
  private heat = 0;
  private knock: number = K.knock.s;
  private last = Infinity;
  /** what it says is at stake now: it burns so hot, 0..1 */
  burns = 0;
  /** the chance it says waits for the next spin: light goes round its edge, again and again */
  vows = false;
  private vowT = 0;
  /** it is so for its edge, s since then or since it was over; the edge's light at that moment */
  private staked = false;
  private stakedT: number = E.outS;
  private edgeA = 0;
  private force = 1;
  private dyed = 0;
  /** the sum runs on the field: here it is only repeated, in duller gold; frames since it was told to: the sum stands when nobody tells it any more */
  private echo = false;
  private still = 0;
  /** s since a sum struck home: a light over its digits from left to right, the gears run on */
  private won: number = L.s;
  private readonly at = { d: 0, f: 0, whole: 0 };
  constructor() {
    super({ label: "counter" });
    this.position.set(C.x, C.y);
    const shafts = (this.shafts = [-1, 1].map((side) => {
      const a = spr("rl_axle", side * C.axle.x);
      a.scale.x = -side;
      return a;
    }));
    this.gears = [0, 1].map(() => spr("rl_gear_g", 0, 0, C.gear));
    this.pinions = [0, 1].map(() => spr("rl_gear_c", 0, C.pinion.y, C.pinion.k));
    this.addChild(...shafts, ...this.pinions, ...this.gears);
    const glass = new Container();
    for (let i = 0; i < C.most; i++) {
      const bg = spr("rl_cell"), g = spr("rl_cell_glass"), open = i < C.least ? 1 : 0;
      this.addChild(bg);
      glass.addChild(g);
      this.slots.push({ bg, glass: g, open, from: open, goal: open, t: 1, x: 0, glyph: BLANK, drop: 1, old: BLANK, lit: false, rot: 0, v: 0, swing: C.settle.s });
    }
    this.icons = { video: spr("rl_video"), key: spr("nt_key") };
    this.flare.position.set(C.x, C.y);
    this.flare.blendMode = "add";
    this.flare.visible = false;
    this.light.addChild(this.flare);
    this.addChild(this.dim, this.digits, this.icons.video, this.icons.key, glass);
    this.icons.video.visible = this.icons.key.visible = false;
    this.icons.key.rotation = C.keyTurn;
    this.count = C.least;
    this.glow.tint = K.heat.color;
    this.hoop.tint = this.burst.tint = this.edge.tint = this.runner.tint = winLook.colors.warm;
    this.runner.anchor.set(0.9, 0.5); // not-look: the light's own middle in its picture
    for (const s of [this.glow, this.burst, this.hoop, this.edge, this.runner]) {
      s.blendMode = "add";
      s.visible = false;
      this.light.addChild(s);
    }
    this.light.eventMode = "none";
    this.place();
  }
  /** Switches the counter's gears, axles, empty drum cells and stamped noughts between warm gold and brushed demo silver. */
  setDemo(on: boolean): void {
    if (this.demo === on) return;
    this.demo = on;
    for (let i = 0; i < this.shafts.length; i++) swapArt(this.shafts[i], "rl_axle", on);
    for (let i = 0; i < this.gears.length; i++) swapArt(this.gears[i], "rl_gear_g", on);
    for (let i = 0; i < this.pinions.length; i++) swapArt(this.pinions[i], "rl_gear_c", on);
    for (let i = 0; i < this.slots.length; i++) {
      swapArt(this.slots[i].bg, "rl_cell", on);
      swapArt(this.slots[i].glass, "rl_cell_glass", on);
    }
    swapArt(this.dim, "rl_nought", on);
  }
  get value(): number {
    return this.roll.goal;
  }
  get speaks(): boolean {
    return this.said;
  }
  /** `n`: how many cells stand open */
  private fit(n: number): void {
    if (n === this.count) return;
    this.count = n;
    for (let i = 0; i < C.most; i++) {
      const s = this.slots[i], goal = i < n ? 1 : 0;
      if (s.goal === goal) continue;
      s.goal = goal;
      if (goal) {
        s.old = BLANK;
        s.rot = 0;
      }
      s.from = s.open;
      s.t = 0;
    }
  }
  /** where the drum `i` is to be for the number `v` */
  private spot(v: number, i: number): number {
    digitAt(v, i, this.at);
    return this.at.whole + this.at.f;
  }
  set(v: number): void {
    const swings = v > 0 && v !== this.roll.v;
    this.leave(v);
    this.roll.set(v);
    this.fit(places(v));
    for (let i = 0; i < C.most; i++) {
      const s = this.slots[i];
      s.rot = this.spot(v, i);
      s.v = 0;
      if (swings) s.swing = 0;
    }
    // at once: whoever sets it shows the same sum in this very frame
    this.place();
  }
  /** the sum that runs on the field: it is repeated here in duller gold until `set` says that it has come; where it stands on its way it shines. `now`: it is struck: its
   *  drums stand on it in this very frame, for the blow holds the picture */
  follow(v: number, now = false): void {
    if (this.said) this.leave(v);
    this.wipe = OFF;
    this.still = 0;
    this.roll.set(v);
    this.fit(places(v));
    this.echo = this.dirty = true;
    if (!now) return;
    for (let i = 0; i < C.most; i++) {
      const s = this.slots[i];
      s.rot = this.spot(v, i);
      s.v = 0;
      s.open = s.goal;
    }
    this.place();
  }
  /** rolls to a sum; resolves when it stands */
  to(v: number, s: number, ease: (u: number) => number): Promise<void> {
    this.leave(0);
    return this.roll.go(v, s, ease);
  }
  hurry(): void {
    this.roll.hurry();
  }
  /** what stood in the cell `i` */
  private keep(i: number): void {
    const s = this.slots[i], whole = Math.round(s.rot);
    s.old = s.open > C.minOpen && s.goal ? (this.said ? s.glyph : whole % SIGN0) : BLANK;
    // the noughts of a counter that said nothing are stamped ones: lit, they read as «0000» for a moment before «video × 5»
    s.lit = this.said ? !this.mute : this.bright(i, whole);
  }
  /** a place of the sum, not a nought before it */
  private bright(i: number, whole: number): boolean {
    return whole > 0 || (!i && this.roll.moving && this.roll.goal > 0);
  }
  /** a sum in place of a word: its signs roll out of the cells, the sum's digits roll in */
  private leave(v: number): void {
    if (this.said) {
      for (let i = 0; i < C.most; i++) {
        const s = this.slots[i];
        this.keep(i);
        s.rot = this.spot(v, i);
        s.v = 0;
        // into the counter that said nothing the whole sum has flown: nothing rolls in
        s.drop = this.mute ? C.dropS : 0;
      }
      this.fit(places(v));
    }
    this.hush();
  }
  private hush(): void {
    this.wipe = OFF;
    this.whirls = false;
    this.said = this.mute = this.echo = false;
    this.icon = null;
    this.icons.video.visible = this.icons.key.visible = false;
    this.dirty = true;
  }
  /** A gift instead of a sum, a glyph a cell; said over another, only what differs falls in, and at once. Nothing: the sum stands somewhere else, here are only the dim noughts. */
  say(glyphs: readonly Glyph[]): void {
    const over = this.said, all = cells(glyphs.length), pad = glyphs.length ? (all - glyphs.length) / 2 : 0;
    for (let i = 0; i < C.most; i++) {
      this.keep(i);
      // what folds rolls out too: the rest of the old word is not read together with the new one
      if (i >= all) this.slots[i].drop = 0;
    }
    this.hush();
    this.roll.set(0);
    this.said = true;
    this.mute = !glyphs.length;
    for (let i = 0; i < all; i++) {
      const s = this.slots[i], k = glyphs.length - 1 - (i - pad), g = glyphs[k], sign = SIGNS.indexOf(g);
      const glyph = this.mute ? 0 : g === undefined ? BLANK : g === "video" || g === "key" ? PICS[g] : sign >= 0 ? SIGN0 + sign : Number(g);
      s.drop = s.old === glyph ? C.dropS : over || this.mute ? 0 : -C.dropGap * (k + 1);
      s.glyph = glyph;
      if (g !== "video" && g !== "key") continue;
      const pic = this.icons[g], w = pic.texture.width, h = pic.texture.height;
      this.icon = { s: pic, slot: i, t: s.drop, k: C.icon[g] / Math.max(w, h) };
    }
    this.fit(all);
  }
  /** something has flown into it: it leaps */
  punch(): void {
    this.hit = 0;
    this.top = C.punch.k;
  }
  /** a star has fallen into it while it counts; the whole sum stands still */
  tap(): void {
    if (this.roll.moving) this.knock = 0;
  }
  /** the sum stands: the last blow, `k`: how strong */
  finish(k: number): void {
    this.hit = this.won = 0;
    this.top = lerp(1, K.last.punch, k);
    this.last = 0;
    this.force = k;
  }
  /** the light on it: what is left of the heat, the blow */
  private shine(dt: number): void {
    const { glow, burst, hoop } = this, L = K.last, H = K.heat;
    this.heat = this.roll.moving && this.roll.goal > 0 ? lerp(H.low, 1, this.roll.share) : this.burns;
    this.warm = approach(this.warm, this.heat, 1 / (this.heat ? H.inS : H.outS), dt);
    this.last += dt;
    const blow = 1 - clamp01(this.last / L.burst.s), knock = bell(this.knock / K.knock.s), hot = Math.max(this.warm * (1 + knock / 4), blow * this.force);
    glow.visible = hot > 0.01; // not-look: under this it is not seen
    glow.alpha = H.a * Math.min(1, hot);
    glow.scale.set(H.kx, H.ky * (1 + knock / 4));
    const u = clamp01(this.last / L.burst.s), v = clamp01(this.last / L.hoop.s);
    burst.visible = u < 1;
    burst.scale.set(L.burst.k * this.force * outCubic(4 * u) * (1 + u / 4));
    burst.alpha = L.burst.a * blow ** 2;
    burst.rotation = L.burst.turn * u;
    hoop.visible = v < 1 && this.force >= L.ring;
    hoop.scale.set(lerp(L.hoop.from, L.hoop.to * this.force, outCubic(v)));
    hoop.alpha = (1 - v) ** 2;
    // a word keeps its colours: only a sum grows warm
    const hotter = this.echo && this.still < QUIET ? -1 : this.said ? 0 : Math.min(1, this.warm);
    if (hotter === this.dyed) return;
    this.dyed = hotter;
    this.digits.tint = hotter < 0 ? K.echo : mixTint(winLook.colors.white, H.tint, hotter);
    const tile = hotter < 0 ? K.echoTile : mixTint(winLook.colors.white, H.tile, hotter);
    for (const s of this.slots) s.bg.tint = tile;
  }
  /** a sum that has landed: its digits hop one after another, each in a flash, the gears are thrown round and light runs once round the plate */
  private land(dt: number): void {
    const { edge, runner, flare } = this;
    if (this.echo && ++this.still === QUIET && this.roll.v > 0) {
      this.hit = this.won = 0;
      this.top = C.punch.k;
    }
    if (this.won >= L.s) return;
    this.won += dt;
    const u = clamp01(this.won / L.s), w = clamp01(this.won / L.runS);
    this.turn += dt * L.spin * (1 - u) ** 2;
    this.dirty = true;
    flare.visible = u < 1;
    flare.scale.copyFrom(this.scale);
    flare.alpha = L.a * (1 - u) ** 2;
    if (this.staked) return;
    edge.visible = u < 1;
    edge.alpha = L.edge * (1 - u) ** 2;
    runner.visible = w < 1;
    if (runner.visible) this.run(w);
  }
  /** how far the digit `i` (from the right) of so many is in its hop */
  private hop(i: number, of: number): number {
    return this.won < L.s ? bell(clamp01((this.won - (of - 1 - i) * L.lag) / L.hop.s)) : 0;
  }
  /** the chance it says is played for in this spin: light runs once round its edge, then the edge beats, the last time as the fourth reel strikes */
  private stake(dt: number): void {
    const { edge, runner } = this, on = this.burns > 0;
    if (on !== this.staked) {
      this.staked = on;
      this.stakedT = 0;
      this.edgeA = edge.alpha;
    } else if (!on && this.vows) return this.vow(dt);
    else if (!on && !edge.visible) return;
    this.vowT = 0;
    this.stakedT += dt;
    const t = this.stakedT - E.wait, u = clamp01(t / E.runS), v = clamp01(this.stakedT / E.outS);
    edge.alpha = !on ? Math.max(this.edgeA * (1 - v), E.a * bell(v)) : t < E.runS ? E.a * u : lerp(E.low, E.a, (1 + Math.cos((TAU * (t - E.runS)) / E.beat)) / 2);
    edge.visible = on || v < 1;
    runner.visible = on && u > 0 && u < 1;
    if (runner.visible) this.run(u);
  }
  /** nothing runs yet: the edge breathes low, once in each `every` s light goes round it */
  private vow(dt: number): void {
    const { edge, runner } = this, V = E.vow;
    this.vowT += dt;
    const u = ((this.vowT - V.wait) % V.every) / V.runS;
    edge.visible = this.vowT > 0;
    edge.alpha = clamp01(this.vowT / V.wait) * (V.low + (V.a - V.low) * bell(clamp01(u)));
    runner.visible = u > 0 && u < 1;
    if (runner.visible) this.run(u);
  }
  /** the light at the share `u` of its way round, from the middle of the upper edge to the right */
  private run(u: number): void {
    const { runner } = this, r = E.h / 2, half = E.w / 2 - r, bend = Math.PI * r, all = 4 * half + 2 * bend, d = ((u + half / all) % 1) * all, low = d >= 2 * half + bend, on = low ? d - 2 * half - bend : d, side = low ? -1 : 1, turn = Math.max(0, on - 2 * half) / r;
    // along a straight side, then round the end of it; the lower half is the upper one turned round
    runner.position.set(E.x + side * (Math.min(on, 2 * half) - half + r * Math.sin(turn)), E.y - side * r * Math.cos(turn));
    runner.rotation = turn + (low ? Math.PI : 0);
    runner.scale.set(E.tail[0] * (turn ? E.bend : 1), E.tail[1]);
    runner.alpha = Math.min(1, 4 * (1 - u)); // not-look: it goes out in the last quarter
  }
  /** Nobody plays: its drums go round once, one after another, `t` s since the first set off (`revueLook.drums`); it says whether they do: not while it shows a sum or says a word */
  whirl(t: number, dt: number): boolean {
    const W = revueLook.drums;
    this.whirls = !this.said && !this.roll.moving && !this.roll.goal && !this.burns && t < W.s + C.least * W.lag;
    if (this.said || this.roll.moving || this.roll.goal) return false;
    this.turn += this.whirls ? dt * C.spin * W.gear * bell(t / (W.s + C.least * W.lag)) : 0;
    for (let i = 0; i < C.least; i++) {
      const s = this.slots[i], u = clamp01((t - (C.least - 1 - i) * W.lag) / W.s), was = s.rot;
      s.rot = this.whirls && u < 1 ? SIGN0 * u * u * (3 - 2 * u) : 0; // not-look: a whole turn, softly
      s.v = dt > 0 && this.whirls ? Math.max(0, s.rot - was) / dt : 0;
      if (was > 0 && !s.rot) s.swing = 0;
    }
    return (this.dirty = true);
  }
  private whirls = false;
  /** s since the sum it shows began to go (under 0: until then it stands); it does not go: `OFF` */
  private wipe = OFF;
  /** The next spin takes the sum away: all of it is there in this very frame, however far it had run, stands `hold` s and is turned to the blank side all at once. It never runs down:
   *  that would be read as money taken back. */
  clear(hold: number): void {
    if (this.said || !this.roll.goal) return this.set(0);
    if (this.roll.v !== this.roll.goal) this.set(this.roll.goal);
    this.wipe = -hold;
    this.dirty = true;
  }
  /** how far the drum `i` is turned to its blank side, 0..1 */
  private blank(i: number): number {
    return this.wipe < 0 ? 0 : clamp01((this.wipe - i * C.wipe.lag) / C.wipe.s) ** 3; // not-look: quicker and quicker
  }
  private wiping(dt: number): void {
    if (this.wipe === OFF) return;
    this.wipe += dt;
    if (this.wipe >= 0) this.dirty = true;
    if (this.blank(this.count - 1) >= 1) this.set(0);
  }
  step(dt: number): void {
    this.wiping(dt);
    this.stake(dt);
    if (this.hit < C.punch.s || this.knock < K.knock.s) {
      this.hit += dt;
      this.knock += dt;
      this.scale.set(lerp(1, this.top, bell(Math.sqrt(clamp01(this.hit / C.punch.s))) ** 2) * (1 + K.knock.k * bell(this.knock / K.knock.s)));
    }
    this.shine(dt);
    this.land(dt);
    // the sum stands somewhere else: nothing is read here, only the wheels turn
    if (this.mute) {
      this.turn += dt * C.spin * K.idle;
      this.dirty = true;
    }
    if (this.roll.moving) {
      this.roll.step(dt);
      this.turn += dt * C.spin;
      this.fit(places(this.roll.v));
      this.dirty = true;
    }
    if (!this.said && !this.whirls) this.chase(dt);
    for (const s of this.slots) {
      if (s.open !== s.goal) {
        s.t += dt;
        const u = clamp01(s.t / (s.goal ? C.open : C.shut));
        s.open = u >= 1 ? s.goal : s.from + (s.goal - s.from) * (s.goal ? outBack(u) : u * u);
        this.dirty = true;
      }
      if (s.drop < C.dropS) {
        s.drop += dt;
        if (s.drop >= C.dropS && s.goal) s.old = -1;
        this.dirty = true;
      }
    }
    if (this.dirty) this.place();
  }
  /** the drums come after the number; the one that has come swings on its shaft */
  private chase(dt: number): void {
    const S = C.settle, near = Math.min(1, dt * S.rate);
    for (let i = 0; i < C.most; i++) {
      const s = this.slots[i], to = this.spot(this.roll.v, i), off = to - s.rot;
      if (s.swing < S.s) {
        s.swing += dt;
        this.dirty = true;
      }
      if (!off && !s.v) continue;
      const was = s.rot, behind = Math.max(-S.lead, Math.min(S.lead, off));
      s.rot = Math.abs(off) < S.near && !this.roll.moving ? to : to - behind * (1 - near);
      s.v = dt > 0 ? (s.rot - was) / dt : 0;
      if (s.rot === to && !this.roll.moving) {
        // it strikes its place, the harder the faster it came
        s.v = 0;
        s.swing = 0;
      }
      this.dirty = true;
    }
  }
  /** a digit of the sum, or one stamped into its cell */
  private put(lit: boolean, glyph: number, x: number, y: number, kx: number, ky: number): void {
    const h = C.h / 2;
    if (lit) this.digits.put(glyph, x, y, kx, ky, -h, h);
    else this.dim.put(0, x, y, kx, ky, -h, h);
  }
  private place(): void {
    this.dirty = false;
    let wide = 0;
    for (const s of this.slots) wide += s.open * C.step;
    let right = wide / 2;
    const { digits, dim, flare } = this, S = C.settle, h = C.h / 2, glows = flare.visible, places = this.roll.v > 0 ? long(this.roll.v) : this.count;
    digits.begin();
    dim.begin();
    flare.begin();
    for (let i = 0; i < C.most; i++) {
      const s = this.slots[i], open = s.open;
      s.bg.visible = s.glass.visible = open > C.minOpen;
      s.x = right - (open * C.step) / 2;
      right -= open * C.step;
      if (!s.bg.visible) continue;
      s.bg.x = s.glass.x = s.x;
      s.bg.scale.x = s.glass.scale.x = open;
      const k = C.digit * open, u = outBack(clamp01(s.drop / C.dropS)), y = C.dy - (s.goal ? C.roll * (1 - u) : 0);
      if (s.old >= 0 && u < 1) this.put(s.lit, s.old, s.x, C.dy + C.roll * u, k, C.digit);
      if (!s.goal && (this.said || s.old >= 0)) continue;
      if (this.said) {
        if (s.glyph >= 0) this.put(!this.mute, s.glyph, s.x, y, k * (s.glyph === PCT ? C.pct : 1), C.digit * (s.glyph === PCT ? C.pct : 1));
        continue;
      }
      const whole = Math.floor(s.rot + S.near), f = Math.max(0, s.rot - whole), d = whole % SIGN0, fast = Math.min(1, Math.abs(s.v) / S.blurAt), q = s.swing - i * S.lag;
      // a cell that shuts takes its needless nought with it
      if (!s.goal && !whole && !f) continue;
      const gone = this.blank(i) * C.roll;
      if (gone && this.bright(i, whole)) {
        this.put(true, d, s.x, C.dy + gone, k, C.digit);
        this.put(false, 0, s.x, C.dy + gone - C.roll, k, C.digit);
        continue;
      }
      const swing = q > 0 && q < S.s ? S.far * Math.exp(-q * S.damp) * Math.sin(q * S.w) : 0, ky = C.digit * (1 + S.blur * fast), up = this.hop(i, places), big = 1 + L.hop.k * up, at = y + swing - L.hop.y * up, lit = this.bright(i, whole);
      this.put(lit, d, s.x, at - f * C.roll, k * big, ky * big);
      if (glows && lit) flare.put(d, s.x, at - f * C.roll, k * big, ky * big, -h, h);
      if (f > 0) digits.put((d + 1) % SIGN0, s.x, at + (1 - f) * C.roll, k, ky, -h, h);
    }
    digits.end();
    dim.end();
    flare.end();
    if (this.icon) {
      const { s, slot, k } = this.icon, u = outQuad(clamp01(this.slots[slot].drop / C.dropS));
      s.visible = u > 0;
      s.x = this.slots[slot].x;
      s.scale.set(k * u);
    }
    const P = C.pinion, at = Math.min(wide / 2 + C.gearX, C.gearMost), turn = (this.turn - wide) / C.gearR;
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      this.gears[i].x = side * at;
      this.gears[i].rotation = -side * turn;
      this.pinions[i].x = side * (at + P.x);
      this.pinions[i].rotation = side * turn * P.ratio + P.turn;
    }
  }
}
