// The show of a won video: the clappers of the line fly together into one, it claps, an old film rushes down through the screen, slows frame
// by frame and stops in a gold window on a moment of the video. Then the choice stands; then one of three ways out: cut out of the film
// and thrown up into the counter, spun into a key that flies there, or a shiver and a puff of smoke. All of it is a function of time.
import { Container, type Sprite } from "pixi.js";
import { haptic } from "../../../core/telegram";
import type { ArtName } from "../../../design/art";
import { videoLook } from "../../../design/parts/reelsVideo";
import { bell, clamp01, inCubic, lerp, outBack, outCubic, outQuad, ring, smooth, TAU } from "../../../fx/curves";
import type { Piece } from "../../chest/peek";
import { burst, spr } from "../parts";
import type { Cell } from "../reel";
import { Clock } from "./clock";
import { Frames } from "./frames";
import type { Fate, Kit } from "./kit";
import { Pose } from "./pose";
import { Strip } from "./strip";
import { Window } from "./window";

const V = videoLook, C = V.clap, R = V.run, H = V.hold, G = V.gate, K = V.keep, Q = V.sell, X = V.gone, N = V.colors, TO = V.counter;

/** what the finger and the clock say while the choice stands */
export interface Choice {
  /** units the finger has led it (left < 0); the same as a share of what counts, 0..1, and its side */
  dx: number; near: number; side: -1 | 0 | 1;
  /** s left of the six; how much of this second has gone, 0..1 */
  left: number; u: number;
  /** 1 falling to 0 since it has been led far enough */
  ding: number;
}
type Act = "none" | "show" | "hold" | Fate;

export class Show extends Container {
  private act: Act = "none";
  private t = 0;
  private was = 0;
  private dt = 0;
  private clock = 0;
  private hurried = false;
  private readonly pose = new Pose();
  private readonly world = new Container({ label: "world" });
  private readonly strip = new Strip(this.pose);
  private readonly window = new Window();
  readonly dial = new Clock();
  /** where the window stands, for the dial over it */
  private readonly crown = new Container({ label: "crown" });
  private readonly clapper = new Container({ label: "clapper" });
  private readonly arm = spr("rl_fm_clap_arm");
  private readonly ghosts: Sprite[];
  private readonly puffs: Sprite[];
  private readonly key = spr("rl_fm_key");
  private frames = new Frames(null);
  private from: readonly Cell[] = [];
  private frame = 0;
  private last = 0;
  private ticks = 0;
  private passed = 0;
  /** the place it was let go at */
  private readonly letAt = { x: 0, y: 0, ry: 0, rz: 0 };
  constructor(private readonly kit: Kit) {
    super({ label: "show" });
    this.arm.anchor.set(C.arm.ax, C.arm.ay);
    this.arm.position.set(C.arm.x, C.arm.y);
    this.clapper.addChild(spr("rl_fm_clap_body", 0, C.arm.body), this.arm);
    this.ghosts = Array.from({ length: C.most }, () => spr("ic_video"));
    this.puffs = X.puffs.map((_, i) => spr(`rl_vd_smoke${i % 4}` as ArtName)); // not-look: four pictures of smoke
    this.world.addChild(this.window);
    this.crown.addChild(this.dial);
    // the ends of the film go into the dark under the window; the lamps, the medals' light and the dial's lie together: one draw call
    this.addChild(this.strip, ...kit.ends, this.world, kit.halos[-1], kit.halos[1], this.crown, this.clapper, ...this.ghosts, ...this.puffs, this.key);
    for (const c of this.children) c.eventMode = "none";
    this.visible = false;
  }
  steps(): (() => void)[] {
    return this.dial.steps();
  }

