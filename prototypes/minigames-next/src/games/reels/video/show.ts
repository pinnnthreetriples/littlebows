// The show of a won video: the clappers of the line fly into the middle one, it claps, the symbols leave the stage to it, it turns over as it comes to the middle
// of the reels, and on its back is a window in the ruby frame where the video's moments run by as symbols on a reel. They stop on one of them, «ВИДЕО!» strikes over it
// and the choice stands; then one of three ways out: it becomes the great clapper, «ТВОЁ ВИДЕО!», or a key, that flies up into the counter, or trembles and goes up in smoke.
// All of it is a function of time, and every part begins where the one before it stood: no value jumps.
import { Container, type Sprite } from "pixi.js";
import { haptic } from "../../../core/telegram";
import type { ArtName } from "../../../design/art";
import type { Burst } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { bell, clamp01, hump, inCubic, lerp, mixTint, outBack, outCubic, ring, smooth, TAU } from "../../../fx/curves";
import type { Piece } from "../../chest/peek";
import { type Flight, fly } from "../../../fx/particles";
import { burst, spr } from "../parts";
import type { Cell } from "../reel";
import { Clock } from "./clock";
import { Frames } from "./frames";
import type { Fate, Kit } from "./kit";
import { Pose } from "./pose";
import { Strip } from "./strip";
import { Window } from "./window";

const V = videoLook, C = V.clap, R = V.run, H = V.hold, G = V.gate, S = V.sign, M = V.camera, Q = V.trade, X = V.gone, N = V.colors, TO = V.counter, L = V.words, P = V.place;

/** what the finger and the clock say while the choice stands */
export interface Choice {
  /** units it has been led (left < 0); the same as a share of what counts, 0..1, and its side */
  dx: number; near: number; side: -1 | 0 | 1;
  /** s left of the six; how much of this second has gone, 0..1 */
  left: number; u: number;
  /** a swell, 0 → 1 → 0, when it has been led far enough */
  ding: number;
}
/** the winning place (from the left) where it all goes on */
export const MID = 1;
const EXACT = { exact: true };
type Act = "none" | "show" | "hold" | Fate;

