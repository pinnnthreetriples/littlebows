// Three alike stand and the fourth reel still runs: the rest sinks into violet night, a gold frame with rubies slams on round the reel, the reel steps out in it towards the
// player over its neighbour and burns, sparks rise, what stands on the line beats like a heart, faster and faster, the lamps die one by one (lamps.ts). It hangs on the edge, a
// white glove snaps its fingers, and it falls: a blow that bursts the frame, or the frame goes grey and falls to pieces. All the while it grows: with every beat of the heart
// a light runs through the three into the frame and the theatre thumps, dust is drawn in, the reel shivers in its frame, the three step back from it, the room goes dark.
import { Container, type Sprite, Texture } from "pixi.js";
import { reelsLook } from "../../design/parts/reels";
import { spinLook } from "../../design/parts/reelsSpin";
import { approach, bell, clamp01, lerp, mixTint, outBack, outCubic, outQuad, smooth } from "../../fx/curves";
import { type Emitter, fly, scaled } from "../../fx/particles";
import { Fire } from "./fire";
import { light } from "./lights";
import { bake, down, middle, part, round, spr, whiteLight } from "./parts";
import type { Reel } from "./reel";

const T = spinLook.tense, F = T.frame, N = spinLook.colors, X = T.win, E = T.fire, P = T.step, V = T.glove, M = T.miss, C = T.charge, I = T.inhale;
const LAST = reelsLook.cols.length - 1, OFF = -1;

export interface TenseHost {
  reel: Reel;
  sparks: Emitter;
  jolt: (y: number) => void;
  /** the glove has snapped its fingers */
  snapped: () => void;
  /** a beat of the heart: it is felt in the hand */
  beat: () => void;
}

/** a soft ring of light: nothing in its middle, white-hot on its line, gold round it */
const hoop = (): Texture => bake("rl:tenseHoop", 2 * X.hoop.r, 2 * X.hoop.r, (c) => {
  const r = X.hoop.r, g = c.createRadialGradient(r, r, 0, r, r, r);
  for (const [o, color] of X.hoop.stops) g.addColorStop(o, color);
  round(c, r, r, r, g);
});
/** what the reel turns before: its own light; what the frame throws on its neighbour */
const bedTex = (): Texture => bake("rl:tenseBed", 8, 384, (c) => { // not-look: a strip to be stretched
  c.fillStyle = down(c, 0, 384, T.bed.stops); // not-look: all of it
  c.fillRect(0, 0, 8, 384); // not-look: as above
}, 1); // not-look: a unit left off the picture's clear edge
const shadeTex = (): Texture => bake("rl:tenseShade", 96, 8, (c) => { // not-look: a strip to be stretched
  const g = c.createLinearGradient(0, 0, 96, 0); // not-look: all of it
  for (let i = 0; i <= 4; i++) g.addColorStop(i / 4, `rgba(2,3,22,${(i / 4) ** 2})`); // not-look: the falling shadow of the night's own colour
  c.fillStyle = g;
  c.fillRect(0, 0, 96, 8); // not-look: as above
}, 1); // not-look: a unit left off the picture's clear edge