  begin(cells: readonly Cell[], piece: Piece | null): void {
    const { kit } = this;
    this.frames = new Frames(piece);
    this.from = cells;
    this.visible = true;
    this.t = this.was = this.clock = this.ticks = this.frame = this.last = 0;
    this.passed = -1;
    this.hurried = false;
    this.act = "show";
    this.strip.cut = false;
    this.strip.apart = this.strip.wave = 0;
    for (const c of [this.world, this.strip, this.crown]) {
      c.position.set(kit.mid.x, kit.mid.y);
      c.scale.set(kit.k);
      c.rotation = 0;
      c.visible = false;
    }
    for (const c of cells) c.hide();
    this.window.calm();
    this.dial.position.set(0, -G.w / 2 - V.clock.y);
    this.dial.visible = this.clapper.visible = this.key.visible = false;
    for (const s of this.ghosts) s.visible = false;
    for (const s of this.puffs) s.visible = false;
  }
  hurry(): void {
    if (this.act === "show") this.hurried = true;
  }
  leave(f: Fate): void {
    const { pose, letAt } = this;
    letAt.x = pose.x;
    letAt.y = pose.y;
    letAt.ry = pose.ry;
    letAt.rz = pose.rz;
    this.t = this.was = 0;
    this.act = f;
  }
  private at(at: number): boolean {
    return this.was < at && this.t >= at;
  }
  /** What has come to its end in this frame: the way in ("show"), a way out, or nothing. */
  tick(dt: number): Act {
    const { act } = this, first = this.t === 0;
    this.dt = act === "show" && this.hurried ? dt * V.quick : dt;
    this.clock += dt;
    this.was = first ? -1 : this.t;
    this.t += this.dt;
    if (act === "show" && this.come(this.t)) this.act = "hold";
    else if ((act === "keep" && this.keep(this.t)) || (act === "sell" && this.sell(this.t)) || (act === "gone" && this.vanish(this.t))) this.act = "none";
    else return "none";
    if (this.act === "none") this.visible = false;
    return act;
  }

