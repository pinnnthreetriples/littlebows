// The hands of the watch of «Тапай, заводи» and how their speed is seen. One leads, the great ruby one: every tap leaves it faster than it was and it keeps that speed. Behind it lies a golden trail as
// long as it is fast; the hour hand follows it as in any clock, and speeds up with it where the great one is too quick for the eye.
import { Container, Mesh, MeshGeometry, type Sprite } from "pixi.js";
import { watchLook as L } from "../../design/parts/reelsWatch";
import { approach, clamp01, lerp, outBack, smooth, TAU } from "../../fx/curves";
import { blink, part, spr } from "./parts";
import { climbed, pace } from "./windPace";

const H = L.hands, D = L.disc, B = L.blur, W = L.sweep;
/** a frame of the page: a hand that has run on for longer is not smeared over more */
const FRAME = 1 / 60;

/** two triangles between one spoke of the trail and the next */
const QUAD = [0, 1, 2, 1, 3, 2] as const; // not-look: corners

export type Run = "wind" | "breath" | "storm" | "down";

/** The trail: a sector of the painted fan of light, drawn together or out to any length. It is brightest at the hand and dies away behind it. */
class Sweep extends Mesh<MeshGeometry> {
  private readonly pos: Float32Array;
  private long = -1;
  constructor() {
    const n = W.segs, uv = new Float32Array((n + 1) * 4), idx = new Uint32Array(n * QUAD.length), t = part("rl_wa_sweep"), [r0, r1] = W.r;
    for (let i = 0; i <= n; i++) {
      const a = -TAU / 4 - (i / n) * W.turn;
      for (let k = 0; k < 2; k++) {
        uv[i * 4 + k * 2] = 0.5 + (Math.cos(a) * (k ? r1 : r0)) / t.width;
        uv[i * 4 + k * 2 + 1] = 0.5 + (Math.sin(a) * (k ? r1 : r0)) / t.height;
      }
      if (i < n) idx.set(QUAD.map((q) => q + i * 2), i * QUAD.length);
    }
    const geometry = new MeshGeometry({ positions: new Float32Array((n + 1) * 4), uvs: uv, indices: idx });
    super({ geometry, texture: t });
    this.pos = geometry.getBuffer("aPosition").data as Float32Array;
    this.draw(0);
  }
  /** `long`: rad behind the hand, which points up */
  draw(long: number): void {
    if (Math.abs(long - this.long) < 0.002) return; // not-look: nobody sees less
    this.long = long;
    const { pos } = this, n = W.segs, [r0, r1] = W.r;
    for (let i = 0; i <= n; i++) {
      const a = -TAU / 4 - (i / n) * long, c = Math.cos(a), s = Math.sin(a);
      pos[i * 4] = c * r0;
      pos[i * 4 + 1] = s * r0;
      pos[i * 4 + 2] = c * r1;
      pos[i * 4 + 3] = s * r1;
    }
    this.geometry.getBuffer("aPosition").update();
    this.onViewUpdate();
  }
}

export class Hands {
  readonly body = new Container({ label: "windHands" });
  /** the gold of their speed, on the enamel and under the numerals: laid over it, not added, or gold and blue make white */
  readonly gold = new Container({ label: "windHandsGold" });
  /** rounds a second of the great hand now, with what the last tap has thrown on */
  v = 0;
  /** where the great hand points; how far it has run in all: the movement and the lights run with it */
  angle = 0;
  run = 0;
  private speed = 0;
  private kick = 0;
  private seen = 0;
  private minute = 0;
  private hour = 0;
  private trail = 0;
  /** they snap to the twelve: since when, from where, to where */
  private snapT = -1;
  private readonly snaps = new Float64Array(4); // not-look: two hands, from and to
  private readonly minuteHand = spr("rl_wa_minute");
  private readonly hourHand = spr("rl_wa_hour");
  private readonly ghosts: Sprite[] = [];
  private readonly sweep = new Sweep();
  private readonly discs = [blink("rl_wa_disc"), blink("rl_wa_disc")] as const;