export class TenseFx {
  /** the dark on the other papers and the rays of the blow (under the symbols); the frame, the fire of the snap and the glove before it (over them); what is added to the picture */
  readonly veil = new Container({ label: "tenseVeil" });
  private readonly dark = middle(Texture.WHITE);
  readonly frame = new Container({ label: "tenseFrame" });
  /** the frame itself, and the glove over it */
  private readonly box = new Container({ label: "tenseBox" });
  private readonly bed = middle(bedTex());
  private readonly shadow = middle(shadeTex());
  /** over the frame, up to the arch, and under it, down to the console: what turns there is not seen past its bars */
  private readonly lid = middle(Texture.WHITE);
  private readonly sill = middle(Texture.WHITE);
  private readonly glove = spr("rl_gv_a");
  /** its picture before and after the snap; from its wrist to where its fingers meet, units */
  private readonly held = part("rl_gv_a");
  private readonly open = part("rl_gv_b");
  private readonly reach = [(V.grip[0] - V.wrist[0]) * this.held.width * V.k, (V.grip[1] - V.wrist[1]) * this.held.height * V.k] as const;
  private readonly star = spr("rl_vd_burst");
  private readonly clap = middle(hoop());
  private readonly core = light("snap");
  readonly glare = new Container({ label: "tenseGlare" });
  private readonly sides: Sprite[] = [];
  private readonly up = spr("rl_tn_top");
  private readonly low = spr("rl_tn_low");
  private readonly fire = new Fire();
  private readonly flash = middle(whiteLight());
  private readonly burst = spr("rl_vd_burst");
  private readonly rings = [middle(hoop()), middle(hoop())];
  /** the light of what has come, on it: a breath of it */
  private readonly own = middle(whiteLight());
  private readonly mid = { x: (F.x[0] + F.x[1]) / 2, y: 0 };
  /** the middle of its right side; before a wide screen's column it stands further in */
  private right: number = F.x[1];
  private tall = 1;
  /** s since it began; how long it will last; since it ended */
  private t: number = OFF;
  private span = 1;
  /** a tap has cut it short: so long it is to be now */
  private spanTo = 1;
  /** how much quicker its end goes by (the quick mode) */
  private pace = 1;
  private end: number = OFF;
  private won = false;
  /** how grand the blow is: 0 a small win, 1 a big one */
  private grand = 0;
  /** s until the frame slams on: first the three are seen */
  private late = 0;
  /** what is coming is in sight (0..1); the breath before the drop (0..1) */
  private near = 0;
  private hushed = 0;
  private ticked = 0;
  private tickT = 0;
  private spark = 0;
  /** how much nearer the reel is now, how near it was as it struck; the height that stays where it is */
  private step1 = 0;
  private stepEnd = 0;
  private lineY = 0;
  /** s since the glove set out, since it snapped; whether it comes from below, and at all */
  private gloveT: number = OFF;
  private snapT: number = OFF;
  private gloveUp = false;
  private hasGlove = false;
  /** it does not snap this time, it knocks on the frame: how many knocks are to come (under 0: it snaps), s since the last */
  private raps = OFF;
  private rapT: number = OFF;
  private readonly hand = { top: 0, foot: 0 };
  private phase = 0;
  /** the way of the light through the three to the frame: a height a reel; s since it set out, how far it has been drawn; s since it struck the frame */
  private readonly way = new Float32Array(LAST + 1);
  private runT: number = OFF;
  private ran = 0;
  private flareT = Infinity;
  private inhaled = 0;
  private hue = 0xffffff; // not-look: no tint
  /** the frame's pieces: where each stands (x, y), how it flies apart (x, y, turn) */
  private readonly bits: Sprite[] = [];
  private readonly seats: Float32Array;
  private readonly flies: Float32Array;
  /** how much what stands on the line swells now, 0..1 */
  beat = 0;

