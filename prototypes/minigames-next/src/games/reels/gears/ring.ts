// The clock of «Лови шестерёнки»: four quarters of a dial fly in and lock, a shutter of six enamel leaves opens in its middle and lets the gears out. A fuse
// burns round it and puts a chain of lights out one by one, the seconds flip over in its middle, the stones of the caught gears are set into its enamel.
// When the time is over the shutter slams, the stones fly together where the sum is to stand, and the dial comes apart into its quarters.
import { Container, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { gearsLook } from "../../../design/parts/reelsGears";
import { approach, bell, clamp01, inCubic, inQuad, lerp, mixTint, outBack, outCubic, outQuad, ring, TAU } from "../../../fx/curves";
import { type Emitter, fly } from "../../../fx/particles";
import { bake, middle, part, round, spr } from "../parts";
import { throwLights } from "./blow";

const R = gearsLook.ring, L = R.lights, H = R.head, N = R.count, Q = R.quarters, B = R.blades, S = R.seats, E = R.end, G = R.behind, A = R.whole, O = S.glass, I = R.fire, T = Q.trail, LAWS = gearsLook.gear.parts.laws, K = gearsLook.colors, UP = -Math.PI / 2, FOUR = 4;

/** what is seen in the open shutter: deep, warm, darker at its edge */
const wellTex = (): Texture => bake("rl:gearWell", R.well.d, R.well.d, (c) => {
  const r = R.well.d / 2, g = c.createRadialGradient(r, r, 0, r, r, r);
  for (const [at, color] of R.well.stops) g.addColorStop(at, color);
  round(c, r, r, r, g);
});

/** an empty seat in the enamel: a dark glass in a thin old rim, one light on its edge: so it is counted */
const seatTex = (): Texture => bake("rl:gearSeat", O.d, O.d, (c) => {
  const r = O.d / 2, g = c.createRadialGradient(r, r * O.light, 0, r, r, r);
  for (const [at, color] of O.stops) g.addColorStop(at, color);
  round(c, r, r, r, O.groove);
  round(c, r, r, r - O.edge, O.rim);
  round(c, r, r, r - O.edge - O.wide, g);
  c.lineCap = "round";
  for (const [from, to, wide, color] of O.shines) {
    c.beginPath();
    c.arc(r, r, r - O.edge - O.wide - O.in, from, to);
    c.lineWidth = wide;
    c.strokeStyle = color;
    c.stroke();
  }
});
/** the last second burns in the enamel: a ring of light just as wide */
const fireTex = (): Texture => bake("rl:gearFire", I.d, I.d, (c) => {
  const r = I.d / 2, g = c.createRadialGradient(r, r, 0, r, r, r);
  for (const [at, color] of I.stops) g.addColorStop(at, color);
  round(c, r, r, r, g);
});

export class ClockRing {
  /** the dial and the number (under the gears); their lights */
  readonly body = new Container({ label: "clockRing" });
  /** what steps back behind the gears: the dial itself; the number and the caught stones do not */
  private readonly dial = new Container({ label: "dial" });
  private readonly plate = spr("rl_shade");
  readonly lights = new Container({ label: "clockLights" });
  /** what a quick quarter draws behind it */
  readonly trails = new Container({ label: "clockTrails" });
  private readonly tails = Array.from({ length: FOUR }, () => spr("rl_fm_streak"));
  private readonly lastX = new Float32Array(FOUR);
  private readonly lastY = new Float32Array(FOUR);
  private readonly struckAt = new Float32Array(FOUR);
  private readonly well = middle(wellTex());
  private readonly quarters = Array.from({ length: FOUR }, () => spr("rl_pt_dial"));
  private readonly blades = Array.from({ length: B.n }, () => spr("rl_pt_blade"));
  /** where a stone is to be set, the stones */
  private readonly sockets: Sprite[] = [];
  private readonly stones: Sprite[] = [];
  private readonly shines: Sprite[] = [];
  private readonly set: Float32Array;
  private readonly pics = [part("rl_bw_d1"), part("rl_bw_d2"), part("rl_bw_d3")];
  private readonly eight = part("rl_bw_d8");
  /** s since the last of the stones has locked: the dial says «8»; under 0: not all of them are caught */
  private whole = -1;
  private readonly num = middle(this.pics[0]);
  private readonly old = middle(this.pics[0]);
  private readonly dots: Sprite[] = [];
  private readonly head = spr("rl_vd_burst");
  private readonly fire = middle(fireTex());
  private readonly glow = spr("rl_glow");
  private t = 0;
  private second = 0;
  private since = 1;
  private owed = 0;
  private gone = -1;
  /** s since the shutter was let go; how far it is open, 0..1 */
  private freed = -1;
  /** s since a heartbeat */
  private struck = 1;
  /** how far it has gone back behind the gears, 0..1 */
  private back = 0;
  private y = 0;
  private toY = 0;
  private filled = 0;
  /** s since the last stone was set, which */
  private chain = 1;
  private newest = 0;
  /** how far the dial has moved on, rad; from where, s since it set off */
  private turned = 0;
  private turnFrom = 0;
  private turnTo = 0;
  private moved = 1;
  /** how much of the last second's fire there is */
  private burns = 0;
  constructor(private readonly sparks: Emitter, n: number) {
    this.set = new Float32Array(n);
    for (const s of this.quarters) s.scale.set(R.d / Q.whole);
    for (const s of this.blades) s.anchor.set(0.5, 0);
    for (let i = 0; i < n; i++) {
      const hole = middle(seatTex()), stone = spr("rl_pt_hub");
      this.sockets.push(hole);
      this.stones.push(stone);
      const shine = spr("rl_glow");
      shine.tint = K.gold;
      this.shines.push(shine);
      this.lights.addChild(shine);
    }
    this.plate.tint = R.plate.tint;
    this.plate.scale.set(R.plate.k);
    this.dial.addChild(this.well, ...this.blades, ...this.quarters, ...this.sockets);
    this.body.addChild(this.dial, this.plate, ...this.stones, this.old, this.num);
    for (let i = 0; i < L.n; i++) {
      const s = spr("rl_glow"), a = UP + (i / L.n) * TAU;
      s.position.set(Math.cos(a) * L.r * R.d, Math.sin(a) * L.r * R.d);
      s.tint = K.warm;
      this.dots.push(s);
      this.lights.addChild(s);
    }
    for (const s of this.tails) {
      s.anchor.x = gearsLook.gear.tail.ax;
      s.blendMode = "add";
      this.trails.addChild(s);
    }
    this.glow.tint = K.ember;
    this.fire.tint = I.tint;
    this.fire.scale.set(I.k * R.d / I.d);
    this.lights.addChildAt(this.fire, 0);
    this.lights.addChild(this.glow, this.head);
    for (const s of this.lights.children) s.blendMode = "add";
    this.hide();
  }
  hide(): void {
    this.body.visible = this.lights.visible = this.trails.visible = false;
  }
  /** between the dial's own stones, the first one right of the top */
  private angle(i: number): number {
    return UP + ((i + 0.5) / this.set.length) * TAU + this.turned;
  }
  /** where the stone `i` is to be set, on the stage */
  seatX(i: number): number {
    return reelsLook.stage.w / 2 + Math.cos(this.angle(i)) * this.reach;
  }
  seatY(i: number): number {
    return this.y + Math.sin(this.angle(i)) * this.reach;
  }
  /** how big it is now that it stands behind them; how far from its middle the stones are */
  get grown(): number {
    return lerp(1, G.k, this.back);
  }
  get reach(): number {
    return S.r * this.grown;
  }
  /** `y`: where it stands, `to`: where the sum is to stand */
  place(y: number, to: number): void {
    this.y = y;
    this.toY = to - y;
    this.body.position.set(reelsLook.stage.w / 2, y);
    this.lights.position.copyFrom(this.body.position);
    this.trails.position.copyFrom(this.body.position);
  }
  /** the stones are to fly together there */
  aim(to: number): void {
    this.toY = to - this.y;
  }
  open(): void {
    this.t = this.second = this.filled = this.back = 0;
    this.gone = this.freed = this.whole = -1;
    this.since = this.struck = this.moved = 1;
    this.turned = this.turnFrom = this.turnTo = this.burns = 0;
    this.set.fill(-1);
    this.struckAt.fill(-1);
    this.lastX.fill(0);
    this.lastY.fill(0);
    this.num.visible = this.old.visible = false;
    this.body.visible = this.lights.visible = this.trails.visible = true;
    this.step(0, 0, 1, 0);
  }
  /** all its quarters are in their places */
  get locked(): boolean {
    return this.body.visible && this.t >= R.inS;
  }
  /** the shutter springs open */
  release(): void {
    this.freed = 0;
  }
  /** a heartbeat of the last second */
  beat(): void {
    this.struck = 0;
  }
  /** a stone has come to its place */
  fill(i: number): void {
    if (this.gone >= 0) return;
    this.set[i] = 0;
    this.filled++;
    this.chain = 0;
    this.newest = i;
    this.struck = Math.min(this.struck, R.beat.s / 2);
  }
  /** all but the last of the seats are taken: the whole dial moves on by a seat with a snap, all its stones flare */
  advance(): void {
    this.turnFrom = this.turned;
    this.turnTo += TAU / this.set.length;
    this.moved = this.struck = 0;
  }
  /** all eight are in */
  get crowned(): boolean {
    return this.whole >= 0;
  }
  /** the last stone of all has locked: «8» strikes the second out, the flare runs round the stones */
  complete(): void {
    this.whole = this.since = 0;
    this.old.visible = false;
    this.num.texture = this.eight;
    this.num.visible = true;
  }
  /** caught them all, or the time is over */
  close(): void {
    this.gone = 0;
  }
  /** `sec`: the number that stands now; `left`: 1 to 0, what is left of the time; `hot`: how near the end. True in the frame the shutter has slammed. */
  step(dt: number, sec: number, left: number, hot: number): boolean {
    if (!this.body.visible) return false;
    this.t += dt;
    this.since += dt;
    this.struck += dt;
    this.chain += dt;
    this.moved += dt;
    if (this.whole >= 0) this.whole += dt;
    this.turned = lerp(this.turnFrom, this.turnTo, outBack(this.moved / A.s, A.over));
    this.burns = approach(this.burns, this.gone < 0 && hot > 0 ? 1 : 0, I.rate, dt);
    if (this.freed >= 0) this.freed += dt;
    const was = this.gone, over = was >= 0;
    if (over) this.gone += dt;
    const slam = E.hold + E.shutS, now = over && was < slam && this.gone >= slam;
    if (over) this.back = Math.max(0, this.back - dt / G.foreS);
    else if (this.freed > G.wait) this.back = outCubic((this.freed - G.wait) / G.backS);
    const k = (1 + R.beat.k * (1 - clamp01(this.struck / R.beat.s)) ** 2) * this.grown, sink = over ? E.drop * ring(this.gone - slam, E.hz, E.damp) : 0;
    this.body.scale.set(k);
    this.lights.scale.set(k);
    this.body.y = this.lights.y = this.y + sink;
    // while the gears fly it is a part of the stage behind them; in the last second it comes forward a little
    this.dial.alpha = lerp(1, G.a + G.more * this.burns, this.back);
    this.plate.alpha = R.plate.a * this.back;
    this.plate.visible = this.back > 0;
    this.lights.alpha = lerp(1, G.lights + G.more * this.burns, this.back) * clamp01((this.t - R.inS) / R.beat.s) * (over ? 1 - clamp01((this.gone - slam - E.wait) / E.outS) : 1);
    this.fire.visible = this.burns > I.few;
    this.fire.alpha = this.burns * (lerp(I.a, I.hot, hot) + I.beat * Math.max(0, 1 - this.struck / R.beat.s));
    this.frame(dt, over ? clamp01((this.gone - slam - E.wait) / E.apartS) : 0);
    this.shutter(over);
    this.jewels(dt, over ? clamp01((this.gone - slam) / E.stonesS) : 0);
    this.lit(left, hot);
    this.fuse(dt, left, hot, k);
    this.count(sec, hot);
    if (this.gone > slam + E.wait + E.apartS) this.hide();
    return now;
  }
  /** the quarters: each is thrown in on a bow, strikes its place at full speed, is pressed in and springs; `apart`: how far they have flown out again, every one its own way */
  private frame(dt: number, apart: number): void {
    const tint = mixTint(mixTint(mixTint(R.tint, G.tint, this.back), R.ember, this.burns), R.bright, Math.max(apart, 1 - clamp01(Math.abs(this.t - R.inS) / R.beat.s), A.lit * bell(this.moved / A.flareS))), out = outQuad(apart);
    for (let q = 0; q < FOUR; q++) {
      const s = this.quarters[q], law = LAWS[q], since = this.t - Q.lags[q] - Q.s, u = clamp01(1 + since / Q.s), far = 1 - inQuad(u), a = (q / FOUR) * TAU + this.turned, b = a + Q.turn * far + law.off * out;
      const r = Q.r * R.d + Q.from * far - Q.kick * ring(since, Q.hz, Q.damp) + Q.out * law.v * out, x = Math.sin(b) * r, y = -Math.cos(b) * r + Q.fall * apart * apart;
      s.visible = u > 0;
      s.position.set(x, y);
      s.rotation = a + (q % 2 ? 1 : -1) * Q.tumble * far + law.turn * Q.spin * out;
      s.scale.set((R.d / Q.whole) * lerp(1, Q.big, far + out / 2));
      s.alpha = clamp01((1 - apart) / Q.melt);
      s.tint = tint;
      this.trail(q, x, y, dt, apart > 0 ? s.alpha * T.out : this.locked ? 0 : 1);
      if (since < 0 || this.struckAt[q] >= 0) continue;
      this.struckAt[q] = this.t;
      throwLights(this.sparks, this.body.x + x, this.body.y + y, Q.streaks);
    }
  }
  private trail(q: number, x: number, y: number, dt: number, a: number): void {
    const s = this.tails[q], fresh = this.lastX[q] === 0 && this.lastY[q] === 0, dx = x - this.lastX[q], dy = y - this.lastY[q], v = dt > 0 && !fresh ? Math.hypot(dx, dy) / dt : 0, quick = clamp01((v - T.from) / (T.full - T.from));
    this.lastX[q] = x;
    this.lastY[q] = y;
    s.visible = quick > 0;
    s.position.set(x, y);
    s.rotation = Math.atan2(dy, dx);
    s.scale.set(T.k * quick, T.wide);
    s.alpha = T.a * quick * a;
  }
  /** the leaves turn aside and slide under the dial; at the end they slam */
  private shutter(over: boolean): void {
    const come = clamp01((this.t - R.inS) / B.inS), tremble = this.freed < 0 ? B.tremble * Math.sin(this.t * B.hz) * come : 0, slam = E.hold + E.shutS;
    const go = this.freed - B.pressS;
    let open = this.freed < 0 ? 0 : go < 0 ? (B.press / B.turn) * bell(this.freed / B.pressS / 2) : outBack(go / B.openS, B.over); // not-look: half a swing: it lets go at its farthest
    if (over) open = Math.min(open, 1 - inCubic((this.gone - E.hold) / E.shutS));
    const away = over ? clamp01((this.gone - slam - E.wait) / E.apartS) : 0;
    this.well.visible = come >= 1 && away <= 0;
    for (let i = 0; i < B.n; i++) {
      const s = this.blades[i], a = ((i + 0.5) / B.n) * TAU, k = lerp(1, B.least, Math.max(0, open)), law = LAWS[i % FOUR], r = B.r + B.out * law.v * outQuad(away);
      s.visible = come > 0 && away < 1 && open < 1;
      // they grow in from under the dial, one after another
      const u = outCubic(come * B.n - i * B.lag * B.n);
      s.position.set(Math.sin(a) * r, -Math.cos(a) * r);
      s.rotation = a + B.turn * open + tremble + law.turn * Q.spin * outQuad(away);
      s.scale.set(k * u);
      s.alpha = clamp01((1 - away) / Q.melt);
      s.tint = mixTint(R.bright, B.tint, bell(open));
    }
  }
  /** the stones that are set; `gather`: how far they have flown together */
  private jewels(dt: number, gather: number): void {
    const g = inCubic(gather);
    for (let i = 0; i < this.set.length; i++) {
      const hole = this.sockets[i], stone = this.stones[i], a = this.angle(i) + S.swirl * g, on = this.set[i] >= 0;
      const shine = this.shines[i], over = this.gone >= 0;
      hole.alpha = over ? 1 - clamp01(this.gone / S.outS) : 1;
      hole.visible = this.locked && hole.alpha > 0;
      hole.scale.set(S.hole * outBack((this.t - R.inS) / S.inS - i * S.lag, S.over));
      hole.position.set(Math.cos(a) * S.r, Math.sin(a) * S.r);
      stone.visible = shine.visible = on && gather < 1;
      stone.alpha = lerp(1, G.stones, this.back);
      if (!stone.visible) continue;
      this.set[i] += dt;
      const u = clamp01(this.set[i] / S.lockS), r = S.r * (1 - g) + S.bulge * bell(gather), run = Math.max(i < this.newest ? bell((this.chain - (this.newest - i) * S.chain.lag) / S.chain.s) : 0, A.stones * bell(this.moved / A.flareS), this.lap(i));
      stone.position.set(Math.cos(a) * r, Math.sin(a) * r + this.toY * g);
      stone.rotation = S.turn * (1 - outBack(u, S.over));
      stone.scale.set(S.k * lerp(S.big, 1, outBack(u, S.over)) * (1 + S.swell * g + S.flare.k * bell((this.gone - i * S.flare.lag) / S.flare.s) + S.chain.k * run));
      shine.position.copyFrom(stone.position);
      shine.scale.set(S.glow.k * (1 + S.swell * g));
      shine.alpha = S.glow.a + S.glow.amp * Math.sin(this.t * S.glow.hz + i) + S.chain.a * run;
    }
  }
  /** all eight are in: the flare on its way round them, at the stone `i` */
  private lap(i: number): number {
    const Z = A.eight;
    let most = 0;
    if (this.whole >= 0) for (let l = 0; l < Z.laps; l++) most = Math.max(most, bell((this.whole - (i + l * this.set.length) * Z.lag) / Z.flareS));
    return most * Z.flare;
  }
  private lit(left: number, hot: number): void {
    const tint = mixTint(K.warm, K.ember, hot);
    for (let i = 0; i < this.dots.length; i++) {
      const s = this.dots[i], on = this.gone >= 0 ? clamp01(this.gone / S.outS) : clamp01(left * L.n - (L.n - 1 - i)), wave = 0.7 + 0.3 * Math.sin(this.t * L.waveHz + i * L.step); // not-look: a wave along the chain
      s.alpha = Math.max(L.off, on * L.a * wave, this.struck < R.beat.s ? 1 - this.struck / R.beat.s : 0);
      s.scale.set(L.k * (1 + on * hot * L.hotK));
      s.tint = tint;
    }
  }
  /** the light that runs along the ring; the lights behind it are out */
  private fuse(dt: number, left: number, hot: number, k: number): void {
    const { head, glow } = this, on = left < 1 && left > 0 && this.gone < 0, a = UP + (1 - left) * TAU, x = Math.cos(a) * L.r * R.d, y = Math.sin(a) * L.r * R.d;
    head.visible = glow.visible = on;
    if (!on) return;
    const beat = 1 + H.beat * Math.sin(this.t * H.hz);
    head.position.set(x, y);
    glow.position.set(x, y);
    const small = lerp(1, G.head, this.back);
    head.scale.set(H.k * beat * small * (1 + hot / 2));
    head.rotation += dt * 3;
    glow.scale.set(H.glow * beat * small * (1 + hot / 2));
    this.owed += dt * (1 + hot);
    if (this.owed < lerp(H.every, G.every, this.back)) return;
    this.owed = 0;
    fly(this.sparks, gearsLook.fuse, this.body.x + x * k, this.body.y + y * k, 2);
  }
  /** the number flips up and away as the next one flips in under it */
  private count(sec: number, hot: number): void {
    const { num, old } = this;
    if (sec !== this.second && sec > 0 && this.gone < 0 && this.whole < 0) {
      this.since = 0;
      old.texture = num.texture;
      old.visible = this.second > 0;
      num.texture = this.pics[sec - 1];
      num.visible = true;
    }
    this.second = sec;
    if (this.whole >= 0) return this.eighth(hot);
    num.visible &&= this.gone < 0;
    old.visible &&= this.since < N.outS && this.gone < 0;
    const u = clamp01((this.since - N.outS) / N.inS), v = clamp01((this.since - N.inS) / N.fadeS), up = inQuad(this.since / N.outS), tint = mixTint(N.tint, N.hot, Math.max(hot, 1 - v));
    num.scale.set(N.k * lerp(N.wide, 1, u), N.k * outBack(u, N.over));
    num.y = N.y * (1 - outCubic(u));
    // in the last second the rays behind it are brighter: it stands out of them as the ones before it did
    num.alpha = lerp(lerp(1, lerp(N.rest, 1, hot), v), lerp(G.num[0], G.num[1], v) + G.more * this.burns, this.back);
    old.alpha = num.alpha;
    num.tint = old.tint = tint;
    old.scale.set(N.k, N.k * (1 - up));
    old.y = -N.y * up;
  }
  /** the number of the caught ones: it comes from the player's side and stands till the shutter closes over it */
  private eighth(hot: number): void {
    const { num } = this, Z = A.eight, u = clamp01(this.whole / Z.s), shut = this.gone < 0 ? 0 : inCubic(this.gone / (E.hold + E.shutS));
    num.visible = shut < 1;
    num.y = 0;
    num.alpha = 1;
    num.tint = mixTint(N.tint, N.hot, Math.max(hot, 1 - u));
    num.scale.set(N.k * lerp(Z.from, 1, outBack(u, Z.over)) * (1 - shut));
  }
}
