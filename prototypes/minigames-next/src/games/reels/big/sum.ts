// The number of a big win: free gold digits before the whole scene, on no plate. It falls in digit by digit; before each next show it draws itself together, trembles and glows, and the show's blow
// makes it of another stuff: gold on violet, gold in violet fire, white gold on ruby. Every hundred is a punch, a beat of the show makes it leap. While the hat takes all the rest it springs clear
// of it, and at the end its digits go up into the counter one after another.
import { Container } from "pixi.js";
import { bigLook } from "../../../design/parts/reelsBig";
import { digitsLook } from "../../../design/parts/reelsDigits";
import { bell, clamp01, lerp, mixTint, outBack, outCubic } from "../../../fx/curves";
import { type Metal, Numerals } from "../numerals";
import { middle, whiteLight } from "../parts";

const P = bigLook.sum, C = P.charge, B = P.blow, A = P.aura, WHITE = 0xffffff; // not-look: no tint

export class Sum {
  /** the night behind it; the lights over it */
  readonly body = new Container({ label: "bigSum" });
  readonly shine = new Container({ label: "bigSumShine" });
  /** where the digits stand while the show lasts */
  readonly seat = new Container({ label: "bigRowSeat" });
  readonly numbers = new Numerals(["d", "e"], "rl_bw_star");
  readonly row = this.numbers.row;
  readonly glow = this.numbers.glow;
  private readonly night = middle(whiteLight());
  private readonly aura = middle(whiteLight());
  private value = -1;
  /** each whole one of this is a punch */
  unit = 100;
  /** how far each show is drawn out in its field; how much higher its number stands in a low field, the show's units */
  readonly stretch: number[] = P.y.map(() => 1);
  readonly up: number[] = P.y.map(() => 0);
  /** which show it stands in; where it is, how big, and what it is made of */
  private tier = 0;
  private y = 0;
  private k = 1;
  private made = -1;
  /** s since: it came, a blow pressed it, a hundred came, the whole sum began to lock, a beat, the show's blow made it new, a light ran over it; it gathers itself, for how long */
  private t = -1;
  private hit = Infinity;
  private hundred = Infinity;
  private stands = -1;
  private beaten = Infinity;
  private struck = Infinity;
  private gleam = 0;
  private charged = -1;
  private charging = 0;
  /** where the light is that runs round the theatre, 0..1 of a round from the top; below 0: none */
  runs = -1;
  /** how near the eye is to the show now: a blow draws all of it bigger */
  near = 1;
  /** how hard it holds its breath; how much of the light is out */
  shiver = 0;
  hush = 0;
  constructor() {
    this.night.tint = P.night.tint;
    this.aura.blendMode = "add";
    this.body.addChild(this.night);
    this.shine.addChild(this.aura);
    this.seat.addChild(this.row);
    this.numbers.drop = digitsLook.born.up;
    this.hide();
  }
  hide(): void {
    this.body.visible = this.shine.visible = this.row.visible = this.glow.visible = false;
    this.seat.addChild(this.row);
    this.t = this.stands = this.charged = this.runs = this.value = this.made = -1;
    this.hit = this.hundred = this.beaten = this.struck = Infinity;
    this.shiver = this.hush = this.tier = this.gleam = 0;
    this.row.tint = WHITE;
    this.row.alpha = 1;
    this.numbers.clear();
    this.become(0);
  }
  /** it falls in, in the show `tier` */
  open(tier: number): void {
    this.t = 0;
    this.move(tier, true);
    this.become(tier);
    this.body.visible = this.shine.visible = this.row.visible = this.glow.visible = true;
  }
  /** the next show: it goes over there, or is there at once */
  move(tier: number, at: boolean): void {
    this.tier = tier;
    if (!at) return;
    this.y = this.seatY;
    this.k = this.size;
  }
  private get seatY(): number {
    return P.y[this.tier] * this.stretch[this.tier] - this.up[this.tier];
  }
  /** as big as the show lets it be, no wider than its room */
  private get size(): number {
    return Math.min(P.size[this.tier], P.room[this.tier] / Math.max(1, this.numbers.wide));
  }
  get on(): boolean {
    return this.t >= 0;
  }
  /** how far from its middle its ends are, the show's units */
  get half(): number {
    return (this.numbers.wide * this.k) / 2;
  }
  private become(tier: number): void {
    if (this.made === tier) return;
    this.made = tier;
    this.numbers.dress(P.metal[tier] as Metal, P.body[tier]);
    this.aura.tint = A.tint[tier];
  }
  /** the next show is near: for `s` s it draws itself together, trembles and glows */
  charge(s: number): void {
    this.charged = 0;
    this.charging = s;
  }
  /** the blow of the show: it is of another stuff, springs out and swings back */
  strike(tier: number): void {
    this.become(tier);
    this.charged = -1;
    this.struck = 0;
    this.shiver = 0;
    this.numbers.press(B.give, 1);
    this.numbers.spin();
    this.numbers.sweep();
  }
  /** a title has struck over it */
  press(): void {
    this.hit = 0;
    this.numbers.press(P.press);
  }
  /** the whole of it is here: its places turn over for the last time, one after another; in how many s the last of them has locked */
  land(v: number): number {
    this.value = v;
    this.stands = this.gleam = 0;
    this.shiver = 0;
    return this.numbers.land(v);
  }
  /** a beat of the show: the number leaps out and comes back */
  beat(): void {
    this.beaten = 0;
    this.numbers.wave();
  }
  /** its digits turn over one after another, a light runs over it */
  turn(): void {
    this.beaten = 0;
    this.numbers.tumble();
    this.numbers.spin();
    this.numbers.sweep();
  }
  /** the summit: it strikes once more */
  lap(): void {
    this.struck = 0;
    this.numbers.press(B.give, 1);
    this.numbers.spin();
    this.numbers.sweep();
  }
  /** Shows `v`; says whether a whole unit or a new place has come. */
  write(v: number): boolean {
    if (v === this.value) return false;
    const was = Math.max(0, this.value), fresh = Math.floor(v / this.unit) > Math.floor(was / this.unit);
    this.value = v;
    const grew = this.numbers.write(v);
    if (fresh) {
      this.hundred = 0;
      this.numbers.press(P.punch.give, P.punch.hot);
    }
    return fresh || (grew && v >= 10); // not-look: its first place comes with it
  }
  /** its digits lie in the layer `to` now, over the arch: they are about to go up */
  leave(to: Container): void {
    to.addChild(this.row);
    this.body.visible = false;
    this.row.tint = WHITE;
  }
  /** `heat`: how near the next step, 0..1; `thump`: what is left of a beat; `out`: how far the hat has taken all the rest, 0..1; `fly`: how far the digits are on their way to `x`, `y`, under 0: not yet */
  step(dt: number, heat: number, thump: number, out: number, fly: number, x: number, y: number): void {
    if (this.t < 0) return;
    const { numbers, row, glow, night, aura } = this, soft = 1 - Math.exp(-dt * P.rate);
    this.t += dt;
    this.hit += dt;
    this.hundred += dt;
    this.beaten += dt;
    this.struck += dt;
    if (this.stands >= 0) this.stands += dt;
    if (this.charged >= 0) this.charged += dt;
    if (this.stands > 0 && (this.gleam += dt) > P.gleam) {
      this.gleam = 0;
      numbers.sweep();
    }
    this.y = lerp(this.y, this.seatY, soft);
    this.k = lerp(this.k, this.size, soft);
    const q = this.charged < 0 ? 0 : clamp01(this.charged / this.charging), tight = Math.max(q * q, this.shiver * C.held), E = P.beat, s = this.beaten, leap = s < E.inS ? s / E.inS : 1 - outCubic((s - E.inS) / E.s);
    const blow = B.k * Math.exp(-this.struck * B.damp) * Math.cos(this.struck * B.w), punch = P.punch.k * clamp01(1 - this.hundred / P.punch.s) ** 2, dip = P.dip * Math.sin(this.hit * P.dipHz) * Math.exp(-this.hit * P.dipDamp);
    const k = Math.min(P.inner / Math.max(1, numbers.wide), this.k * (1 - C.k * tight) * (1 + (this.struck < B.s ? blow : 0) + punch + E.k * leap + P.thump * thump + P.near * heat + P.breath * Math.sin(this.t * P.breathHz)) * (1 + P.out.k * out)), a = C.shake * tight, w = C.hz * this.t;
    // the light that runs round the theatre passes under it, from its right end to its left
    if (this.runs >= 0) numbers.light(Math.floor(clamp01((P.round[1] - this.runs) / (P.round[1] - P.round[0])) * numbers.many), 1);
    numbers.heat = Math.min(1, C.hot * tight + P.heat * heat + A.beat * leap + (fly >= 0 ? P.out.hot * bell(fly) : 0));
    const cx = a * Math.sin(w * 1.13), cy = lerp(this.y, P.out.y, outBack(out, P.out.over)) + (this.hit < P.dipS ? dip : 0) + a * Math.sin(w); // not-look: not on one line
    row.position.set(cx, cy);
    row.scale.set(k);
    row.rotation = P.sway * Math.sin(this.t * P.swayHz);
    numbers.step(dt, this.tall, fly, (x - cx) / k, (y - cy) / k);
    // under a blow the star would be cut by the screen's edge: the whole row stays inside
    const over = fly < 0 ? (2 * numbers.reach * k * this.near) / P.inner : 1; // not-look: on its way it goes to the middle
    if (over > 1) row.scale.set(k / over);
    row.tint = mixTint(WHITE, P.dark, this.hush);
    glow.position.copyFrom(row.position);
    glow.scale.copyFrom(row.scale);
    glow.rotation = row.rotation;
    const wide = numbers.wide * k, high = digitsLook.box[1] * k, on = clamp01(this.t / P.inS) * (1 - out);
    night.position.copyFrom(row.position);
    night.setSize(wide * P.night.w, high * P.night.h);
    night.alpha = P.night.a[this.made] * on;
    aura.position.copyFrom(row.position);
    const lit = Math.min(1, A.a + A.kick * Math.max(tight, leap, clamp01(1 - this.struck / A.s)) + A.breath * Math.sin(this.t * A.hz));
    aura.setSize(wide * A.w, high * A.h * (1 + lit / 4)); // not-look: a brighter one is a quarter higher
    aura.alpha = lit * on * (1 - this.hush);
  }
  /** a long number is no higher than a short one, only drawn up a little */
  private get tall(): number {
    return Math.min(P.tall, Math.max(1, P.size[this.tier] / Math.max(0.01, this.k))); // not-look: not by nought
  }
}