  constructor(private readonly h: TenseHost) {
    this.dark.anchor.set(0);
    this.dark.tint = N.night;
    this.dark.alpha = 0;
    this.burst.blendMode = "add";
    this.shadow.anchor.set(1, 0);
    this.bed.anchor.set(1, 0);
    // the blow stands behind what has come: the picture is held on a symbol that is seen
    this.veil.addChild(this.dark, this.shadow, this.bed, this.flash, ...this.rings, this.burst);
    for (const s of [this.flash, ...this.rings]) s.blendMode = "add";
    for (let n = 0; n < 2 * F.rows; n++) this.sides.push(spr("rl_tn_side")); // not-look: the left side, the right one
    this.up.anchor.set(0.5, F.up / this.up.texture.height);
    this.low.anchor.set(0.5, F.low / this.low.texture.height);
    this.box.addChild(...this.sides, this.up, this.low);
    this.bits.push(...this.sides, this.up, this.low);
    this.seats = new Float32Array(2 * this.bits.length);
    this.flies = new Float32Array(3 * this.bits.length); // not-look: x, y, turn
    this.glove.anchor.set(V.wrist[0], V.wrist[1]);
    this.glove.visible = this.star.visible = this.clap.visible = this.core.visible = false;
    this.lid.anchor.set(1, 0);
    this.sill.anchor.set(1, 1);
    this.lid.tint = this.sill.tint = T.bed.lid;
    this.frame.addChild(this.lid, this.sill, this.box, this.core, this.glove);
    this.glare.addChild(this.fire, this.own, this.clap, this.star);
    for (const s of this.glare.children) s.blendMode = "add";
    this.flash.tint = X.tint;
    this.own.tint = X.own.tint;
    for (const c of [this.veil, this.frame, this.glare]) {
      c.eventMode = "none";
      c.visible = false;
    }
    this.hush();
  }
  /** nothing of the blow is seen */
  private hush(): void {
    this.flash.visible = this.own.visible = this.burst.visible = this.rings[0].visible = this.rings[1].visible = false;
  }
  /** `deep`: where the field ends */
  place(top: number, foot: number, deep: number, posts: boolean): void {
    this.right = F.x[1] - (posts ? F.post : 0);
    this.mid.x = (F.x[0] + this.right) / 2;
    const y0 = top + F.top, y1 = foot + F.foot, h = (this.tall = y1 - y0), w = this.right - F.x[0], k = w / F.wide;
    this.mid.y = (y0 + y1) / 2;
    this.dark.y = top - reelsLook.paper.above;
    this.dark.setSize(reelsLook.edges[LAST], deep - this.dark.y);
    this.shadow.y = this.bed.y = this.dark.y;
    this.shadow.height = this.bed.height = deep - this.dark.y;
    this.bed.x = reelsLook.edges[LAST + 1];
    this.lid.position.set(this.bed.x, this.dark.y);
    this.sill.position.set(this.bed.x, deep);
    this.hand.top = top;
    this.hand.foot = foot;
    this.box.position.set(this.mid.x, this.mid.y);
    this.glare.position.copyFrom(this.box);
    // so many whole pieces as fill the height, each stretched a little
    const from = -h / 2 + (F.upTo - F.up) * k, len = h / 2 - F.lowTo * k - from, rows = Math.max(1, Math.min(F.rows, Math.round(len / (F.piece * k)))), step = len / rows;
    this.sides.forEach((s, i) => {
      const right = i >= F.rows, n = i % F.rows;
      s.visible = n < rows;
      s.position.set(right ? w / 2 : -w / 2, from + (n + 0.5) * step);
      s.scale.set(right ? -k : k, step / F.piece);
    });
    this.up.position.set(0, -h / 2);
    this.low.position.set(0, h / 2);
    this.up.scale.set(k);
    this.low.scale.set(k);
    this.bits.forEach((s, i) => this.seats.set([s.x, s.y], 2 * i));
    this.fire.fit(w + 2 * F.edge[0] * k, h + 2 * F.edge[1] * k, -2 * from, step / F.leaves, F.gold[0] * k);
  }
  get on(): boolean {
    return this.t !== OFF && this.end === OFF;
  }