  // ---- the way in ----
  private come(t: number): boolean {
    const { kit } = this;
    kit.dark(V.veil.a * clamp01(t / V.veil.s));
    this.clap(t);
    this.rush(t - C.at);
    const g = clamp01((t - R.gateAt) / G.s);
    if (t > C.at) {
      this.window.lay(this.pose, g, lerp(G.from, 1, inCubic(g)), clamp01(g * 2), this.clock);
      this.window.lamps(this.pose, 1, clamp01((t - R.gateAt - G.s) / G.lightS), 0, 0, 1);
      kit.duskAt(clamp01((t - C.at) / V.dusk.s));
    }
    if (this.at(R.gateAt + G.s)) {
      kit.bang(kit.mid.x, kit.mid.y, G.power, N.gold);
      kit.dust(kit.mid.x, kit.mid.y, G.dust);
    }
    if (g >= 1) this.play();
    const d = clamp01((t - R.dialAt) / V.clock.s);
    this.dial.come(d, 1);
    this.dial.show(0, 0, this.clock, d);
    kit.signsAt(clamp01((t - R.signsAt) / V.sign.s), 0, 0, 0, 0);
    return t >= R.end;
  }
  /** the clappers of the line come together, the big one lifts its arm, snaps it down and is thrown past the eye */
  private clap(t: number): void {
    const { kit, clapper: c } = this, { x, y } = kit.mid, u = clamp01(t / C.fly);
    for (let i = 0; i < this.ghosts.length; i++) {
      const s = this.ghosts[i], from = this.from[i], q = inCubic(clamp01((t - i * C.lag) / C.fly));
      s.visible = !!from && q < 1 && t < C.at;
      if (!s.visible) continue;
      s.position.set(lerp(from.x, x, q), lerp(from.y, y, q) - C.arc * bell(q));
      s.scale.set(lerp(1, C.ghost, q) * (1 + C.pop * bell(clamp01(t / C.popS))));
      s.rotation = C.turn * (i - 1) * bell(q);
    }
    const born = clamp01((t - C.fly) / C.bornS), out = clamp01((t - C.at) / C.outS);
    c.visible = u >= 1 && out < 1;
    if (c.visible) {
      const lift = smooth(C.fly, C.snap, t), snap = clamp01((t - C.snap) / (C.at - C.snap)), hit = ring(t - C.at, C.hit.hz, C.hit.damp) * (t >= C.at ? 1 : 0);
      c.position.set(x, y + C.drop * inCubic(out));
      c.scale.set(outBack(born) * (1 + C.near * inCubic(out)) * (1 + C.squash * hit) * kit.k, outBack(born) * (1 + C.near * inCubic(out)) * (1 - C.squash * hit) * kit.k);
      c.rotation = C.lean * (lift - snap) + C.spin * out;
      c.alpha = 1 - smooth(C.solid, 1, out);
      this.arm.rotation = lerp(lerp(C.arm.open, C.arm.up, outQuad(lift)), 0, inCubic(snap));
    }
    if (this.at(C.fly)) haptic("press");
    if (this.at(C.at)) {
      kit.bang(x, y, C.power, N.ice);
      kit.dust(x, y, C.dust);
    }
  }
  /** the film: `t` s since the clap */
  private rush(t: number): void {
    const { strip, world, pose } = this;
    world.visible = strip.visible = this.crown.visible = t > 0;
    if (t <= 0) return;
    const u = clamp01(t / R.s), left = Math.pow(1 - u, R.pow), speed = (R.pow * (R.frames - R.from) * Math.pow(1 - u, R.pow - 1)) / R.s;
    let run = R.frames - (R.frames - R.from) * left;
    // slow, it goes as a projector pulls it: a pull, a stop
    const pull = clamp01(1 - speed / R.jerkAt), whole = Math.floor(run);
    run = whole + lerp(run - whole, smooth(R.pull, 1 - R.pull, run - whole), pull);
    if (u >= 1) run = R.frames + R.settle * ring(t - R.s, R.settleHz, R.settleDamp) * Math.sin((t - R.s) * R.settleHz);
    const fast = clamp01(speed / R.fast), calm = outCubic(u);
    if (whole !== this.passed && whole >= 0 && speed < R.feel) haptic("tick");
    this.passed = whole;
    strip.wave = fast;
    pose.set(0, 0, 1, 0, R.yaw * (1 - calm), 0);
    strip.scale.set(this.kit.k * lerp(R.zoom, 1, calm));
    strip.rotation = R.tilt * (1 - calm);
    strip.fade(1, 1);
    strip.show(this.frames, run, this.frame, this.ticks, fast, this.dt);
    this.kit.light(clamp01(t / R.lightS) * (1 + H.flicker * Math.sin(this.clock * H.flickerHz)), N.blue, this.kit.mid.x, this.kit.mid.y);
    if (fast > R.sparkAt && Math.random() < R.sparkOften) for (const d of [-1, 1]) burst(this.kit.h.sparks, this.kit.mid.x + d * V.strip.w * R.sparkX, this.kit.mid.y + (Math.random() - 0.5) * R.sparkY, R.sparks); // frame-ok: two sides, a constant list
  }
  /** the video goes on in the window: its pictures change, the holes step on */
  private play(fast = 1): void {
    const f = this.frames;
    this.last += this.dt * f.fps * fast;
    const n = Math.floor(this.last);
    if (n !== this.frame) this.frame = n;
    const step = clamp01((this.last - n) / H.stepS);
    this.ticks = n + step * step * (3 - 2 * step); // not-look: smoothstep
  }

