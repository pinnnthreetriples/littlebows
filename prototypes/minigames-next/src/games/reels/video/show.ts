// The show of a won video: the clappers of the line whirl into the middle one, it lifts its arm higher with each, holds its breath with the lamps and claps; it turns over at its place on
// the reels, and on its back is a little film window where the video's moments run by as symbols on a reel. They stop on one of them; the window springs out to the middle of the
// stage, the velvet shuts behind it, «ВИДЕО!» strikes over it and the choice stands, its last seconds struck in great numbers; then one of three ways out: it becomes the great clapper,
// «ТВОЁ ВИДЕО!», or a key, that flies up into the counter in a feast of coins, or trembles and goes up in smoke: «НЕ УСПЕЛ!». The velvet opens on what stood behind it.
// All of it is a function of time, and every part begins where the one before it stood: no value jumps.
import { Container, type Sprite } from "pixi.js";
import { accent } from "../sound";
import { haptic } from "../../../core/telegram";
import type { ArtName } from "../../../design/art";
import type { Burst } from "../../../design/parts/reels";
import { videoLook } from "../../../design/parts/reelsVideo";
import { approach, bell, clamp01, hump, inCubic, lerp, mixTint, outBack, outCubic, ring, smooth, TAU } from "../../../fx/curves";
import type { Piece } from "../../../ui/pixi/peekFilm";
import { type Flight, fly } from "../../../fx/particles";
import { words } from "../../../i18n/reels/ru";
import { Lettering } from "../lettering";
import { burst, spr } from "../parts";
import type { Cell } from "../reel";
import { Clock } from "./clock";
import { Frames } from "./frames";
import type { Fate, Kit } from "./kit";
import { Lost } from "./lost";
import { Pose } from "./pose";
import { Strip } from "./strip";
import { Window } from "./window";