export class Show extends Container {
  private act: Act = "none";
  private t = 0;
  private was = 0;
  private dt = 0;
  private clock = 0;
  private hurried = false;
  private pace = 1;
  private readonly pose = new Pose();
  private readonly world = new Container({ label: "world" });
  private readonly strip = new Strip(this.pose);
  private readonly window = new Window();
  readonly dial = new Clock();
  /** where the window stands, for the round on it */
  private readonly crown = new Container({ label: "crown" });
  private readonly clapper = new Container({ label: "clapper" });
  private readonly arm = spr("rl_fm_clap_arm");
  private readonly ghosts: Sprite[];
  private readonly puffs: Sprite[];
  /** what the window turns into */
  private readonly video = spr("rl_fm_video");
  private readonly key = spr("rl_fm_key");
  /** «ВИДЕО!» over the window; what it has become: «ТВОЁ ВИДЕО!», «ТВОЙ КЛЮЧ!» */
  private readonly title = spr("rl_vw_0");
  private readonly yours: Record<-1 | 1, Sprite> = { [-1]: spr("rl_vw_1"), 1: spr("rl_vw_2") };
  private frames = new Frames(null);
  private from: readonly Cell[] = [];
  /** where the winning clappers stood */
  private readonly at0 = Array.from({ length: C.most }, () => ({ x: 0, y: 0 }));
  /** which of the video's pictures is in the window, with the share of the way to the next one */
  private moment = 0;
  private passed = 0;
  /** how far it sways now, rad */
  private sway = 0;
  /** where the thing that flies was a frame ago, how far it has flown since its tail's last light */
  private readonly last = { x: 0, y: 0, way: 0 };
  /** how it was let go: its place without the tremble, the tremble, its size, the choice shown on it, the time left */
  private readonly letAt = { x: 0, y: 0, amp: 0, k: 1, rx: 0, ry: 0, rz: 0, near: 0, left: 0 };
  constructor(private readonly kit: Kit) {
    super({ label: "show" });
    this.arm.anchor.set(C.arm.ax, C.arm.ay);
    this.arm.position.set(C.arm.x, C.arm.y);
    this.clapper.addChild(spr("rl_fm_clap_body", 0, C.arm.body), this.arm);
    this.ghosts = Array.from({ length: C.most }, () => spr("rl_video"));
    // four pictures of smoke, each row of puffs begins with another one
    this.puffs = X.puffs.map((_, i) => spr(`rl_vd_smoke${(i + Math.floor(i / 4)) % 4}` as ArtName)); // not-look: as above
    this.world.addChild(this.window);
    this.crown.addChild(this.dial);
    // the line of the time, the medals' light, the red of the edges and the dial's light lie together: one draw call
    this.addChild(this.strip, this.world, kit.halos[-1], kit.halos[1], kit.edge, this.crown, this.clapper, ...this.ghosts, ...this.puffs, this.video, this.key, this.title, this.yours[-1], this.yours[1], kit.over);
    for (const c of this.children) c.eventMode = "none";
    this.visible = false;
  }
  begin(cells: readonly Cell[], piece: Piece | null): void {
    const { kit } = this;
    this.frames = new Frames(piece);
    this.from = cells;
    cells.forEach((c, i) => {
      this.at0[i].x = c.x;
      this.at0[i].y = c.y;
    });
    this.visible = true;
    this.t = this.was = this.clock = this.moment = 0;
    this.pace = 1;
    this.passed = -1;
    this.hurried = false;
    this.act = "show";
    this.strip.alpha = 1;
    for (const c of [this.world, this.strip, this.crown]) c.visible = false;
    this.seat();
    for (const c of cells) c.hide();
    this.setChildIndex(kit.over, this.children.length - 1);
    this.window.calm();
    this.dial.visible = true;
    this.clapper.visible = this.video.visible = this.key.visible = this.title.visible = this.yours[-1].visible = this.yours[1].visible = false;
    for (const s of this.ghosts) s.visible = false;
    for (const s of this.puffs) s.visible = false;
  }
  /** what is laid out round the window's middle stands where the window is now, as big as it is */
  private seat(): void {
    const { mid, k } = this.kit;
    for (const c of [this.world, this.strip, this.crown]) { // frame-ok: three things, a short list
      c.position.set(mid.x, mid.y);
      c.scale.set(k);
    }
  }
  /** Painted words: they fall at the player's side of the stage, `t` s since they were let go, strike in `L.s`, are pressed and ring; `out`: how far they have gone. True in the frame they strike. */
  private say(s: Sprite, t: number, y: number, k: number, out: number, from: number = L.from): void {
    const { kit } = this, u = clamp01(t / L.s), q = t - L.s;
    s.visible = t > 0 && out < 1;
    if (!s.visible) return;
    const big = k * kit.fit * lerp(from, 1, Math.pow(u, L.pow)) * (1 + L.breath * Math.sin(Math.max(0, q) * L.breathHz)) * lerp(1, L.out, out), press = q > 0 ? L.press * ring(q, L.hz, L.damp) : 0;
    s.position.set(kit.goalX, kit.goalY + y * kit.fit);
    s.scale.set(big * (1 + press), big * (1 - press));
    s.alpha = Math.min(1, u * 3) * (1 - out); // not-look: it is whole in a third of its way
  }
  hurry(): void {
    if (this.act === "show") this.hurried = true;
  }
  leave(f: Fate): void {
    this.t = this.was = 0;
    this.act = f;
    this.setChildIndex(this.kit.over, this.children.length - 1);
  }
  private at(at: number): boolean {
    return this.was < at && this.t >= at;
  }
  /** What has come to its end in this frame: the way in ("show"), a way out, or nothing. */
  tick(dt: number): Act {
    const { act } = this, first = this.t === 0;
    this.pace = lerp(this.pace, act === "show" && this.hurried ? V.quick : 1, 1 - Math.exp(-dt * V.ease));
    this.dt = dt * this.pace;
    this.clock += dt;
    this.was = first ? -1 : this.t;
    this.t += this.dt;
    if (act === "show" && this.come(this.t)) this.act = "hold";
    else if ((act === "keep" && this.trade(this.t, -1)) || (act === "sell" && this.trade(this.t, 1)) || (act === "gone" && this.vanish(this.t))) this.act = "none";
    else return "none";
    if (this.act === "none") this.visible = false;
    return act;
  }