  // ---- the choice ----
  hold(c: Choice): void {
    const { kit, pose, strip } = this, heat = clamp01((V.hot - c.left) / (V.hot - 1)), beat = Math.pow(1 - c.u, H.beatPow) * lerp(H.beat, 1, heat); // not-look: hottest in the last second
    this.play(lerp(1, H.quicker, heat));
    const f = this.last - this.frame, jump = this.frame % this.frames.jump === 0 ? H.jump * (1 - outCubic(f)) : 0;
    const shiver = H.shiver * heat * heat, a = this.clock * H.shiverHz;
    pose.set(
      c.dx * H.follow + Math.sin(a) * shiver, Math.sin(this.clock * H.breathHz) * H.breath + Math.cos(a * 1.3) * shiver - jump - H.lift * c.near, // not-look: the two never in step
      1 + H.near * c.near + H.pulse * beat, 0, -c.dx * H.yaw, c.dx * H.lean + Math.sin(a * 0.8) * shiver * H.shiverTurn, // not-look: as above
    );
    strip.wave = H.wave;
    strip.show(this.frames, R.frames, this.frame, this.ticks, 0, this.dt);
    this.window.lay(pose, 1, 1, 1, this.clock);
    this.window.lamps(pose, c.left / V.think, 1, heat, beat, 1);
    this.window.choice(pose, c.side, c.near, c.ding);
    this.dial.show(c.u, heat, this.clock);
    this.dial.scale.set(H.dial * beat * (1 + heat) + 1);
    this.dial.position.set(pose.x * H.dialFollow, -G.w / 2 - V.clock.y + pose.y);
    kit.dark(lerp(V.veil.a, V.veil.hot, heat));
    kit.danger(heat * lerp(H.redLow, 1, beat));
    kit.signsAt(1, c.side, c.near, c.ding, beat * heat);
    const color = c.side < 0 ? N.keep : c.side > 0 ? N.sell : N.blue;
    kit.light(lerp(1, H.bright, c.near) * (1 + H.flicker * Math.sin(this.clock * H.flickerHz)), c.near > H.colorAt ? color : heat > 0.5 ? N.sell : N.blue, kit.mid.x + pose.x * kit.k, kit.mid.y); // not-look: red in the second half of the heat
  }