  // ---- what happens ----
  /** how much of the wait has gone, 0..1; how much the last reel turns in its own light */
  get gone(): number {
    return this.hushed > 0 ? 1 : clamp01(this.t / this.span);
  }
  get lone(): number {
    return this.t === OFF || this.late > 0 ? 0 : this.end === OFF ? smooth(0, T.bed.inS, this.t) : 1 - smooth(0, T.bed.outS, this.end);
  }
  /** The wait begins; it will last about `span` s; `quick`: its end does not hold up what comes after. `y`: the height everything waits for; `high`: the winner beside it stands
   *  in the upper half, the glove comes from below; `way`: the heights of the line on every reel, `hue`: the colour of what stands on it */
  begin(span: number, quick: boolean, y: number, high: boolean, way: readonly number[], hue: number): void {
    this.lineY = y;
    this.hue = hue;
    this.way.set(way);
    this.runT = OFF;
    this.flareT = Infinity;
    this.inhaled = 0;
    this.gloveUp = high;
    this.hasGlove = !quick;
    this.gloveT = this.snapT = this.rapT = OFF;
    this.raps = Math.random() < V.rap.share ? V.rap.at.length : OFF;
    this.step1 = this.stepEnd = 0;
    this.pace = quick ? T.hurry : 1;
    this.t = this.ticked = this.spark = this.phase = this.near = this.hushed = this.beat = 0;
    this.end = OFF;
    this.late = quick ? T.after.quick : T.after.s;
    this.span = this.spanTo = span - this.late;
    this.tickT = E.tickS;
    this.hush();
  }
  /** he does not want to wait: all that grows in it is at its top in `s` s */
  hurry(s: number): void {
    if (this.on) this.spanTo = Math.min(this.span, this.t + s);
  }
  /** the frame slams on */
  private slam(): void {
    this.veil.visible = this.frame.visible = this.glare.visible = this.fire.visible = true;
    this.fire.flow.fill(0);
    this.box.tint = 0xffffff; // not-look: no tint
    this.bits.forEach((s, i) => {
      s.position.set(this.seats[2 * i], this.seats[2 * i + 1]);
      s.rotation = 0;
    });
    this.runT = this.ran = 0;
    this.h.jolt(X.jolt[0]);
  }
  /** The last reel has struck: `won` with all four alike (at the row's height `y`), or it is only the three; `grand`: how much was won, 0..1. */
  finish(won: boolean, y: number, grand = 0): void {
    this.end = this.late = 0;
    this.won = won;
    this.grand = grand;
    this.stepEnd = this.step1;
    if (!won) return this.shatter();
    const x = reelsLook.cols[LAST];
    for (const s of [this.flash, this.burst, ...this.rings, this.own]) {
      s.position.set(x, y);
      s.visible = true;
      s.alpha = 0;
    }
    this.own.position.set(x - this.mid.x, y - this.mid.y);
    this.h.jolt(lerp(X.jolt[0], X.jolt[1], grand));
    // from over the symbol and from under it: nothing crosses it
    for (let i = 0, m = scaled(X.streaks); i < m; i++) {
      const Q = X.streak, d = i % 2 ? 1 : -1, a = (2 * Math.random() - 1) * X.fan, v = lerp(Q.vMin, Q.vMax, Math.random());
      this.h.sparks.add({ art: Q.arts[0], x: x + X.over * Math.sin(a), y: y + d * X.over * Math.cos(a), vx: v * Math.sin(a), vy: d * v * Math.cos(a), g: Q.g, drag: Q.drag, size: lerp(Q.sizeMin, Q.sizeMax, Math.random()), life: lerp(Q.lifeMin, Q.lifeMax, Math.random()), fade: Q.fade, align: true });
    }
  }

  /** nothing: its pieces let go of one another */
  private shatter(): void {
    for (let i = 0; i < this.bits.length; i++) {
      const x = this.seats[2 * i], y = this.seats[2 * i + 1];
      this.flies.set([Math.sign(x || Math.random() - 0.5) * lerp(M.vx[0], M.vx[1], Math.random()), -M.up * Math.random() - (y > 0 ? M.up : 0), (Math.random() - 0.5) * 2 * M.turn], 3 * i); // not-look: x, y, turn; those at the foot leap off the console
    }
    this.h.jolt(M.jolt);
    fly(this.h.sparks, M.bits, F.x[0], this.lineY, M.n);
  }
  /** how far the three step back from it, 0..1; how dark the theatre round it is, 0..1 */
  get push(): number {
    return this.on ? Math.min(1.1, this.step1 / (P.k + P.more + P.hang)) : 0; // not-look: a little past it as the frame slams on
  }
  get room(): number {
    if (this.t === OFF || this.late > 0) return 0;
    if (this.end !== OFF) return this.won ? 0 : 1 - smooth(0, T.room.outS, this.end);
    return Math.min(1, T.room.at + (1 - T.room.at) * clamp01(this.t / this.span) ** 2) * smooth(0, T.room.inS, this.t);
  }

