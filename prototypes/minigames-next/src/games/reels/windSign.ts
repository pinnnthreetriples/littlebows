// The capsule a word of the clockwork stands in: enamel in a gold rim with eight bulbs. It falls out of the watch and strikes its place, the bulbs light up round it, the word is thrown on it; every tap knocks it;
// it goes over its long side, and so does the next one come, with its own word. All of it is made once; `step` only moves it.
import { Container, NineSliceSprite, type Sprite } from "pixi.js";
import { windLook } from "../../design/parts/reelsWind";
import { approach, bell, clamp01, lerp, outBack, TAU } from "../../fx/curves";
import { Springs } from "./deskMoves";
import { part, spr } from "./parts";

const W = windLook.words, S = windLook.sign, HALF = Math.PI / 2, NEAR = 0.01; // not-look: a light nobody sees
export type Signed = keyof typeof S.words;
const within = (v: number, most: number): number => Math.max(-most, Math.min(most, v));

export class WindSign {
  readonly body = new Container({ label: "windSign" });
  /** the light of its bulbs, added */
  readonly shine = new Container({ label: "windSignShine" });
  on = false;
  /** s since it came (under 0: it waits), since it is to go (under 0: it stays) */
  private t = 0;
  private out = -1;
  /** another word stood there: it comes over its long side */
  private turned = false;
  private landed = false;
  private hopT = 1;
  private high = 0;
  private flare = 0;
  private readonly word: Sprite;
  private readonly shade: Sprite;
  private readonly lit: Sprite[];
  private readonly glows: Sprite[];
  /** how bright each bulb is, the flare as it was lit */
  private readonly lamp: Float32Array;
  private readonly hot: Float32Array;
  private readonly k: number;
  /** pressed flat; sunk; rocked */
  private readonly flat = new Springs(1, S.flat);
  private readonly sway = new Springs(1, S.sway);
  private readonly tilt = new Springs(1, S.tilt);