  // ---- the ways out ----
  /** the film is cut above and below the window and whipped away; the dial and the medals go */
  private sever(t: number, S: { cutS: number; pull: number }): void {
    const { strip, kit } = this, u = clamp01(t / S.cutS);
    if (this.at(0)) haptic("press");
    strip.cut = true;
    strip.apart = S.pull * u * u;
    strip.wave = 1;
    strip.fade(1 - inCubic(u), 1);
    kit.duskAt(1 - u);
    this.dial.scale.set(-inCubic(clamp01(t / V.clock.outS)) + 1);
    this.dial.visible = t < V.clock.outS;
    kit.danger(0);
  }
  /** the window goes home from where the finger left it */
  private home(t: number, s: number): number {
    return 1 - outBack(clamp01(t / s));
  }
  private draw(rim: number, glass = 1): void {
    this.strip.show(this.frames, R.frames, this.frame, 0, 0, this.dt);
    this.window.lay(this.pose, glass, 1, rim, this.clock);
  }
  private keep(t: number): boolean {
    const { kit, pose, letAt } = this, h = this.home(t, K.homeS), wind = bell(clamp01((t - K.windAt) / K.windS)), fly = clamp01((t - K.flyAt) / K.flyS), q = fly * fly * (3 - 2 * fly); // not-look: smoothstep
    this.sever(t, K);
    kit.dark(V.veil.a * (1 - clamp01((t - K.flyAt) / K.veilS)));
    kit.signsAt(1 - inCubic(clamp01(t / V.sign.outS)), -1, 1, 1 - clamp01(t / V.sign.outS), 0);
    this.play();
    const x = (TO.x - kit.mid.x) / kit.k, y = (TO.y - kit.mid.y) / kit.k;
    pose.set(letAt.x * h + x * q - K.arc * bell(q), letAt.y * h + K.wind * wind + y * Math.pow(fly, K.rise), (1 + K.pop * bell(clamp01(t / K.homeS)) - K.squeeze * wind) * lerp(1, K.end, q), 0, letAt.ry * h + K.turns * TAU * q, letAt.rz * h + K.roll * q);
    const seen = fly < 1 ? 1 : 0;
    this.strip.fade(this.strip.cut && t < K.cutS ? 1 : 0, seen);
    this.draw(seen);
    this.window.lamps(pose, 1, 1, 0, K.beat, seen);
    this.window.dye(N.keep, seen * K.dye * (1 - q));
    this.window.stamp(pose, -1, lerp(K.stampFrom, 1, clamp01(t / K.homeS)), seen);
    kit.light(seen * (1 - q), N.keep, kit.mid.x + pose.x * kit.k, kit.mid.y + pose.y * kit.k, 1);
    if (this.at(K.windAt)) haptic("press");
    if (fly > 0 && fly < 1) burst(kit.h.sparks, kit.mid.x + pose.x * kit.k, kit.mid.y + pose.y * kit.k, K.trail);
    if (this.at(K.flyAt + K.flyS)) kit.land("keep");
    return t >= K.flyAt + K.flyS + K.restS;
  }
  private sell(t: number): boolean {
    const { kit, pose, letAt, key } = this, h = this.home(t, Q.homeS), u = clamp01((t - Q.spinAt) / (Q.at - Q.spinAt)), spin = u * u * u, seen = t < Q.at ? 1 : 0;
    this.sever(t, Q);
    kit.signsAt(1 - inCubic(clamp01(t / V.sign.outS)), 1, 1, 1 - clamp01(t / V.sign.outS), 0);
    // quicker and quicker, narrower and narrower in the light, till it is a key
    pose.set(letAt.x * h, letAt.y * h - Q.lift * u, lerp(1 + Q.pop * bell(clamp01(t / Q.homeS)), Q.small, spin), 0, letAt.ry * h + (Q.turns + 0.25) * TAU * spin, letAt.rz * h); // not-look: it ends on its edge
    this.strip.fade(t < Q.cutS ? 1 : 0, seen);
    this.draw(seen);
    this.window.lamps(pose, 1, 1, 0, u, seen);
    this.window.dye(u > Q.goldAt ? N.gold : N.sell, seen * lerp(Q.dye, 1, spin));
    this.window.stamp(pose, 1, lerp(Q.stampFrom, 1, clamp01(t / Q.homeS)), seen * (1 - smooth(Q.stampOut, 1, u)));
    const x0 = kit.mid.x, y0 = kit.mid.y - Q.lift * kit.k;
    if (this.at(Q.at)) {
      kit.bang(x0, y0, Q.power, N.gold);
      kit.dust(x0, y0, Q.dust);
      haptic("win");
    }
    const b = t - Q.at, born = clamp01(b / Q.bornS), wind = bell(clamp01((b - Q.hold) / Q.windS)), fly = clamp01((b - Q.hold - Q.windS / 2) / Q.flyS), q = fly * fly * (3 - 2 * fly); // not-look: smoothstep
    key.visible = b > 0 && fly < 1;
    if (key.visible) {
      key.position.set(lerp(x0, TO.x, q) + Q.arc * bell(q), lerp(y0, TO.y, q * q) + Q.wind * wind);
      key.scale.set(Q.k * outBack(born, Q.over) * lerp(1, Q.end, q) * (1 + Q.beat * Math.sin(b * Q.beatHz) * born * (1 - q)));
      key.rotation = Q.tilt * (1 - outCubic(born)) + Q.rest + Q.sway * Math.sin(b * Q.swayHz) * (1 - q) + TAU * q;
      if (fly > 0) burst(kit.h.sparks, key.x, key.y, Q.trail);
    }
    kit.light(1 - fly, seen && u < Q.goldAt ? N.sell : N.gold, x0, y0, 1);
    kit.dark(V.veil.a * (1 - clamp01((b - Q.hold) / Q.veilS)));
    if (this.at(Q.at + Q.hold + Q.windS / 2 + Q.flyS)) kit.land("sell");
    return b >= Q.hold + Q.windS / 2 + Q.flyS + Q.restS;
  }
  /** nobody chose: it shivers, harder and harder, shrinks into itself for a blink, and there is only smoke */
  private vanish(t: number): boolean {
    const { kit, pose, letAt, strip } = this, u = clamp01(t / X.at), p = t - X.at, a = this.clock * X.hz, amp = X.shake * (X.calm + (1 - X.calm) * u * u) * (p < 0 ? 1 : 0), h = 1 - outCubic(clamp01(t / X.homeS)), gone = clamp01(p / X.fadeS), nip = smooth(X.nipAt, X.at, t);
    pose.set(letAt.x * h + Math.sin(a) * amp, letAt.y * h + Math.cos(a * 1.4) * amp, (1 - X.nip * nip) * (1 + X.swell * outCubic(gone)), 0, letAt.ry * h, letAt.rz * h + Math.sin(a * 0.7) * amp * X.turn); // not-look: the shakes never in step
    this.play(X.quick);
    strip.wave = lerp(X.wave, 1, u);
    strip.fade(1 - gone, 1 - gone);
    strip.show(this.frames, R.frames, this.frame, p < 0 ? this.ticks : 0, 0, this.dt);
    this.window.lay(pose, 1 - gone, 1, 1 - gone, this.clock);
    this.window.lamps(pose, 1, 1, 1, 0, p < 0 && Math.sin(t * X.blinkHz) > 0 ? 1 : 0);
    this.window.calm();
    this.window.dye(N.white, clamp01(X.pale * u + (p > 0 ? 1 : 0)) * (1 - gone) * X.paleA);
    this.dial.scale.set(X.dial * bell(clamp01(t / V.clock.outS)) + 1);
    this.dial.number(0);
    this.dial.show(1, 1, this.clock);
    this.dial.alpha = 1 - gone;
    if (p > 0 && gone >= 1) this.dial.visible = false;
    kit.signsAt(1 - inCubic(clamp01(t / V.sign.outS)), 0, 0, 0, 0);
    kit.danger((1 - clamp01(t / X.at)) * (Math.sin(t * X.blinkHz) > 0 ? 1 : H.redLow));
    kit.duskAt(1 - gone);
    kit.light(1 - gone, N.sell, kit.mid.x, kit.mid.y);
    kit.dark(V.veil.hot * (1 - clamp01((p - X.veilAt) / X.veilS)));
    if (p < 0 && Math.floor(t / X.tick) !== Math.floor((t - this.dt) / X.tick)) haptic("tick");
    if (this.at(X.at)) {
      kit.bang(kit.mid.x, kit.mid.y, X.power, N.ice);
      kit.dust(kit.mid.x, kit.mid.y, X.dust, X.dustV);
    }
    this.smoke(p);
    if (p < X.end) return false;
    this.dial.alpha = 1;
    return true;
  }
  /** the smoke has the window's shape at first; then it swells, turns and goes up */
  private smoke(p: number): void {
    const { kit } = this;
    for (let i = 0; i < this.puffs.length; i++) {
      const s = this.puffs[i], [x, y, size, late, turn] = X.puffs[i], b = p - late, u = clamp01(b / X.life), out = outCubic(u);
      s.visible = b > 0 && u < 1;
      if (!s.visible) continue;
      const a = X.swirl * turn * out, r = 1 + X.spread * out, cx = Math.cos(a), sx = Math.sin(a);
      s.position.set(kit.mid.x + (x * cx - y * sx) * r * kit.k, kit.mid.y + ((x * sx + y * cx) * r - X.up * u * u) * kit.k);
      s.scale.set(size * lerp(X.from, 1, out) * (1 + X.grow * u) * kit.k);
      s.rotation = turn * (X.start + X.roll * out);
      s.alpha = X.a * clamp01(b / X.inS) * Math.pow(1 - u, X.thin);
      s.tint = X.tints[i % X.tints.length];
    }
  }
}