  // ---- the way in ----
  private come(t: number): boolean {
    const { kit, window, pose } = this, s = t - C.at, u = clamp01(s / R.turnS), a = (1 - Math.pow(1 - Math.pow(u, R.soft), R.out)) * R.turns * TAU, front = a < Math.PI / 2;
    kit.dark(V.veil.a);
    if (s > P.at) {
      kit.carry(s - P.at);
      this.seat();
    }
    this.clap(t);
    // the clapper turns over, on its back is the window
    // the window is here: the blows' light goes under the round and the medals, to the line's
    if (!front && !this.world.visible) this.setChildIndex(kit.over, this.getChildIndex(this.crown));
    this.clapper.visible = front;
    this.world.visible = this.strip.visible = this.crown.visible = !front;
    if (front) this.clapper.scale.x *= Math.max(R.thin, Math.cos(a));
    if (s <= 0) {
      const come = smooth(0, C.at, t);
      kit.light(come, N.gold, kit.mid.x, kit.mid.y, come);
      return false;
    }
    const q = s - R.s, pull = Math.pow(clamp01(s / R.s), R.pow), stop = bell(Math.sqrt(clamp01(q / R.popS))) ** 2;
    const size = lerp(R.small, 1, smooth(0, 1, u)) + R.near * hump(u) + R.swell * pull * (1 - smooth(0, R.back, q)) + R.pop * stop;
    // it comes at the player, turns, and sways as it hangs there; nearer and nearer to the stop
    this.sway = lerp(R.sway, R.swayHold, smooth(0, R.s, s)) * smooth(0, 1, u);
    pose.set(0, -R.hop * hump(u), size, this.nod(), a - Math.PI + this.turn(), 0);
    kit.near(q < 0 ? M.run * pull : M.hold);
    this.rush(s);
    window.lay(pose, 1, q / G.glint.s);
    // a comet runs round the rim while the pictures run; they stop and the whole line blinks
    const blink = q > 0 && q < R.blinks * R.blinkS ? Math.sin((q / R.blinkS) * Math.PI) ** 2 : 0;
    window.light.show(pose, 1, 0, 2 * blink, 1, 1 - smooth(0, R.back, q), this.clock);
    this.dial.hang(pose);
    this.dial.show(1, 0, 0);
    kit.light(1 + stop + R.glow * pull * (1 - smooth(0, R.back, q)), N.gold, kit.mid.x, kit.mid.y, 1);
    this.glitter();
    if (this.at(C.at + R.s)) {
      kit.bang(kit.mid.x, kit.mid.y, G.power, N.gold);
      kit.dust(kit.mid.x, kit.mid.y, G.dust, R.dustV);
      kit.h.quake(L.quake);
    }
    // the word strikes with the blow
    this.say(this.title, q + L.s, L.y, L.k, 0);
    if (s >= R.s) this.play();
    this.signs(clamp01((s - R.signsAt) / S.s), 0, 0, 0, 0);
    return s >= R.end;
  }
  /** what flies leaves a tail of light: it begins `back` units behind its middle, on the way it came */
  private tail(x: number, y: number, back: number, on: boolean, dust: Burst, light: Flight): void {
    const { last, kit } = this, dx = x - last.x, dy = y - last.y, r = Math.hypot(dx, dy);
    last.x = x;
    last.y = y;
    last.way = on ? last.way + r : 0;
    if (last.way < V.tailStep) return;
    last.way = 0;
    const x0 = x - (dx / r) * back, y0 = y - (dy / r) * back;
    burst(kit.h.sparks, x0, y0, dust);
    fly(kit.h.sparks, light, x0, y0, 1, EXACT);
  }
  /** the window sways about its upright axis and nods a little */
  private turn(): number {
    return this.sway * Math.sin(this.clock * R.swayHz);
  }
  private nod(): number {
    return this.sway * R.nod * Math.sin(this.clock * R.swayHz * R.nod);
  }
  /** the rim catches the light, now here, now there */
  private glitter(): void {
    const { kit, pose } = this;
    this.window.light.place(pose, Math.random());
    kit.twinkle(this.dt, kit.mid.x + pose.px * kit.k, kit.mid.y + pose.py * kit.k);
  }
  /** the medals come out from under the window */
  private signs(come: number, side: -1 | 0 | 1, near: number, ding: number, beat: number): void {
    this.kit.signsAt(come, side, near, ding, beat);
  }
  /** the clappers of the line fly into the middle one; it lifts its arm and snaps it */
  private clap(t: number): void {
    const { kit, clapper: c } = this, { x, y } = kit.mid, all = this.from.length;
    for (let i = 0; i < this.ghosts.length; i++) {
      const s = this.ghosts[i], q = smooth(0, 1, (t - i * C.lag) / C.fly);
      s.visible = i < all && i !== MID && q < 1;
      if (!s.visible) continue;
      const from = this.at0[i];
      s.position.set(lerp(from.x, x, q), lerp(from.y, y, q) - C.arc * hump(q));
      s.scale.set(lerp(1, C.ghost, q) * (1 + C.pop * hump(t / C.popS)));
      s.rotation = C.turn * (i - 1) * hump(q);
      burst(kit.h.sparks, s.x, s.y, C.trail);
    }
    const home = this.at0[MID] ?? kit.mid, lift = smooth(0, C.snap, t), snap = inCubic((t - C.snap) / (C.at - C.snap)), got = hump((t - C.fly) / C.gotS), hit = hump((t - C.at) / C.gotS), k = lerp(C.k0, C.k, lift);
    c.position.set(lerp(home.x, x, lift), lerp(home.y, y, lift));
    c.scale.set(k * (1 + C.squash * (hit + got)), k * (1 + C.squash * (got - hit)));
    // it shivers with what is drawn into it, more and more to the clap
    c.rotation = C.lean * (lift - smooth(0, 1, snap)) + C.shiver * smooth(C.fly, C.snap, t) * (1 - snap) * Math.sin(t * C.shiverHz);
    this.arm.rotation = lerp(lerp(C.arm.open, C.arm.up, lift), 0, snap);
    for (const at of C.charge) if (this.at(at)) kit.gather(x, y, C.pull);
    // each of them strikes the middle one: lights fly
    for (let i = 0; i < all; i++) if (i !== MID && this.at(C.fly + i * C.lag)) fly(kit.h.sparks, V.streak, x, y, C.gotStreaks);
    if (this.at(C.fly)) haptic("press");
    if (this.at(C.at)) {
      kit.bang(x, y, C.power, N.gold);
      kit.dust(x, y, C.dust, R.dustV);
      kit.sweep(x, y);
    }
  }
  /** the moments run by in the window as on a reel, slower and slower, and one of them comes to rest: `t` s since the clap */
  private rush(t: number): void {
    const u = clamp01(t / R.s), left = Math.pow(1 - u, R.pow), speed = (R.pow * R.frames * Math.pow(1 - u, R.pow - 1)) / R.s, run = R.frames * (1 - left), whole = Math.floor(run);
    if (whole !== this.passed && speed < R.feel) haptic("tick");
    this.passed = whole;
    this.strip.show(this.frames, run, this.moment, speed / R.fast);
  }
  /** the video goes on in the window, each picture comes through the one before it */
  private play(): void {
    this.moment += this.dt * this.frames.fps;
  }
  private draw(a: number, glint = 0): void {
    this.strip.alpha = a;
    this.strip.show(this.frames, R.frames, this.moment, 0);
    this.window.lay(this.pose, a, glint);
  }