  constructor(readonly name: Signed, /** it has struck its place, thrown that hard, 0..1 */ private readonly struck: (k: number) => void) {
    const O = S.words[name], B = S[O.board], t = part(B.art), high = t.height;
    const board = new NineSliceSprite({ texture: t, leftWidth: B.end, rightWidth: B.end, topHeight: high / 2, bottomHeight: high / 2 });
    board.width = S.width;
    board.height = high;
    board.position.set(-S.width / 2, -high / 2);
    this.shade = spr("rl_shade");
    this.shade.tint = S.shade.tint;
    this.shade.scale.set((S.width * S.shade.wide) / this.shade.texture.width, (high * S.shade.tall) / this.shade.texture.height);
    this.word = spr(`rl_ww_${name}`, 0, O.y);
    this.k = O.k;
    this.lit = B.bulbs.map(([x, y]) => spr("rl_dk_bulb", x, y, S.bulb));
    this.glows = B.bulbs.map(([x, y]) => {
      const g = spr("rl_glow", x, y, S.glow.k);
      g.tint = S.glow.tint;
      g.blendMode = "add";
      return g;
    });
    this.lamp = new Float32Array(B.bulbs.length);
    this.hot = new Float32Array(B.bulbs.length);
    this.body.addChild(this.shade, board, ...B.bulbs.map(([x, y]) => spr("rl_dk_dark", x, y, S.bulb)), ...this.lit, this.word);
    this.shine.addChild(...this.glows);
    this.body.visible = this.shine.visible = false;
  }
  /** it stands and is not on its way out */
  get stays(): boolean {
    return this.on && this.out < 0;
  }
  /** `wait` s from now; `turned`: over its long side */
  say(wait: number, turned: boolean): void {
    this.t = -wait;
    this.out = -1;
    this.on = true;
    this.turned = turned;
    this.landed = false;
    this.hopT = 1;
    this.flare = 0;
    this.lamp.fill(0);
    this.hot.fill(0);
    for (const s of [this.flat, this.sway, this.tilt]) s.still();
  }
  leave(): void {
    this.out = 0;
  }
  /** a tap, `h` how far it is wound, 0..1; `side`: how far from the middle the finger is, units; the word on it grows by `high` */
  knock(h: number, side: number, high: number): void {
    const T = S.tap;
    this.hopT = 0;
    this.high = high;
    if (!this.landed) return;
    this.flat.throw(0, lerp(T.flat[0], T.flat[1], h));
    this.sway.throw(0, lerp(T.down[0], T.down[1], h));
    this.tilt.throw(0, lerp(T.rock[0], T.rock[1], h) * within(side / T.reach, 1));
    this.flare = T.flare;
  }
  /** `x`, `y`: its place; `fit`: its size; `beat`: how much bigger the word is just now */
  step(dt: number, x: number, y: number, fit: number, beat: number): void {
    if (!this.on) return;
    this.t += dt;
    if (this.out >= 0) this.out += dt;
    const O = S.out, q = clamp01(this.out / O.s), seen = this.t >= 0 && q < 1;
    this.on = q < 1 && !(this.t < 0 && this.out >= 0);
    this.body.visible = this.shine.visible = seen;
    if (!seen) return;
    const F = S.fall, V = S.flip, inS = this.turned ? V.s : F.s, u = clamp01(this.t / inS);
    if (u >= 1 && !this.landed) this.land();
    this.flat.step(dt);
    this.sway.step(dt);
    this.tilt.step(dt);
    const M = S.most, flat = within(this.flat.x[0], M.flat), rock = within(this.tilt.x[0], M.tilt), left = 1 - u * u;
    let wide = fit * (1 + flat / 2), tall = fit * (1 - flat), at = y + fit * within(this.sway.x[0], M.y); // not-look: it gets as wide as it gets low
    if (this.turned) {
      tall *= Math.max(V.edge, outBack(u, V.over));
      at -= fit * V.y * Math.sin(Math.PI * u);
    } else {
      // it gathers speed, drawn out along its way
      const k = lerp(F.k, 1, u), long = Math.sin(Math.PI * u);
      wide *= k * (1 - F.thin * long);
      tall *= k * (1 + F.long * long);
      at += fit * F.y * left;
    }
    let turn = rock;
    if (q > 0) {
      const lift = Math.min(1, q / O.lift), over = clamp01((q - O.lift) / (1 - O.lift));
      at += fit * (O.down * over * over - O.up * Math.sin(HALF * lift) * (1 - over));
      tall *= Math.max(V.edge, Math.cos(HALF * over * over));
      wide *= lerp(1, O.k, over);
      turn += O.tilt * over;
    }
    for (let i = 0; i < 2; i++) {
      const c = i ? this.shine : this.body;
      c.position.set(x, at);
      c.scale.set(wide, tall);
      c.rotation = turn;
    }
    // the higher it is, the farther its shadow lies from it, and the weaker
    this.shade.y = S.shade.y + S.shade.far * (this.turned ? 0 : left);
    this.shade.alpha = S.shade.a * (1 - left * (this.turned ? 0 : 0.7)) * (1 - q); // not-look: a share of it is there from the first frame
    this.lamps(dt, inS, q);
    this.hopT = Math.min(1, this.hopT + dt / W.hopS);
    const w = clamp01((this.t - inS - (this.turned ? S.word.turned : S.word.late)) / W.inS);
    this.word.visible = w > 0;
    this.word.scale.set(this.k * lerp(W.from, 1, outBack(w, W.over)) * (1 + beat + this.high * bell(this.hopT)));
  }
  private land(): void {
    const L = S.land, k = this.turned ? L.soft : 1;
    this.landed = true;
    this.flat.throw(0, L.flat * k);
    this.sway.throw(0, L.down * k);
    this.tilt.throw(0, L.rock * k);
    this.struck(k);
  }
  /** they light up one after another; then a light runs round them, and a tap throws them all on */
  private lamps(dt: number, inS: number, q: number): void {
    const L = S.lamps, R = L.run, G = S.glow, n = this.lit.length, since = this.t - inS;
    this.flare = Math.max(0, this.flare - dt * L.cool);
    for (let i = 0; i < n; i++) {
      const on = q === 0 && since >= i * L.every, all = since >= n * L.every, was = this.lamp[i];
      const run = lerp(R.low, 1, (0.5 + 0.5 * Math.cos((i / n - this.t * R.hz) * R.n * TAU)) ** R.sharp); // not-look: a wave from nothing to all of it
      if (on && was === 0) this.hot[i] = L.flare;
      this.lamp[i] = approach(was, on ? (all ? run : 1) : 0, L.rate, dt);
      this.hot[i] = Math.max(0, this.hot[i] - dt * L.cool);
      const hot = Math.max(this.hot[i], this.flare), a = clamp01(Math.max(this.lamp[i], hot * (on ? 1 : 0)));
      this.lit[i].visible = this.glows[i].visible = a > NEAR;
      this.lit[i].alpha = a;
      this.glows[i].alpha = a * G.a;
      this.glows[i].scale.set(G.k * (0.7 + 0.3 * a + G.hot * hot)); // not-look: smaller as it goes out
    }
  }
}