const V = videoLook, C = V.clap, R = V.run, H = V.hold, G = V.gate, S = V.sign, M = V.camera, Q = V.trade, X = V.gone, N = V.colors, TO = V.counter, L = V.words, P = V.place, I = V.pick, WHEEL = V.back.wheel, Z = V.spots, E = V.count, F = Q.feast;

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
/** the streaks of the prize's blow: none flies over the words under it */
const UP: Flight = { ...V.streak, aMin: Math.PI / 2 + V.clear, aMax: Math.PI / 2 + TAU - V.clear };
/** s since the clap when the word strikes */
const LAST = R.s + R.word;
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
  private readonly echo = new Strip(this.pose, true);
  private readonly window = new Window(this.echo);
  readonly dial = new Clock();
  /** where the window stands, for the round on it */
  private readonly crown = new Container({ label: "crown" });
  /** its light: under the word, which goes behind the round */
  private readonly aura = new Container({ label: "aura" });
  private readonly clapper = new Container({ label: "clapper" });
  private readonly arm = spr("rl_fm_clap_arm");
  private readonly ghosts: Sprite[];
  private readonly puffs: Sprite[];
  /** what the window turns into */
  private readonly video = spr("rl_fm_video");
  private readonly key = spr("rl_fm_key");
  /** the great numbers of the last seconds: 1, 2, 3 */
  private readonly counts = [spr("rl_bw_d1"), spr("rl_bw_d2"), spr("rl_bw_d3")] as const;
  /** «ВИДЕО!» over the window; «НЕ УСПЕЛ!»; what it has become: «ТВОЁ ВИДЕО!», «ТВОЙ КЛЮЧ!» */
  private readonly title = spr("rl_vw_0");
  private readonly lost = new Lost();
  private readonly yours: Record<-1 | 1, Sprite> = { [-1]: spr("rl_vw_1"), 1: spr("rl_vw_2") };
  /** where the video comes to, on the ruby ribbon of the discount */
  private readonly chat = new Container({ label: "chat" });
  private frames = new Frames(null);
  /** its first moment is still to come */
  private fresh = true;
  private from: readonly Cell[] = [];
  /** where the winning clappers stood */
  private readonly at0 = Array.from({ length: C.most }, () => ({ x: 0, y: 0 }));
  /** which of the video's pictures is in the window, with the share of the way to the next one */
  private moment = 0;
  private passed = 0;
  /** how far it sways now, rad */
  private sway = 0;
  /** s since the window has set off from its place on the reels */
  private flown = 0;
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
    const said = new Lettering(words.toChat.length);
    said.text(words.toChat);
    said.y = L.chat.line;
    said.scale.set(Math.min(L.chat.word, L.chat.room / said.wide));
    this.chat.addChild(spr("rl_sc_btn2"), said);
    this.world.addChild(this.window);
    this.crown.addChild(this.dial);
    this.aura.addChild(this.dial.glow);
    // the line of the time, the medals' light, the red of the edges and the dial's light lie together: one draw call
    this.addChild(this.strip, this.world, kit.halos[-1], kit.halos[1], kit.edge, this.aura, this.title, this.crown, this.clapper, ...this.ghosts, ...this.puffs, this.video, this.key, ...this.counts, this.lost, this.yours[-1], this.yours[1], this.chat, kit.over);
    for (const c of this.children) c.eventMode = "none";
    this.visible = false;
  }
  /** `born`: it has leapt out of the crystal ball: the clappers have met, it only turns over */
  begin(cells: readonly Cell[], piece: Piece | null, born = false): void {
    const { kit } = this;
    this.frames = new Frames(piece);
    this.from = cells;
    this.stand();
    this.visible = true;
    this.t = this.was = born ? C.at : 0;
    this.clock = this.moment = this.counted = this.flown = 0;
    this.fresh = !born;
    this.pace = 1;
    this.passed = -1;
    this.hurried = this.wished = false;
    this.gloom = 0;
    this.act = "show";
    this.strip.alpha = 1;
    for (const c of [this.world, this.strip, this.crown, this.aura]) c.visible = false;
    this.seat();
    for (const c of cells) c.hide();
    this.setChildIndex(kit.over, this.children.length - 1);
    this.window.dim = this.frames.dim;
    this.window.calm();
    this.dial.visible = this.dial.glow.visible = true;
    for (const s of this.counts) s.visible = false;
    this.clapper.visible = this.video.visible = this.key.visible = this.title.visible = this.lost.visible = this.yours[-1].visible = this.yours[1].visible = this.chat.visible = false;
    for (const s of this.ghosts) s.visible = false;
    for (const s of this.puffs) s.visible = false;
  }
  /** where the winning clappers stand now: they fly from there */
  private stand(): void {
    this.from.forEach((c, i) => {
      this.at0[i].x = c.x;
      this.at0[i].y = c.y;
    });
  }
  /** the field under it has changed (the kit knows of it already) */
  place(): void {
    this.stand();
    this.seat();
  }
  /** what is laid out round the window's middle stands where the window is now, as big as it is */
  private seat(): void {
    const { mid, k } = this.kit;
    for (const c of [this.world, this.strip, this.crown, this.aura]) { // frame-ok: four things, a short list
      c.position.set(mid.x, mid.y);
      c.scale.set(k);
    }
  }
  /** Painted words: they fall at the player's side of the stage, `t` s since they were let go, strike in `L.s`, are pressed and ring; `out`: how far they have gone. True in the frame they strike. */
  private say(s: Container, t: number, y: number, k: number, out: number, from: number = L.from): void {
    const { kit } = this, u = clamp01(t / L.s), q = t - L.s;
    s.visible = t > 0 && out < 1;
    if (!s.visible) return;
    const big = k * kit.fit * lerp(from, 1, Math.pow(u, L.pow)) * (1 + L.breath * Math.sin(Math.max(0, q) * L.breathHz)) * lerp(1, L.out, out), press = q > 0 ? L.press * ring(q, L.hz, L.damp) : 0;
    s.position.set(kit.goalX, kit.goalY + y * kit.fit);
    s.scale.set(big * (1 + press), big * (1 - press));
    s.alpha = Math.min(1, u * 12) * (1 - out * out * out); // not-look: it is whole at once, and to the end of its way out
  }
  /** a tap: the way to the choice runs quicker, and so does the way home from it */
  hurry(): void {
    if (this.act !== "hold") this.hurried = true;
  }
  /** a medal was pressed before the choice stood: it begins as soon as the pictures have stopped */
  wished = false;
  /** the window is here: the finger may take it */
  get takes(): boolean {
    return this.act === "hold" || (this.act === "show" && this.t > C.at + R.s + R.signs);
  }
  /** how far the lamps are out, 0..1 */
  gloom = 0;
  leave(f: Fate): void {
    this.t = this.was = 0;
    this.fresh = true;
    this.act = f;
    this.hurried = false;
    if (f !== "gone") this.kit.pick(f === "keep" ? -1 : 1);
  }
  private at(at: number): boolean {
    return this.was < at && this.t >= at;
  }
  /** What has come to its end in this frame: the way in ("show"), a way out, or nothing. */
  tick(dt: number): Act {
    const { act } = this, first = this.t === 0 && this.fresh;
    this.pace = lerp(this.pace, act !== "hold" && this.hurried ? V.quick : 1, 1 - Math.exp(-dt * V.ease));
    this.dt = dt * (this.kit.pace = this.pace);
    this.clock += dt;
    this.was = first ? -1 : this.t;
    this.t += this.dt;
    const out = act === "show" ? this.t > C.hush && this.t < C.at : act === "gone" && this.t < X.at;
    this.gloom = approach(this.gloom, out ? V.gloom.a : 0, out ? V.gloom.out : V.gloom.back, dt);
    if (act === "show" && this.come(this.t)) this.act = "hold";
    else if ((act === "keep" && this.trade(this.t, -1)) || (act === "sell" && this.trade(this.t, 1)) || (act === "gone" && this.vanish(this.t))) this.act = "none";
    else return "none";
    if (this.act === "none") this.visible = false;
    return act;
  }

  // ---- the way in ----
  private come(t: number): boolean {
    const { kit, window, pose } = this, s = t - C.at, q = s - R.s, off = q - P.at, u = clamp01(s / R.turnS), a = (1 - Math.pow(1 - Math.pow(u, R.soft), R.out)) * R.turns * TAU, front = a < Math.PI / 2;
    kit.dark(off > 0 ? V.veil.a : t > C.hush && s < 0 ? V.veil.hush : V.veil.reels);
    this.leap(off);
    this.clap(t);
    this.faint(s - C.faint.at, off);
    if (q > P.drape) kit.drape();
    this.beams(q - P.drape, 0);
    // the clapper turns over, on its back is the window
    // the window is here: the blows' light goes under the round and the medals, to the line's
    if (!front && !this.world.visible) this.setChildIndex(kit.over, this.getChildIndex(this.aura));
    this.clapper.visible = front;
    this.world.visible = this.strip.visible = this.crown.visible = this.aura.visible = !front;
    if (front) this.clapper.scale.x *= Math.max(R.thin, Math.cos(a));
    if (s <= 0) {
      const come = smooth(0, C.at, t);
      kit.light(come, N.gold, kit.mid.x, kit.mid.y, come);
      return false;
    }
    const click = this.click(s), pull = Math.pow(clamp01(s / R.s), R.pow), stop = bell(Math.sqrt(clamp01(q / R.popS))) ** 2;
    const size = lerp(R.small, 1, smooth(0, 1, u)) + R.near * hump(u) + R.swell * pull * (1 - smooth(0, R.back, q)) + R.pop * stop;
    // it comes at the player, turns, and sways as it hangs there; nearer and nearer to the stop
    this.sway = lerp(R.sway, R.swayHold, smooth(0, R.s, s)) * smooth(0, 1, u);
    pose.set(0, R.tick.y * click - R.hop * hump(u), size, this.nod() + R.tick.nod * click, a - Math.PI + this.turn(), 0);
    kit.near(q < 0 ? M.run * pull : M.hold);
    this.rush(s);
    window.lay(pose, 1, q / G.glint.s);
    // a comet runs round the rim while the pictures run; they stop and the whole line blinks
    const blink = q > 0 && q < R.blinks * R.blinkS ? Math.sin((q / R.blinkS) * Math.PI) ** 2 : 0;
    window.light.show(pose, 1, 0, 2 * blink, 1, 1 - smooth(0, R.back, q), this.clock);
    this.dial.hang(pose);
    this.dial.show(1, 0, 0);
    kit.light(1 + stop + R.tick.glow * click + R.glow * pull * (1 - smooth(0, R.back, q)), N.gold, kit.mid.x, kit.mid.y, 1);
    // a glint would stay where the rim was as the window leapt
    if (off < 0) this.glitter();
    if (this.at(C.at + R.s)) {
      kit.bang(kit.mid.x, kit.mid.y, G.power, N.gold);
      kit.dust(kit.mid.x, kit.mid.y, G.dust, R.dustV);
      kit.h.lamps(R.lamps);
      kit.h.run();
    }
    this.say(this.title, s - LAST + L.s, L.y, L.k, 0);
    if (this.at(C.at + LAST)) kit.h.quake(L.quake);
    if (s >= R.s) this.play();
    this.signs(clamp01((q - R.signs) / S.s), 0, 0, 0, 0);
    return s >= (this.wished ? R.s + R.wishS : R.end);
  }
  /** the window springs from its place on the reels to the middle of the stage, `t` s since it has set off */
  private leap(t: number): void {
    if (t <= 0 || this.flown > P.restS) return;
    this.flown = t;
    this.kit.carry(t);
    this.seat();
  }
  /** how hard the frame is struck now by the last picture that came by, 0..1: `s` s since the clap */
  private click(s: number): number {
    const left = 1 - clamp01(s / R.s), n = Math.floor(R.frames * (1 - Math.pow(left, R.pow)));
    return left > 0 ? hump((s - R.s * (1 - Math.pow(1 - n / R.frames, 1 / R.pow))) / R.tick.s) * (1 - clamp01(this.speed(left) / R.feel)) : 0;
  }
  /** pictures a second, while so much of their time is `left`, a share */
  private speed(left: number): number {
    return (R.pow * R.frames * Math.pow(left, R.pow - 1)) / R.s;
  }
  /** the symbols the clappers were come back in little light, `t` s since then; the middle one once the window is `off` */
  private faint(t: number, off: number): void {
    const K = C.faint;
    for (let i = 0; i < this.from.length; i++) {
      const c = this.from[i], u = smooth(0, K.s, i === MID ? off : t);
      if (u <= 0) continue;
      c.seen();
      c.alpha = K.a * u;
    }
  }
  /** Two rays from the arch's corners cross on the window before the velvet, `t` s since that has begun to shut; `prize`: how far the feast has begun, `heat`, `beat`: how the last seconds burn in them. */
  private beams(t: number, prize: number, heat = 0, beat = 0): void {
    const { kit } = this, B = Z.stage, { x, y } = kit.mid, on = smooth(0, B.inS, t - V.velvet.inS), a = on * (1 - kit.open) * (lerp(B.a, B.prize, prize) + B.a * heat * beat);
    for (let i = 0; i < 2; i++) { // not-look: two corners
      const side = i ? 1 : -1, way = Math.sin(this.clock * B.hz + i * 2) * B.sway + side * B.swing * prize * Math.sin(this.clock * B.hz * 3); // not-look: never in step; quicker over the prize
      kit.ray(i, x + side * B.x, x + way * (y - kit.top), y, B.wide * kit.fit, B.past, a, mixTint(Z.color, N.ember, heat));
    }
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
    return this.sway * R.nod * Math.sin(this.clock * R.swayHz * R.nod) + P.tilt * hump(this.flown / P.tiltS);
  }
  /** the rim catches the light, now here, now there */
  private glitter(): void {
    const { kit, pose } = this;
    this.window.light.place(pose, Math.random());
    kit.twinkle(this.dt, kit.mid.x + pose.px * kit.k, kit.mid.y + pose.py * kit.k);
  }
  /** the medals come out from under the window */
  private signs(come: number, side: -1 | 0 | 1, near: number, ding: number, beat: number, asked = -1): void {
    this.kit.signsAt(come, side, near, ding, beat, asked);
  }
  /** The clappers of the line leap where they stand, draw back and whirl into the middle one: with each blow it is bigger and its arm higher. It holds its breath, and snaps. */
  private clap(t: number): void {
    const { kit, clapper: c } = this, { x, y } = kit.mid, all = this.from.length, W = C.fly;
    let up = 0, got = 0, n = 0;
    for (let i = 0; i < this.ghosts.length; i++) {
      const s = this.ghosts[i];
      if (i >= all || i === MID) {
        s.visible = false;
        continue;
      }
      const off = W.at + W.lag * n++, hit = off + W.drawS + W.s, late = t - off, struck = t - hit, go = Math.pow(clamp01((late - W.drawS) / W.s), W.pow), from = this.at0[i], dx = x - from.x, dy = y - from.y, on = go - (smooth(0, W.drawS, late) * (1 - go) * W.r) / (Math.hypot(dx, dy) || 1), bow = W.bow * bell(go);
      up += outBack(clamp01(struck / C.growS), C.over) / (all - 1);
      got += hump(struck / C.gotS);
      if (this.at(hit)) this.struck(x, y);
      s.visible = struck < 0;
      if (!s.visible) continue;
      s.position.set(from.x + dx * on + dy * bow, from.y + dy * on - dx * bow);
      s.scale.set(lerp(1, W.ghost, go) * this.wake(i, t));
      s.rotation = W.turn * go;
      if (go > 0) burst(kit.h.sparks, s.x, s.y, W.trail);
    }
    const home = this.at0[MID] ?? kit.mid, grown = clamp01(up), snap = inCubic((t - C.snap) / (C.at - C.snap)), hit = hump((t - C.at) / C.gotS), k = lerp(C.k0 * this.wake(MID, t), C.k, up);
    c.position.set(lerp(home.x, x, grown), lerp(home.y, y, grown));
    c.scale.set(k * (1 + C.squash * (hit + got)), k * (1 + C.squash * (got - hit)));
    // it shivers with what has come into it, to the clap
    c.rotation = C.lean * (grown - smooth(0, 1, snap)) + C.shiver * grown * (1 - snap) * Math.sin(t * C.shiverHz);
    this.arm.rotation = lerp(lerp(C.arm.open, C.arm.up, up), 0, snap);
    for (const at of C.charge) if (this.at(at)) kit.gather(x, y, C.pull); // frame-ok: a constant list
    if (!this.at(C.at)) return;
    kit.bang(x, y, C.power, N.gold);
    kit.dust(x, y, C.dust, R.dustV);
    kit.h.quake(C.quake);
    kit.h.lamps(C.lamps);
    kit.h.run();
  }
  /** one of them has struck the middle one */
  private struck(x: number, y: number): void {
    const { kit } = this, K = C.strike;
    fly(kit.h.sparks, V.streak, x, y, K.streaks);
    kit.h.quake(K.quake);
    kit.h.lamps(K.lamps);
    haptic("press");
  }
  /** how much bigger the clapper `i` is as it leaps where it stands */
  private wake(i: number, t: number): number {
    return 1 + C.wake.pop * hump((t - i * C.wake.lag) / C.wake.s);
  }
  /** the moments run by in the window as on a reel, slower and slower, and one of them comes to rest: `t` s since the clap */
  private rush(t: number): void {
    const left = 1 - clamp01(t / R.s), speed = this.speed(left), run = R.frames * (1 - Math.pow(left, R.pow)), whole = Math.floor(run);
    if (whole !== this.passed && speed < R.feel) {
      accent("tick");
      haptic("tick");
      this.kit.h.lamps(R.tick.lamps);
    }
    this.passed = whole;
    this.window.run = this.moment;
    this.strip.show(this.frames, run, this.moment, speed / R.fast);
    this.echo.show(this.frames, run, this.moment, speed / R.fast);
  }
  /** the video goes on in the window, each picture comes through the one before it */
  private play(): void {
    this.moment += this.dt * this.frames.fps;
  }
  private draw(a: number, glint = 0, heat = 0, beat = 0): void {
    this.strip.alpha = a;
    this.window.run = this.moment;
    this.strip.show(this.frames, R.frames, this.moment, 0);
    this.echo.show(this.frames, R.frames, this.moment, 0);
    this.window.lay(this.pose, a, glint, heat, beat);
  }

  // ---- the choice ----
  /** the tremble: `amp` units, a sway of two that are never in step */
  private tremble(amp: number, at: 0 | 1): number {
    const a = this.clock * H.hz;
    return amp * (at ? Math.cos(a * 1.37) * H.upright : Math.sin(a) * 0.7 + Math.sin(a * 1.73) * 0.3); // not-look: the sways' ratios
  }
  hold(c: Choice): void {
    const { kit, pose, letAt } = this, asked = V.think - c.left, gone = asked / V.think, heat = smooth(H.warmAt, 1, gone), n = Math.max(1, Math.ceil(c.left)), beat = n > E.from ? hump(c.u / H.beatS) * heat : this.heart(n, c.u);
    this.play();
    this.leap(this.flown + this.dt);
    this.say(this.title, asked + R.end - LAST + L.s, L.y, L.k, 0);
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
    // the gleam that began as the pictures stopped goes on over the glass and comes again
    this.draw(1, ((asked + R.end - R.s) % G.glint.every) / G.glint.s, heat, beat);
    this.window.light.show(pose, 1 - gone, heat, beat, 1);
    this.glitter();
    kit.near(M.hold + M.tense * heat * heat + M.knock * beat * heat);
    this.window.choice(pose, c.side, c.near, c.ding);
    this.dial.show(c.u, heat, beat);
    this.dial.hang(pose, 1 + H.dial * beat);
    kit.dark(lerp(V.veil.a, V.veil.hot, heat));
    kit.danger(heat * lerp(H.redLow, 1, beat));
    this.signs(1, c.side, c.near, c.ding, beat, asked);
    this.beams(Infinity, 0, heat, beat);
    this.count(c, n, beat);
    kit.light(lerp(1 + H.burn * heat, H.bright, Math.max(c.near, beat)), mixTint(N.gold, N.ember, heat), kit.mid.x + pose.x * kit.k, kit.mid.y + pose.y * kit.k, H.fan);
  }

  /** The heart of the last seconds, 0..1: it knocks as the number `n` lands, and quicker and quicker to the end; `u` s of this second have gone. */
  private heart(n: number, u: number): number {
    const K = H.heart, at = K.at[n - 1];
    let b = 0;
    for (let i = 0; i < at.length; i++) {
      const s = u - at[i];
      if (s > 0) b = Math.max(b, s < K.up ? s / K.up : (1 - clamp01((s - K.up) / K.down)) ** 2);
    }
    return b * K.k[n - 1];
  }
  /** The last seconds: each is struck over the window in a great number, the whole theatre feels it. The last one stays, and leaps with every knock. */
  private count(c: Choice, n: number, beat: number): void {
    const { kit } = this, t = n - c.left, K = H.heart, last = n === 1;
    if (this.counted === n && this.knocks < K.at[n - 1].length && t >= K.at[n - 1][this.knocks]) {
      this.knocks++;
      kit.h.quake(K.quake);
      kit.h.lamps(K.lamps);
      accent("film");
      haptic("press");
    }
    for (let i = 0; i < this.counts.length; i++) {
      const s = this.counts[i], on = n === i + 1 && c.left > 0, u = clamp01(t / E.s), out = last ? 0 : clamp01((t - E.s - E.stay) / E.outS);
      s.visible = on && out < 1;
      if (!s.visible) continue;
      s.position.set(kit.mid.x + this.pose.x * kit.k, kit.mid.y + this.pose.y * kit.k + E.y);
      s.scale.set((E.h / s.texture.orig.height) * kit.fit * lerp(E.fall, 1, Math.pow(u, E.pow)) * lerp(1, E.out, out) * (1 + E.kick * beat));
      s.alpha = this.seen = E.a * Math.min(1, u * 3) * (1 - out * out) * (1 - E.less * c.near) * (last && u >= 1 ? lerp(E.rest, 1, beat) : 1); // not-look: it is whole in a third of its way
      if (this.counted === n || t < E.s) continue;
      this.counted = n;
      this.knocks = 1;
      kit.wave(s.x, s.y, E.hoop);
      kit.h.quake(E.quake[i]);
      kit.h.lamps(E.lamps[i]);
      accent(i ? "lock" : "boom");
      haptic(i ? "press" : "big");
    }
  }
  /** the last second that has struck, how often it has knocked; how much of its number was seen */
  private counted = 0;
  private knocks = 0;
  private seen = 0;

  // ---- the ways out ----
  /** what every way out has: the medals go, the red goes, the choice comes up whole on the window where the finger left it half way */
  private close(t: number, side: -1 | 0 | 1): number {
    const near = lerp(this.letAt.near, 1, smooth(0, 1, t / H.fullS));
    if (this.at(0)) haptic("press");
    this.leap(this.flown + this.dt);
    // the number on the glass goes as it stood
    for (const s of this.counts) {
      s.visible &&= t < E.goS;
      s.alpha = this.seen * (1 - clamp01(t / E.goS));
    }
    if (!side) this.signs(1 - smooth(0, 1, t / S.outS), side, this.letAt.near * (1 - near), 0, 0);
    this.kit.danger(0);
    this.kit.near(0);
    this.say(this.title, V.think + L.s, L.y, L.k, clamp01(t / L.outS));
    this.play();
    return near;
  }
  /** nothing is counted any more: the round of the seconds draws itself in at once */
  private uncount(t: number): void {
    const u = clamp01(t / V.clock.outS);
    this.dial.visible = this.dial.glow.visible = u < 1;
    if (u < 1) this.dial.hang(this.pose, 1 - inCubic(u));
  }
  /** Chosen: its medal flies into the window and strikes it. That sets it turning, quicker and quicker, its rim aglow, and the wheel of light opens behind it; on its edge it is the golden
   *  clapper or the key: that turns on to its face, hangs in the light and flies into the counter, and its light goes with it */
  private trade(t: number, side: -1 | 1): boolean {
    const { kit, pose, letAt } = this, hit = Q.spinAt, tint = I.color[side < 0 ? 0 : 1], { hold } = side < 0 ? Q.video : Q.key;
    this.close(t, side);
    const h = 1 - smooth(0, 1, t / Q.homeS), u = clamp01((t - hit) / (Q.at - hit)), spin = Math.pow(u, Q.pow), seen = t < Q.at ? 1 : 0, turned = (Q.turns + 0.25) * spin; // not-look: it ends on its edge
    // it gives way to what comes, the blow throws it back
    const near = lerp(letAt.near, 1, smooth(0, I.stampS, t - hit)), blow = 1 - clamp01((t - hit) / I.knockS), knock = t < hit ? -I.brace * smooth(0, hit, t) : I.knock * blow * blow;
    pose.set(letAt.x * h + this.tremble(letAt.amp * h, 0), letAt.y * h + this.tremble(letAt.amp * h, 1) - Q.lift * smooth(0, 1, u), lerp(1 + (letAt.k - 1) * h, Q.small, spin) * (1 + knock), letAt.rx * h, letAt.ry * h - side * TAU * turned, letAt.rz * h);
    // half turns so far, from edge to edge: each time it faces the player a gleam runs over the glass
    const halves = turned * 2 + 0.5, gold = smooth(0, Q.goldAt, u), own = t < hit ? 0 : blow;
    this.draw(seen, halves > 1 ? halves % 1 : 0);
    this.window.light.show(pose, lerp(letAt.left, 1, 1 - h), 0, Q.rim * Math.max(gold, own), seen);
    this.window.choice(pose, side, near, Q.grow * smooth(0, 1, u), seen, false);
    this.window.dye(mixTint(mixTint(N.glass, N.gold, gold), tint, own), seen * Math.max(lerp(G.flood.a * near, Q.flood, gold), I.flood * own));
    this.uncount(t);
    const x0 = kit.mid.x, y0 = kit.mid.y - Q.lift * kit.k, b = t - Q.at, x1 = kit.mid.x + pose.x * kit.k, y1 = kit.mid.y + pose.y * kit.k;
    kit.answer(t, x1, y1);
    if (b < 0) {
      const { x, y } = kit.signs[side];
      this.tail(x, y, 0, t < I.s, Q.trail, Q.comet);
    }
    if (this.at(hit)) {
      kit.bang(x1, y1, I.power, tint);
      kit.h.lamps(I.lamps);
      kit.h.run();
    }
    if (this.at(Q.pullAt)) kit.gather(x0, y0, Q.pull);
    const many = side < 0 ? 1 : F.key;
    if (this.at(Q.at)) {
      // from now on the blows' light lies over all of it
      this.setChildIndex(kit.over, this.children.length - 1);
      kit.bang(x0, y0, Q.power, N.gold, UP);
      kit.dust(x0, y0, Q.dust);
      kit.h.quake(Q.quake);
      kit.h.lamps(F.lamps);
      kit.feast(false, x0, y0, many);
      accent("coins");
      haptic("win");
    }
    for (let i = 0; i < F.laps; i++) if (this.at(Q.at + i * F.lapS)) kit.h.run();
    // «ТВОЁ ВИДЕО!»: a second blow right after the first
    const strike = b - L.yours.at;
    this.say(this.yours[side], strike + L.s, L.yours.y, L.yours.k, clamp01((b - hold) / L.outS), L.yours.from);
    if (side < 0) this.tell(b - L.yours.at - L.chat.at, clamp01((b - hold) / L.outS));
    if (this.at(Q.at + L.yours.at)) {
      kit.bang(x0, kit.goalY + L.yours.y * kit.fit, L.yours.power, N.gold, null);
      kit.h.quake(L.yours.quake);
      kit.h.lamps(F.lamps);
      kit.feast(true, x0, y0, many);
    }
    if (this.at(Q.at + L.yours.at + F.again)) {
      kit.feast(true, x0, y0, many);
      kit.h.lamps(F.lamps);
    }
    const away = hold + Q.windS / 2, fly = clamp01((b - away) / Q.flyS), c = this.prize(side, b, fly, x0, y0); // not-look: half of its swing back
    // the light opens with the spin, stands behind the prize and flies with it
    const early = smooth(0, 1, u), late = smooth(0, Z.stage.inS, b), left = 1 - smooth(Q.lightFrom, Q.lightOut, fly), x = b > 0 ? c.x : x1, y = b > 0 ? c.y : y1;
    kit.light(left * lerp(lerp(I.light, Q.light, early), V.back.prize.a, late), mixTint(N.gold, tint, I.hue * (1 - early)), x, y, 1, lerp(1, V.back.prize.k, Math.max(early, late)));
    kit.turn(t - hit, b > 0 ? lerp(Q.wheel, 1, outBack(b / WHEEL.s, WHEEL.over)) : lerp(WHEEL.from, Q.wheel, early), x, y, left * (b > 0 ? 1 : early));
    this.beams(Infinity, Math.max(early, late) * left);
    kit.dark(b > hold ? 0 : V.veil.a);
    // the velvet begins to open before it strikes the counter
    if (this.at(Q.at + away + Q.flyS - Q.partS)) kit.part();
    if (this.at(Q.at + away + Q.flyS)) kit.land(side < 0 ? "keep" : "sell");
    return b >= hold + Q.windS / 2 + Q.flyS + Q.restS && !kit.hangs;
  }
  /** where the video comes to, `t` s since it is said; `out`: how far it has gone */
  private tell(t: number, out: number): void {
    const { kit, chat } = this, C = L.chat, u = clamp01(t / C.s), big = kit.fit ** C.low, k = C.k * big * lerp(C.from, 1, outCubic(u)) * lerp(1, L.out, out);
    chat.visible = t > 0 && out < 1;
    if (!chat.visible) return;
    chat.position.set(kit.goalX, kit.goalY + C.y * kit.fit + C.half * (big - kit.fit));
    chat.scale.set(k, k * outBack(u, C.over));
    chat.alpha = 1 - out * out * out; // not-look: whole to the end of its way out
  }
  /** what it has turned into, `b` s since then, `fly`: how much of its flight's time has gone */
  private prize(side: -1 | 1, b: number, fly: number, x0: number, y0: number): Sprite {
    const { kit } = this, c = side < 0 ? this.video : this.key, T = side < 0 ? Q.video : Q.key, born = clamp01(b / Q.bornS), wind = hump((b - T.hold) / Q.windS), q = Math.pow(fly, V.rush);
    c.visible = b > 0 && fly < 1;
    if (c.visible) {
      const k = T.k * kit.fit * lerp(Q.bornK, 1, outBack(born, Q.over)) * lerp(1, Q.end, q) * (1 + F.thump * hump((b - L.yours.at - F.again) / F.thumpS));
      c.position.set(lerp(x0, TO.x, q) + T.arc * hump(q), lerp(y0, TO.y, q * q) + Q.wind * wind - Q.breath * (1 - Math.cos(b * Q.breathHz)) * (1 - q));
      c.scale.set(k * Math.sin((outCubic(born) * Math.PI) / 2), k);
      c.rotation = T.rest + Q.sway * Math.sin(b * Q.breathHz) * (1 - q) + side * TAU * q;
      c.alpha = 1 - smooth(Q.outAt, 1, fly);
    }
    if (b > 0) this.tail(c.x, c.y, T.back * c.scale.y, fly > 0 && fly < 1, Q.trail, Q.comet);
    return c;
  }
  /** nobody chose: the lamps go out, it gasps, trembles harder, is wrung smaller and smaller, and it is smoke */
  private vanish(t: number): boolean {
    const { kit, pose, letAt } = this, u = clamp01(t / X.at), p = t - X.at, h = 1 - smooth(0, 1, t / X.homeS), out = smooth(0, 1, p / X.fadeS), nip = smooth(0, 1, u), amp = lerp(letAt.amp, X.shake, smooth(0, 1, u)) * (1 - out), size = (1 + (letAt.k - 1) * h + X.gasp * hump(u) - X.nip * inCubic(u)) * (1 + X.swell * out);
    this.close(t, 0);
    pose.set(letAt.x * h + this.tremble(amp, 0), letAt.y * h + this.tremble(amp, 1), size, letAt.rx * h, letAt.ry * h, letAt.rz * h + this.tremble(amp, 0) * H.shiverTurn);
    this.draw(1 - out);
    this.window.light.show(pose, 1, 1, 0, 0);
    this.window.choice(pose, 0, 0, 0, 1, false);
    this.window.dye(N.lilac, X.paleA * nip * (1 - out));
    this.uncount(t);
    // it goes out before the blow, whose own light takes over
    kit.light(u < X.darkAt ? 1 : 0, mixTint(N.ember, N.lilac, u), kit.mid.x, kit.mid.y, 1);
    kit.dark(p >= 0 ? V.veil.a : X.dark);
    this.beams(p >= 0 ? 0 : Infinity, 0, 1);
    if (this.at(X.pullAt)) kit.gather(kit.mid.x, kit.mid.y, X.pull);
    if (this.at(X.at)) {
      this.setChildIndex(kit.over, this.children.length - 1);
      kit.snuff();
      kit.bang(kit.mid.x, kit.mid.y, X.power, N.lilac);
      kit.dust(kit.mid.x, kit.mid.y, X.dust, X.dustV);
    }
    this.smoke(p);
    // the word strikes in the smoke, the smoke takes it, the velvet opens
    const W = L.lost, stood = p - W.at, away = clamp01((stood - W.stayS) / W.outS);
    this.say(this.lost, stood + L.s, W.y, W.k * (1 + W.grow * away), Math.pow(away, 3), W.from);
    this.lost.blow(away);
    if (this.at(X.at + W.at)) {
      kit.h.quake(W.quake);
      accent("vanish");
      haptic("error");
    }
    if (this.at(X.at + W.at + W.stayS)) {
      kit.dust(kit.goalX, kit.goalY, W.dust, X.dustV);
      kit.part();
      kit.h.gone();
    }
    return p >= X.end && stood >= W.stayS + W.outS && !kit.hangs;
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