  // ---- the choice ----
  /** the tremble: `amp` units, a sway of two that are never in step */
  private tremble(amp: number, at: 0 | 1): number {
    const a = this.clock * H.hz;
    return amp * (at ? Math.cos(a * 1.37) * H.upright : Math.sin(a) * 0.7 + Math.sin(a * 1.73) * 0.3); // not-look: the sways' ratios
  }
  hold(c: Choice): void {
    const { kit, pose, letAt } = this, gone = 1 - c.left / V.think, heat = smooth(H.warmAt, 1, gone), beat = hump(c.u / H.beatS) * heat;
    this.play();
    this.say(this.title, V.think - c.left + R.end - R.s + L.s, L.y, L.k, 0);
    // it trembles from nothing, more and more till the very end
    const amp = H.shiver * Math.pow(clamp01((gone - H.shiverAt) / (1 - H.shiverAt)), H.shiverPow);
    letAt.x = c.dx * H.follow;
    letAt.y = Math.sin(this.clock * H.breathHz) * H.breath - H.lift * c.near;
    letAt.k = 1 + H.near * c.near + H.pulse * beat;
    this.sway = R.swayHold * (1 - Math.max(heat, c.near));
    letAt.ry = this.turn() - c.dx * H.yaw;
    letAt.rx = this.nod();
    letAt.rz = c.dx * H.lean;
    letAt.near = c.near;
    letAt.amp = amp;
    letAt.left = 1 - gone;
    pose.set(letAt.x + this.tremble(amp, 0), letAt.y + this.tremble(amp, 1), letAt.k, letAt.rx, letAt.ry, letAt.rz + this.tremble(amp, 0) * H.shiverTurn);
    this.draw(1);
    this.window.light.show(pose, 1 - gone, heat, beat, 1);
    this.glitter();
    kit.near(M.hold + M.run * heat * heat);
    this.window.choice(pose, c.side, c.near, c.ding);
    this.dial.show(c.u, heat, beat);
    this.dial.hang(pose, 1 + H.dial * beat);
    kit.dark(lerp(V.veil.a, V.veil.hot, heat));
    kit.danger(heat * lerp(H.redLow, 1, beat));
    this.signs(1, c.side, c.near, c.ding, beat);
    kit.light(lerp(1, H.bright, Math.max(c.near, beat)), mixTint(N.gold, N.ember, heat), kit.mid.x + pose.x * kit.k, kit.mid.y + pose.y * kit.k, H.fan);
  }