  constructor() {
    const P = L.parts;
    for (let i = 0; i < B.ghosts; i++) this.ghosts.push(blink("rl_wa_minute"));
    for (const g of [...this.ghosts, this.minuteHand]) g.anchor.y = P.minute;
    this.hourHand.anchor.y = P.hour;
    this.body.addChild(this.hourHand, ...this.ghosts, this.minuteHand, spr("rl_wa_hub"));
    this.discs.forEach((d, i) => (d.tint = D.tints[i]));
    this.gold.addChild(...this.discs, this.sweep);
  }
  /** they stand at ten past ten and begin to tick */
  fresh(): void {
    this.speed = H.ladder[0];
    this.kick = this.run = this.v = this.trail = this.seen = 0;
    this.minute = 1 / 6; // not-look: ten past ten, as every watch in a shop window
    this.hour = 10 / 12; // not-look: the same
    this.snapT = -1;
  }
  /** how far up its ladder the hand is, 0..1, for all that speeds up with it: of the throw of a tap it feels only a part, or it would all but stop after each */
  get climb(): number {
    return this.seen;
  }
  /** a tap: `to`, how far it is wound with it */
  hit(to: number): void {
    // thrown past the speed this tap earns it, never under the one it had
    this.kick = Math.max(this.kick, pace(to) * H.kick.share + H.kick.more);
  }
  step(dt: number, mood: Run, share: number): void {
    const was = this.minute;
    if (mood === "breath") this.snap(dt);
    else {
      this.snapT = -1;
      const storm = mood === "storm", down = mood === "down";
      this.speed = approach(this.speed, down ? 0 : storm ? H.storm : pace(share), down ? H.stop : storm ? H.stormRate : H.rate, dt);
      // the throw of a tap to the end, however long the frame is
      const left = Math.exp(-H.damp * dt), thrown = (this.kick * (1 - left)) / H.damp, by = this.speed * dt + thrown;
      this.kick *= left;
      this.v = this.speed + this.kick;
      this.seen = climbed(this.speed + this.kick * H.kick.seen);
      this.run += by;
      this.minute += by;
      this.hour += by / H.hour;
    }
    this.draw(this.minute - was, dt);
  }
  /** the clock has struck: both meet at the twelve and stand */
  private snap(dt: number): void {
    const s = this.snaps;
    if (this.snapT < 0) {
      this.snapT = 0;
      s[0] = this.minute;
      s[2] = this.hour;
      for (let i = 0; i < s.length; i += 2) s[i + 1] = Math.ceil(s[i] + 0.3); // not-look: always onwards, never back
    }
    this.snapT += dt;
    const u = clamp01(this.snapT / H.breathS), q = u * (2 - u);
    this.minute = lerp(s[0], s[1], q);
    this.hour = lerp(s[2], s[3], q);
    this.speed = this.kick = 0;
    this.v = u < 1 ? pace(1) * (1 - q) : 0;
    this.seen = climbed(this.v);
  }
  /** `turned`: rounds in this frame */
  private draw(turned: number, dt: number): void {
    const { v, ghosts, sweep } = this, step = 1 / H.ticks, whole = Math.floor(this.minute * H.ticks) * step, part = (this.minute - whole) / step;
    // slow, it ticks: it stands and jumps to its next place; quicker, the ticks run together
    const run = smooth(H.tickTo[0], H.tickTo[1], v), at = this.snapT < 0 && run < 1 ? lerp(whole + step * outBack(part / H.tick), this.minute, run) : this.minute;
    const a = (this.angle = at * TAU), blur = smooth(B.from, B.to, v), swept = (turned * TAU * Math.min(1, FRAME / Math.max(dt, FRAME))) / (B.ghosts + 1);
    this.minuteHand.rotation = a;
    this.minuteHand.alpha = lerp(1, B.hand, blur);
    for (let i = 0; i < ghosts.length; i++) {
      ghosts[i].visible = blur > 0;
      ghosts[i].rotation = a - swept * (i + 1);
      ghosts[i].alpha = (blur * B.ghost) / (i + 1);
    }
    this.hourHand.rotation = this.hour * TAU;
    // as long as the hand is fast; it lies still behind a hand that ticks
    const k = climbed(v), long = run > 0 ? lerp(W.long[0], W.long[1], k) * run : 0, disc = smooth(D.from, D.to, v) * D.a;
    this.trail = approach(this.trail, long, W.rate, dt);
    sweep.visible = this.trail > 0.05; // not-look: shorter, the hand covers it
    sweep.rotation = a;
    sweep.alpha = lerp(W.a[0], W.a[1], k);
    if (sweep.visible) sweep.draw(this.trail);
    for (let i = 0; i < 2; i++) {
      const d = this.discs[i];
      d.alpha = disc;
      d.visible = disc > 0.01; // not-look: as good as out
      d.rotation = this.run * TAU * D.turns[i];
    }
  }
}