  // ---- every frame ----
  step(dt: number): void {
    if (this.t === OFF) return;
    if (this.late > 0) {
      if ((this.late -= dt) > 0) return;
      this.slam();
    }
    this.t += dt;
    if (this.span !== this.spanTo) this.span = approach(this.span, this.spanTo, T.hastened.rate, dt);
    if (this.h.reel.left < T.near.at) this.near = Math.min(1, this.near + dt / T.near.s);
    this.hushed = clamp01(this.hushed + (this.h.reel.hung ? dt : -dt) / T.near.hushS);
    const e = this.end === OFF ? OFF : (this.end += dt * this.pace), u = clamp01(this.t / this.span);
    this.tick(dt, u, e);
    this.run(dt, u, e);
    this.inhale(dt, u, e);
    this.burn(dt, u, e);
    this.nearer(u, e);
    this.shape(e);
    this.wave(dt, e);
    if (e !== OFF) this.blow(e);
    if (e < T.tail) return;
    this.t = OFF;
    this.veil.visible = this.frame.visible = this.glare.visible = this.glove.visible = this.star.visible = this.clap.visible = this.core.visible = false;
  }
  /** the last reel comes out to the player on a spring, nearer and nearer; a blow throws it at him, a miss lets it sink back */
  private nearer(u: number, e: number): void {
    if (e === OFF) this.step1 = P.k * (1 - Math.exp(-this.t * P.damp) * Math.cos(this.t * P.w)) + P.more * u * u + P.hang * this.hushed;
    else this.step1 = this.won ? (this.stepEnd + P.hit) * (1 - clamp01(e / P.hitS)) ** 2 : this.stepEnd * (1 - smooth(0, P.miss, e));
    // its symbols stand clear of the frame's sides; the blow throws them out of it whole
    const on = clamp01(this.step1 / P.k), k = this.won && e !== OFF ? 1 : lerp(1, P.sym, on);
    this.h.reel.nearer((1 + this.step1) * k, this.lineY, P.dx * (this.step1 / P.k) - (F.x[1] - this.right) * on * P.post + this.shiver(u, e));
  }
  /** it strains against what holds it: harder and harder, hardest as it hangs */
  private shiver(u: number, e: number): number {
    return e === OFF ? (P.shiver * u ** 3 + P.edge * this.hushed) * Math.sin(this.t * P.hz) : 0; // not-look: hardly at first
  }
  /** a light runs through the three, from one to the next, into the frame, which flares */
  private run(dt: number, u: number, e: number): void {
    this.flareT += dt;
    if (this.runT === OFF || e !== OFF || this.hushed) return;
    this.runT += dt;
    const to = clamp01(this.runT / C.s), n = LAST, cols = reelsLook.cols;
    for (; this.ran <= to; this.ran += C.step) {
      const at = Math.min(this.ran * n, n - 1e-4), i = Math.floor(at), f = at - i, x1 = i + 1 < n ? cols[i + 1] : F.x[0]; // not-look: never past the last piece of the way
      this.h.sparks.add({ art: "rl_glow", x: lerp(cols[i], x1, f), y: lerp(this.way[i], i + 1 < n ? this.way[i + 1] : this.lineY, f) - C.up * bell(f), vx: 0, vy: 0, g: 0, vr: 0, size: lerp(C.size[0], C.size[1], u) * lerp(0.6, 1, this.ran), life: C.life, fade: C.fade, tint: C.tint }); // not-look: it swells on its way
    }
    if (to < 1) return;
    this.runT = OFF;
    this.flareT = 0;
  }
  /** it draws the light out of the three: threads of their own colour run along the line into it, faster and faster; nothing stirs as it hangs */
  private inhale(dt: number, u: number, e: number): void {
    if (e !== OFF || this.hushed) return;
    this.inhaled += dt;
    const every = lerp(I.every[0], I.every[1], u);
    if (this.inhaled < every) return;
    this.inhaled = 0;
    // they leave the third symbol's heart, not the air beside it
    const far = lerp(I.far[0], I.far[1], Math.random()), y = lerp(this.lineY, this.way[LAST - 1], far / I.far[1]) + I.off * (Math.random() + Math.random() - 1), v = (far * I.pull) / (Math.exp(I.pull * I.s) - 1); // not-look: so that it is there as it goes out
    this.h.sparks.add({ art: I.art, x: F.x[0] - far, y, vx: v, vy: ((this.lineY - y) * I.pull * I.bend) / (Math.exp(I.pull * I.s) - 1), g: 0, drag: -I.pull, align: true, size: lerp(I.size[0], I.size[1], Math.random()) * lerp(0.6, 1, u), life: I.s, fade: I.fade, tint: this.hue }); // not-look: as above; smaller at first
  }
  /** every symbol that goes by the middle is felt; the beat of what stands on the line grows quicker */
  private tick(dt: number, u: number, e: number): void {
    const n = this.h.reel.gone;
    this.tickT += dt;
    if (n !== this.ticked && e === OFF) {
      this.ticked = n;
      this.tickT = 0;
    }
    // up in a moment, down slower, a rest: the rest is what grows shorter
    const Q = T.beat, eager = Math.max(u * u, this.near), every = lerp(Q.from, Q.to, eager);
    this.phase += dt;
    if (this.phase > every) {
      this.phase -= every;
      if (e === OFF && !this.hushed) {
        // the theatre's heart: every beat is felt, and sends the light on its way
        this.runT = this.ran = 0;
        this.h.jolt(lerp(Q.quake[0], Q.quake[1], eager));
        this.h.beat();
      }
    }
    const at = this.phase, k = at < Q.up ? outQuad(at / Q.up) : 1 - smooth(0, Q.down, at - Q.up);
    this.beat = e === OFF ? k * lerp(Q.low, 1, eager) * (1 - this.hushed) : this.beat * Math.max(0, 1 - 10 * dt); // not-look: it goes out in a tenth of a second
    if (e !== OFF && this.beat < 0.02) this.beat = 0; // not-look: nobody sees it
  }
  private burn(dt: number, u: number, e: number): void {
    const f = this.fire.flow, tick = E.tick * Math.max(0, 1 - this.tickT / E.tickS), more = 1 + E.faster * u * u;
    let k = smooth(0, E.inS, this.t) * (E.low + E.flare * (1 - clamp01(this.t / E.flareS)) ** 2 + E.more * u * u + E.near * this.near + E.beat * this.beat * (1 + u) + tick + C.flare * Math.exp(-this.flareT / C.flareS) * (0.5 + u)) * lerp(1, T.near.low, this.hushed); // not-look: harder and harder
    if (this.snapT !== OFF && e === OFF) k += V.lit * Math.exp(-this.snapT / V.litS);
    if (e !== OFF) k = this.won ? (1 + E.winK * bell(Math.min(1, e / E.winS + 0.25))) * (1 - smooth(0, E.winS, e)) : k * (1 - smooth(0, E.missS, e)); // not-look: it is already bursting out
    f[0] += dt * E.climb * E.reach * 10 * more; // not-look: ten of its lengths
    f[1] += dt * E.run * more;
    f[2] += dt * E.bolt * more;
    f[3] = k;
    this.fire.bar[3] += dt * lerp(T.lamps.hz, T.lamps.faster + T.lamps.hz, u); // not-look: the wave's place in the shader
    this.fire.visible = k > 0;
    if (e !== OFF) return;
    // sparks rise along its two sides: the eye stays on it
    this.spark += dt * (1 + T.sparks.more * u);
    const S = T.sparks;
    if (this.spark < S.every || this.hushed) return;
    this.spark = 0;
    this.rise(Math.random() < 0.5 ? F.x[0] : this.right, this.mid.y + this.tall * (0.5 - Math.random() * 0.9), S.v + (S.vMax - S.v) * Math.random()); // not-look: all the way up
  }
  private rise(x: number, y: number, v: number): void {
    const S = T.sparks;
    this.h.sparks.add({ art: "rl_glow", x, y, vx: S.sway * (Math.random() - 0.5) * 2, vy: -v, g: -v / 2, drag: S.drag, vr: 0, sway: S.sway, size: reelsLook.spark.unit * lerp(S.size, S.sizeMax, Math.random()), life: S.life, fade: 2 });
  }
  /** the dark and the frame */
  private shape(e: number): void {
    const v = this.dark, a = clamp01(this.t / F.inS), k = lerp(F.from, 1, outBack(a, 2)); // not-look: it bites a little too far and lets go
    v.alpha = (T.veil.a + T.veil.more * clamp01(this.t / this.span) ** 2) * smooth(0, T.veil.inS, this.t) * (e === OFF ? 1 : 1 - smooth(0, T.veil.outS, e));
    v.visible = v.alpha > 0;
    // its right side stays at the screen's edge, its left one comes over the neighbour
    const w = this.right - F.x[0], wide = 1 + this.step1, tall = 1 + this.step1 * P.tall, off = -(w * this.step1) / 2 + this.shiver(clamp01(this.t / this.span), e);
    this.box.x = this.mid.x + off;
    this.fire.x = off;
    if (e === OFF) {
      const beat = 1 + F.beat * Math.max(this.beat, Math.exp(-this.flareT / C.flareS)) * clamp01(this.t / this.span);
      this.box.scale.set(k * beat * wide, lerp(k, 1, 0.75) * tall); // not-look: it is tall: it closes from the sides
      this.fire.scale.set(beat * wide, tall);
      this.box.alpha = a;
    } else if (this.won) {
      const o = clamp01(e / F.outS);
      this.box.scale.set(lerp(1, F.out, outCubic(o)) * wide, lerp(1, F.outY, outCubic(o)) * tall);
      this.box.alpha = 1 - smooth(0, 1, o);
    } else {
      // nothing: its gold dies, its pieces lose their hold on one another and fall
      this.box.tint = mixTint(0xffffff, M.tint, clamp01(e / M.greyS)); // not-look: from no tint
      this.box.scale.set(wide, tall);
      this.box.alpha = 1 - smooth(0, M.fadeS, e - M.fadeAt);
      for (let i = 0; i < this.bits.length; i++) {
        const s = this.bits[i], a = 3 * i; // not-look: x, y, turn
        s.position.set(this.seats[2 * i] + this.flies[a] * e, this.seats[2 * i + 1] + this.flies[a + 1] * e + (M.g * e * e) / 2);
        s.rotation = this.flies[a + 2] * e;
      }
    }
    this.box.visible = this.box.alpha > 0;
    const lone = this.lone, S = P.shadow;
    this.bed.alpha = lone;
    this.bed.width = this.lid.width = this.sill.width = this.bed.x - this.right + w * wide;
    this.lid.height = this.mid.y - (this.tall / 2) * tall - this.lid.y; // not-look: to the middle of its top bar
    this.sill.height = Math.max(0, this.sill.y - this.mid.y - (this.tall / 2) * tall); // not-look: from the middle of its bottom bar
    this.lid.alpha = this.sill.alpha = lone;
    this.shadow.x = this.right - w * wide;
    this.shadow.width = S.w;
    this.shadow.alpha = S.a * lone * a;
    this.bed.visible = this.shadow.visible = this.lid.visible = this.sill.visible = lone > 0;
  }
  /** The white glove: it leans in from behind the arch (or up from the console), draws its fingers together, snaps them the moment before the reel falls, and is gone. */
  private wave(dt: number, e: number): void {
    const lets = this.h.reel.lets, g = this.glove, up = this.gloveUp ? -1 : 1;
    if (this.gloveT === OFF) {
      if (!this.hasGlove || e !== OFF || lets > V.inAt) return;
      this.gloveT = 0;
      g.texture = this.held;
      g.tint = V.tint;
      g.visible = true;
    }
    this.gloveT += dt;
    if (this.rapT !== OFF) this.rapT += dt;
    if (this.snapT !== OFF) this.snapT += dt;
    else if (this.raps >= 0) this.rap(lets, e);
    else if (lets <= V.snap || e !== OFF) {
      this.snapT = 0;
      g.texture = this.open;
      this.star.visible = this.clap.visible = this.core.visible = true;
      fly(this.h.sparks, V.spit, V.x, this.gloveUp ? this.hand.foot - V.low : this.hand.top + V.y, V.spits);
      this.h.snapped();
    }
    const c = clamp01(this.gloveT / V.inS), come = outBack(c, 1.4), out = e === OFF ? 0 : this.won ? clamp01(e / V.quit) : clamp01((e - V.wait) / V.outS), away = 1 - come + out * out; // not-look: it leans a little too far and settles
    // drawn back and trembling as the reel hangs, thrown forward as it snaps
    const wound = smooth(V.inAt - V.inS, V.snap, lets), draw = this.snapT === OFF ? V.shiver * wound * Math.sin(this.gloveT * 90) - V.back * wound : V.kick * Math.exp(-this.snapT / V.kickS) * Math.cos((this.snapT / V.kickS) * 4); // not-look: it rings out
    // it strikes the frame quicker and quicker, and is thrown back by it
    const K = V.rap, near = this.raps > 0 ? clamp01(1 - (lets - K.at[K.at.length - this.raps]) / K.s) ** 3 : 0, hit = this.raps < 0 ? 0 : Math.max(near, this.rapT === OFF ? 0 : Math.exp(-this.rapT / K.backS)); // not-look: its bend
    const x = V.x + K.way * hit, y = this.gloveUp ? this.hand.foot - V.low : this.hand.top + V.y, L = V.lean, [rx, ry] = this.reach;
    // its wrist stands so that its fingers meet at the place as it leans at rest; from above it is the same hand upside down
    g.position.set(x - rx * Math.cos(L) + ry * Math.sin(L) + V.from[0] * away, y + up * (rx * Math.sin(L) + ry * Math.cos(L) + V.from[1] * away));
    g.rotation = -up * (L + V.turn * away + (this.raps < 0 ? draw : lerp(-V.back / 2, K.turn, hit))); // not-look: it draws back half as far
    g.scale.set(V.k, -V.k * up);
    if (out >= 1) (g.visible = false), (this.hasGlove = false);
    const since = this.snapT === OFF ? this.rapT : this.snapT, big = this.raps < 0 ? 1 : K.star;
    if (since === OFF) return;
    const S = V.star, q = clamp01(since / S.s);
    g.tint = mixTint(V.flash, V.tint, q);
    this.star.position.set(x - this.mid.x, y - this.mid.y);
    this.star.scale.set(big * S.k * outCubic(q));
    this.star.rotation = q;
    this.star.alpha = S.a * (1 - q) ** 1.5; // not-look: quick at first
    this.star.visible = q < 1;
    const o = clamp01(since / S.ringS), h = clamp01(since / S.coreS);
    this.core.position.set(x, y);
    this.core.setSize(big * S.core * (0.6 + 0.4 * outCubic(h))); // not-look: it is there at once
    this.core.rotation = -q;
    this.core.alpha = 1 - h * h;
    this.core.visible = h < 1;
    this.clap.position.copyFrom(this.star.position);
    this.clap.scale.set(big * S.ring * outCubic(o));
    this.clap.alpha = S.ringA * (1 - o) ** 2;
    this.clap.visible = o < 1;
  }
  /** knock, knock: the frame flares at each, with the last the reel lets go */
  private rap(lets: number, e: number): void {
    const K = V.rap;
    if (!this.raps || e !== OFF || lets > K.at[K.at.length - this.raps]) return;
    this.raps--;
    this.rapT = this.flareT = 0;
    this.star.visible = this.clap.visible = this.core.visible = true;
    this.h.jolt(K.jolt);
    if (this.raps) this.h.beat();
    else this.h.snapped();
  }
  private blow(e: number): void {
    if (!this.won) return;
    const b = clamp01(e / X.burstS), f = clamp01(e / X.flashS), o = clamp01(e / X.own.s);
    this.own.scale.set(X.own.k);
    this.own.alpha = X.own.a * (1 - o);
    this.own.visible = o < 1;
    this.burst.scale.set(lerp(X.burst[0], lerp(X.burst[1], X.burst[2], this.grand), outCubic(b)));
    this.burst.rotation = X.turn * outCubic(b);
    this.burst.alpha = lerp(X.burstA[0], X.burstA[1], this.grand) * (1 - b) ** 1.6; // not-look: it lets the symbol be seen soon
    this.flash.scale.set(X.flashK);
    this.flash.alpha = lerp(X.flash[0], X.flash[1], this.grand) * clamp01(e / X.flashIn) * (1 - f) ** 2;
    this.burst.visible = b < 1;
    this.flash.visible = f < 1;
    for (let i = 0; i < this.rings.length; i++) {
      const r = clamp01((e - i * X.lag) / X.ringS), s = this.rings[i];
      s.scale.set(lerp(X.ring[0], i ? lerp(X.ring[1], X.ring[2], this.grand) : X.ring[1], outCubic(r)));
      s.alpha = r > 0 ? (1 - r) ** 2 * (i ? this.grand : 1) : 0;
      s.visible = s.alpha > 0;
    }
    if (b >= 1 && f >= 1) this.hush();
  }
}