  // ---- the ways out ----
  /** what every way out has: the medals go, the red goes, the choice comes up whole on the window where the finger left it half way */
  private close(t: number, side: -1 | 0 | 1): number {
    const near = lerp(this.letAt.near, 1, smooth(0, 1, t / H.fullS));
    if (this.at(0)) haptic("press");
    this.signs(1 - smooth(0, 1, t / S.outS), side, side ? near : this.letAt.near * (1 - near), 0, 0);
    this.kit.danger(0);
    this.kit.near(0);
    this.say(this.title, V.think + L.s, L.y, L.k, clamp01(t / L.outS));
    this.play();
    return near;
  }
  /** nothing is counted any more: the round of the seconds draws itself in at once */
  private uncount(t: number): void {
    const u = clamp01(t / V.clock.outS);
    this.dial.visible = u < 1;
    if (u < 1) this.dial.hang(this.pose, 1 - inCubic(u));
  }
  /** chosen: it turns quicker and quicker in the light, its rim aglow; on its edge it is the golden clapper or the key: that turns on to its
   *  face, hangs in the light and flies into the counter */
  private trade(t: number, side: -1 | 1): boolean {
    const { kit, pose, letAt } = this, near = this.close(t, side), h = 1 - smooth(0, 1, t / Q.homeS), u = clamp01((t - Q.spinAt) / (Q.at - Q.spinAt)), spin = Math.pow(u, Q.pow), seen = t < Q.at ? 1 : 0, turned = (Q.turns + 0.25) * spin; // not-look: it ends on its edge
    pose.set(letAt.x * h + this.tremble(letAt.amp * h, 0), letAt.y * h + this.tremble(letAt.amp * h, 1) - Q.lift * smooth(0, 1, u), lerp(1 + (letAt.k - 1) * h, Q.small, spin), letAt.rx * h, letAt.ry * h - side * TAU * turned, letAt.rz * h);
    // half turns so far, from edge to edge: each time it faces the player a gleam runs over the glass
    const halves = turned * 2 + 0.5, gold = smooth(0, Q.goldAt, u);
    this.draw(seen, halves > 1 ? halves % 1 : 0);
    this.window.light.show(pose, lerp(letAt.left, 1, 1 - h), 0, Q.rim * gold, seen);
    this.window.choice(pose, side, near, Q.grow * smooth(0, 1, u), seen);
    this.window.dye(mixTint(N.glass, N.gold, gold), seen * lerp(G.flood.a * near, Q.flood, gold));
    this.uncount(t);
    const x0 = kit.mid.x, y0 = kit.mid.y - Q.lift * kit.k, b = t - Q.at;
    if (this.at(Q.pullAt)) kit.gather(x0, y0, Q.pull);
    if (this.at(Q.at)) {
      kit.bang(x0, y0, Q.power, N.gold);
      kit.dust(x0, y0, Q.dust);
      kit.h.quake(Q.quake);
      haptic("win");
    }
    // «ТВОЁ ВИДЕО!»: a second blow right after the first
    const strike = b - L.yours.at;
    this.say(this.yours[side], strike + L.s, L.yours.y, L.yours.k, clamp01((b - Q.hold) / L.outS), L.yours.from);
    if (this.at(Q.at + L.yours.at)) {
      kit.bang(x0, kit.goalY + L.yours.y * kit.fit, L.yours.power, N.gold);
      kit.h.quake(L.yours.quake);
    }
    const fly = clamp01((b - Q.hold - Q.windS / 2) / Q.flyS);
    this.prize(side, b, fly, x0, y0);
    kit.light(1 - smooth(0, Q.lightOut, fly), N.gold, x0, y0, 1);
    kit.dark(b > Q.hold ? 0 : V.veil.a);
    if (this.at(Q.at + Q.hold + Q.windS / 2 + Q.flyS)) kit.land(side < 0 ? "keep" : "sell");
    return b >= Q.hold + Q.windS / 2 + Q.flyS + Q.restS;
  }
  /** what it has turned into, `b` s since then, `fly`: how much of its flight's time has gone */
  private prize(side: -1 | 1, b: number, fly: number, x0: number, y0: number): void {
    const { kit } = this, c = side < 0 ? this.video : this.key, I = side < 0 ? Q.video : Q.key, born = clamp01(b / Q.bornS), wind = hump((b - Q.hold) / Q.windS), q = Math.pow(fly, V.rush);
    c.visible = b > 0 && fly < 1;
    if (c.visible) {
      const k = I.k * kit.fit * lerp(Q.bornK, 1, outBack(born, Q.over)) * lerp(1, Q.end, q);
      c.position.set(lerp(x0, TO.x, q) + I.arc * hump(q), lerp(y0, TO.y, q * q) + Q.wind * wind - Q.breath * (1 - Math.cos(b * Q.breathHz)) * (1 - q));
      c.scale.set(k * Math.sin((outCubic(born) * Math.PI) / 2), k);
      c.rotation = I.rest + Q.sway * Math.sin(b * Q.breathHz) * (1 - q) + side * TAU * q;
      c.alpha = 1 - smooth(Q.outAt, 1, fly);
    }
    this.tail(c.x, c.y, I.back * c.scale.y, fly > 0 && fly < 1, Q.trail, Q.comet);
  }
  /** nobody chose: the tremble it had grows a little more, it draws itself in, and it is smoke */
  private vanish(t: number): boolean {
    const { kit, pose, letAt } = this, u = clamp01(t / X.at), p = t - X.at, h = 1 - smooth(0, 1, t / X.homeS), out = smooth(0, 1, p / X.fadeS), nip = smooth(0, 1, u), amp = lerp(letAt.amp, X.shake, smooth(0, 1, u)) * (1 - out);
    this.close(t, 0);
    pose.set(letAt.x * h + this.tremble(amp, 0), letAt.y * h + this.tremble(amp, 1), (1 + (letAt.k - 1) * h - X.nip * nip) * (1 + X.swell * out), letAt.rx * h, letAt.ry * h, letAt.rz * h + this.tremble(amp, 0) * H.shiverTurn);
    this.draw(1 - out);
    this.window.light.show(pose, 1, 1, 0, 0);
    this.window.choice(pose, 0, 0, 0);
    this.window.dye(N.lilac, X.paleA * nip * (1 - out));
    this.uncount(t);
    // it goes out before the blow, whose own light takes over
    kit.light(u < X.darkAt ? 1 : 0, N.ember, kit.mid.x, kit.mid.y);
    kit.dark(p > X.veilAt ? 0 : V.veil.hot);
    if (this.at(X.homeS / 2)) kit.gather(kit.mid.x, kit.mid.y, X.pull);
    if (this.at(X.at)) {
      kit.snuff();
      kit.h.gone();
      kit.bang(kit.mid.x, kit.mid.y, X.power, N.lilac);
      kit.dust(kit.mid.x, kit.mid.y, X.dust, X.dustV);
    }
    this.smoke(p);
    if (this.at(X.at + V.reviveAt)) kit.recall();
    return p >= X.end;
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
      s.alpha = X.a * smooth(0, X.inS, b) * Math.pow(1 - u, X.thin);
      s.tint = X.tints[i % X.tints.length];
    }
  }
}
