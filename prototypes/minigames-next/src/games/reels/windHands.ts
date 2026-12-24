// The hands of the watch of «Тапай, заводи» and how their speed is seen: they tick, run, blur, become a disc of gold. All of it follows the one speed of the minute hand; a tap throws them on.
import { Container, type Sprite } from "pixi.js";
import { watchLook as L } from "../../design/parts/reelsWatch";
import { approach, clamp01, lerp, outBack, smooth, TAU } from "../../fx/curves";
import { spr } from "./parts";
import { pace } from "./windPace";

const H = L.hands, F = L.fan, D = L.disc, B = L.blur, S = L.small;
/** a frame of the page: a hand that has run on for longer is not smeared over more */
const FRAME = 1 / 60;

export type Run = "wind" | "breath" | "storm" | "down";

export class Hands {
  readonly body = new Container({ label: "windHands" });
  /** the gold of their speed, on the enamel and under the numerals: laid over it, not added, or gold and blue make white */
  readonly gold = new Container({ label: "windHandsGold" });
  /** rounds a second of the minute hand now, with what the last tap has thrown on */
  v = 0;
  /** where the minute hand points; how far it has run in all: the movement and the lights run with it */
  angle = 0;
  run = 0;
  private speed = 0;
  private kick = 0;
  private minute = 0;
  private hour = 0;
  private second = 0;
  /** they snap to the twelve: since when, from where, to where */
  private snapT = -1;
  private readonly snaps = new Float64Array(6); // not-look: three hands, from and to
  private readonly minuteHand = spr("rl_wa_minute");
  private readonly hourHand = spr("rl_wa_hour");
  private readonly secondHand = spr("rl_wa_second");
  private readonly ghosts: Sprite[] = [];
  private readonly fans = [spr("rl_wa_fan0"), spr("rl_wa_fan1"), spr("rl_wa_fan2")] as const;
  private readonly discs = [spr("rl_wa_disc"), spr("rl_wa_disc")] as const;
  private readonly hourFan = spr("rl_wa_fan0", 0, 0, S.hour.k);
  private readonly secondFan = spr("rl_wa_fan0", 0, 0, S.second.k);
  /** what shines: the end of the second hand, once it is one ring */
  readonly secondRing = spr("rl_bw_hoop", 0, 0, S.ring.k);

  constructor() {
    const P = L.parts;
    for (let i = 0; i < B.ghosts; i++) this.ghosts.push(spr("rl_wa_minute"));
    for (const g of [...this.ghosts, this.minuteHand]) g.anchor.y = P.minute;
    this.hourHand.anchor.y = P.hour;
    this.secondHand.anchor.y = P.second;
    this.body.addChild(this.hourHand, ...this.ghosts, this.minuteHand, this.secondHand, spr("rl_wa_hub"));
    this.fans.forEach((f, i) => (f.tint = F.tints[i]));
    this.discs.forEach((d, i) => (d.tint = D.tints[i]));
    this.hourFan.tint = S.hour.tint;
    this.secondFan.tint = S.second.tint;
    this.secondRing.tint = S.ring.tint;
    this.gold.addChild(this.hourFan, ...this.discs, ...this.fans, this.secondFan);
  }
  /** they stand at ten past ten and begin to tick */
  fresh(): void {
    this.speed = H.ladder[0];
    this.kick = this.run = this.v = 0;
    this.minute = 1 / 6; // not-look: ten past ten, as every watch in a shop window
    this.hour = 10 / 12; // not-look: the same
    this.second = 0;
    this.snapT = -1;
  }
  /** the speed all that runs with the watch feels: the throw of a tap in part */
  get felt(): number {
    return this.v - this.kick * (1 - H.felt);
  }
  hit(): void {
    this.kick = H.kick;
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
      this.run += by;
      this.minute += by;
      this.hour += by / H.hour;
      this.second += by * H.second;
    }
    this.draw(this.minute - was, Math.max(dt, FRAME));
  }
  /** the clock has struck: all three meet at the twelve and stand */
  private snap(dt: number): void {
    const s = this.snaps;
    if (this.snapT < 0) {
      this.snapT = 0;
      s[0] = this.minute;
      s[2] = this.hour;
      s[4] = this.second;
      for (let i = 0; i < s.length; i += 2) s[i + 1] = Math.ceil(s[i] + 0.3); // not-look: always onwards, never back
    }
    this.snapT += dt;
    const u = clamp01(this.snapT / H.breathS), q = u * (2 - u);
    this.minute = lerp(s[0], s[1], q);
    this.hour = lerp(s[2], s[3], q);
    this.second = lerp(s[4], s[5], q); // not-look: the third pair
    this.speed = this.kick = 0;
    this.v = u < 1 ? H.top * (1 - q) : 0;
  }
  /** `turned`: rounds in this frame */
  private draw(turned: number, dt: number): void {
    const { v, fans, ghosts } = this, step = 1 / H.ticks, whole = Math.floor(this.minute * H.ticks) * step, part = (this.minute - whole) / step;
    // slow, it ticks: it stands and jumps to its next place; quicker, the ticks run together
    const run = smooth(H.tickTo[0], H.tickTo[1], v), at = this.snapT < 0 && run < 1 ? lerp(whole + step * outBack(part / H.tick), this.minute, run) : this.minute;
    const a = (this.angle = at * TAU), blur = smooth(B.from, B.to, v), swept = (turned * TAU * Math.min(1, FRAME / dt)) / (B.ghosts + 1);
    this.minuteHand.rotation = a;
    this.minuteHand.alpha = lerp(1, B.hand, blur);
    for (let i = 0; i < ghosts.length; i++) {
      ghosts[i].visible = blur > 0;
      ghosts[i].rotation = a - swept * (i + 1);
      ghosts[i].alpha = (blur * B.ghost) / (i + 1);
    }
    this.hourHand.rotation = this.hour * TAU;
    const s = this.second * TAU, sv = v * H.second;
    this.secondHand.rotation = s;
    this.secondHand.alpha = 1 - smooth(S.ring.from, S.ring.to, sv);
    this.secondHand.visible = this.secondHand.alpha > 0;
    // the fan grows with the speed: one width gives way to the next
    const wide = clamp01((v - F.from) / (F.wide - F.from)) * (fans.length - 1), on = smooth(F.from, F.on, v), light = lerp(F.a[0], F.a[1], clamp01(v / H.top)) * on;
    for (let i = 0; i < fans.length; i++) this.lay(fans[i], light * Math.max(0, 1 - Math.abs(wide - i)), a);
    const disc = smooth(D.from, D.to, v) * D.a;
    for (let i = 0; i < 2; i++) this.lay(this.discs[i], disc, this.run * TAU * D.turns[i]);
    this.lay(this.hourFan, smooth(F.from, F.on, v / H.hour) * S.hour.a, this.hour * TAU);
    this.lay(this.secondFan, smooth(F.from, F.on, sv / 2) * (1 - smooth(S.ring.from, S.ring.to, sv)) * S.second.a, s);
    this.lay(this.secondRing, smooth(S.ring.from, S.ring.to, sv) * S.ring.a, 0);
  }
  private lay(s: Sprite, a: number, turn: number): void {
    s.alpha = a;
    s.visible = a > 0.01; // not-look: as good as out
    s.rotation = turn;
  }
}
