// The clock of «Лови шестерёнки»: four quarters of a dial fly in and lock, a shutter of six enamel leaves opens in its middle and lets the gears out. A fuse
// burns round it and puts a chain of lights out one by one, the seconds flip over in its middle, the stones of the caught gears are set into its enamel.
// When the time is over the shutter slams, the stones fly together where the sum is to stand, and the dial comes apart into its quarters.
import { Container, type Sprite, type Texture } from "pixi.js";
import { reelsLook } from "../../../design/parts/reels";
import { gearsLook } from "../../../design/parts/reelsGears";
import { bell, clamp01, inCubic, inQuad, lerp, mixTint, outBack, outCubic, ring, TAU } from "../../../fx/curves";
import { type Emitter, fly } from "../../../fx/particles";
import { bake, middle, part, round, spr } from "../parts";

const R = gearsLook.ring, L = R.lights, H = R.head, N = R.count, Q = R.quarters, B = R.blades, S = R.seats, E = R.end, K = gearsLook.colors, UP = -Math.PI / 2, FOUR = 4;

/** what is seen in the open shutter: deep, warm, darker at its edge */
const wellTex = (): Texture => bake("rl:gearWell", R.well.d, R.well.d, (c) => {
  const r = R.well.d / 2, g = c.createRadialGradient(r, r, 0, r, r, r);
  for (const [at, color] of R.well.stops) g.addColorStop(at, color);
  round(c, r, r, r, g);
});

export class ClockRing {
  /** the dial and the number (under the gears); their lights */
  readonly body = new Container({ label: "clockRing" });
  readonly lights = new Container({ label: "clockLights" });
  private readonly well = middle(wellTex());
  private readonly quarters = Array.from({ length: FOUR }, () => spr("rl_pt_dial"));
  private readonly blades = Array.from({ length: B.n }, () => spr("rl_pt_blade"));
  /** where a stone is to be set, the stones */
  private readonly sockets: Sprite[] = [];
  private readonly stones: Sprite[] = [];
  private readonly shines: Sprite[] = [];
  private readonly set: Float32Array;
  private readonly pics = [part("rl_bw_d1"), part("rl_bw_d2"), part("rl_bw_d3")];
  private readonly num = middle(this.pics[0]);
  private readonly old = middle(this.pics[0]);
  private readonly dots: Sprite[] = [];
  private readonly head = spr("rl_vd_burst");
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
  private y = 0;
  private toY = 0;
  private filled = 0;
  constructor(private readonly sparks: Emitter, n: number) {
    this.set = new Float32Array(n);
    for (const s of this.quarters) s.scale.set(R.d / Q.whole);
    for (const s of this.blades) s.anchor.set(0.5, 0);
    for (let i = 0; i < n; i++) {
      const hole = spr("rl_pt_hub"), stone = spr("rl_pt_hub"), a = this.angle(i);
      hole.tint = S.tint;
      hole.scale.set(S.k * S.hole);
      hole.position.set(Math.cos(a) * S.r, Math.sin(a) * S.r);
      this.sockets.push(hole);
      this.stones.push(stone);
      const shine = spr("rl_glow");
      shine.tint = K.gold;
      this.shines.push(shine);
      this.lights.addChild(shine);
    }
    this.body.addChild(this.well, ...this.blades, ...this.quarters, ...this.sockets, ...this.stones, this.old, this.num);
    for (let i = 0; i < L.n; i++) {
      const s = spr("rl_glow"), a = UP + (i / L.n) * TAU;
      s.position.set(Math.cos(a) * L.r * R.d, Math.sin(a) * L.r * R.d);
      s.tint = K.warm;
      this.dots.push(s);
      this.lights.addChild(s);
    }
    this.glow.tint = K.ember;
    this.lights.addChild(this.glow, this.head);
    for (const s of this.lights.children) s.blendMode = "add";
    this.hide();
  }
  hide(): void {
    this.body.visible = this.lights.visible = false;
  }
  /** between the dial's own stones, the first one right of the top */
  private angle(i: number): number {
    return UP + ((i + 0.5) / this.set.length) * TAU;
  }
  /** where the stone `i` is to be set, on the stage */
  seatX(i: number): number {
    return reelsLook.stage.w / 2 + Math.cos(this.angle(i)) * S.r;
  }
  seatY(i: number): number {
    return this.y + Math.sin(this.angle(i)) * S.r;
  }
  /** `y`: where it stands, `to`: where the sum is to stand */
  place(y: number, to: number): void {
    this.y = y;
    this.toY = to - y;
    this.body.position.set(reelsLook.stage.w / 2, y);
    this.lights.position.copyFrom(this.body.position);
  }
  open(): void {
    this.t = this.second = this.filled = 0;
    this.gone = this.freed = -1;
    this.since = this.struck = 1;
    this.set.fill(-1);
    this.num.visible = this.old.visible = false;
    this.body.visible = this.lights.visible = true;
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
    this.struck = Math.min(this.struck, R.beat.s / 2);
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
    if (this.freed >= 0) this.freed += dt;
    const was = this.gone, over = was >= 0;
    if (over) this.gone += dt;
    const slam = E.hold + E.shutS, now = over && was < slam && this.gone >= slam;
    const k = 1 + R.beat.k * (1 - clamp01(this.struck / R.beat.s)) ** 2, sink = over ? E.drop * ring(this.gone - slam, E.hz, E.damp) : 0;
    this.body.scale.set(k);
    this.lights.scale.set(k);
    this.body.y = this.lights.y = this.y + sink;
    this.lights.alpha = clamp01((this.t - R.inS) / R.beat.s) * (over ? 1 - clamp01((this.gone - slam - E.wait) / E.outS) : 1);
    this.frame(hot, over ? clamp01((this.gone - slam - E.wait) / E.apartS) : 0);
    this.shutter(over);
    this.jewels(dt, over ? clamp01((this.gone - slam) / E.stonesS) : 0);
    this.lit(left, hot);
    this.fuse(dt, left, hot, k);
    this.count(sec, hot);
    if (this.gone > slam + E.wait + E.apartS) this.hide();
    return now;
  }
  /** the quarters: they fly in from the four sides one after another and lock; `apart`: how far they have flown out again */
  private frame(hot: number, apart: number): void {
    const tint = mixTint(R.tint, R.bright, Math.max(hot, apart, 1 - clamp01(Math.abs(this.t - R.inS) / R.beat.s))), out = inQuad(apart);
    for (let q = 0; q < FOUR; q++) {
      const s = this.quarters[q], u = clamp01((this.t - q * Q.lag) / (R.inS - (FOUR - 1) * Q.lag)), in1 = 1 - inCubic(u), a = (q / FOUR) * TAU + Q.turn * in1, r = Q.r * R.d + Q.from * in1 + Q.out * out, sign = q % 2 ? 1 : -1;
      s.position.set(Math.sin(a) * r, -Math.cos(a) * r + Q.fall * out * apart);
      s.rotation = a + sign * (Q.tumble * in1 + Q.spin * out);
      s.scale.set((R.d / Q.whole) * lerp(Q.big, 1, 1 - in1));
      s.alpha = clamp01(u * 4) * (1 - inCubic(apart)); // not-look: it is seen at once
      s.tint = tint;
    }
  }
  /** the leaves turn aside and slide under the dial; at the end they slam */
  private shutter(over: boolean): void {
    const come = clamp01((this.t - R.inS) / B.inS), tremble = this.freed < 0 ? B.tremble * Math.sin(this.t * B.hz) * come : 0, slam = E.hold + E.shutS;
    let open = this.freed < 0 ? 0 : outBack(this.freed / B.openS, B.over);
    if (over) open = Math.min(open, 1 - inCubic((this.gone - E.hold) / E.shutS));
    const away = over ? clamp01((this.gone - slam - E.wait) / E.apartS) : 0;
    this.well.visible = come >= 1 && away <= 0;
    for (let i = 0; i < B.n; i++) {
      const s = this.blades[i], a = ((i + 0.5) / B.n) * TAU, k = lerp(1, B.least, open), r = B.r + B.out * inQuad(away);
      s.visible = come > 0 && away < 1 && open < 1;
      // they grow in from under the dial, one after another
      const u = outCubic(come * B.n - i * B.lag * B.n);
      s.position.set(Math.sin(a) * r, -Math.cos(a) * r);
      s.rotation = a + B.turn * open + tremble + (i % 2 ? 1 : -1) * Q.spin * away;
      s.scale.set(k * u);
      s.alpha = 1 - away;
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
      hole.scale.set(S.k * S.hole * outBack((this.t - R.inS) / S.inS - i * S.lag, S.over));
      stone.visible = shine.visible = on && gather < 1;
      if (!stone.visible) continue;
      this.set[i] += dt;
      const u = clamp01(this.set[i] / S.lockS), r = S.r * (1 - g) + S.bulge * bell(gather);
      stone.position.set(Math.cos(a) * r, Math.sin(a) * r + this.toY * g);
      stone.rotation = S.turn * (1 - outBack(u, S.over));
      stone.scale.set(S.k * lerp(S.big, 1, outBack(u, S.over)) * (1 + S.swell * g + S.flare.k * bell((this.gone - i * S.flare.lag) / S.flare.s)));
      shine.position.copyFrom(stone.position);
      shine.scale.set(S.glow.k * (1 + S.swell * g));
      shine.alpha = S.glow.a + S.glow.amp * Math.sin(this.t * S.glow.hz + i);
    }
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
    head.scale.set(H.k * beat * (1 + hot / 2));
    head.rotation += dt * 3;
    glow.scale.set(H.glow * beat * (1 + hot / 2));
    this.owed += dt * (1 + hot);
    if (this.owed < H.every) return;
    this.owed = 0;
    fly(this.sparks, gearsLook.fuse, this.body.x + x * k, this.body.y + y * k, 2);
  }
  /** the number flips up and away as the next one flips in under it */
  private count(sec: number, hot: number): void {
    const { num, old } = this;
    if (sec !== this.second && sec > 0 && this.gone < 0) {
      this.since = 0;
      old.texture = num.texture;
      old.visible = this.second > 0;
      num.texture = this.pics[sec - 1];
      num.visible = true;
    }
    this.second = sec;
    num.visible &&= this.gone < 0;
    old.visible &&= this.since < N.inS && this.gone < 0;
    const u = clamp01(this.since / N.inS), v = clamp01((this.since - N.inS) / N.fadeS), up = inQuad(u), tint = mixTint(N.tint, N.hot, Math.max(hot, 1 - v));
    num.scale.set(N.k * lerp(N.wide, 1, u), N.k * outBack(u, N.over));
    num.y = N.y * (1 - outCubic(u));
    num.alpha = lerp(1, N.rest, v);
    num.tint = old.tint = tint;
    old.scale.set(N.k, N.k * (1 - up));
    old.y = -N.y * up;
  }
}
