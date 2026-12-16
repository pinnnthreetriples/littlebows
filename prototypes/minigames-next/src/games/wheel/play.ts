// THE FINGER ON THE WHEEL (old wheel/input.js, hints.js, hint.css, swipe.css), shared by the home's game mode and the
// secret room:
// - Grab: in the idle state a finger takes the rim and the wheel follows it; let go fast enough clockwise and the spin
//   starts from that speed (the prize is still the server's); too weak and it swings back onto the nearest sector.
// - SwipeHint: while the wheel waits untouched, a hand comes down on the cells of the upper left, drags along an arc
//   through the middle of the cells to the upper right with a white see-through line behind the finger (trailLine.ts), and lets go; it
//   hides on the first touch, and the trail then follows the real finger (FingerTrail). With a mouse too: the rim
//   is thrown by a drag there as well (owner 2026-12-14: the hand shows the swipe, never a press of «КРУТИТЬ»).
// - TapHint: during the cruise, when nobody tapped for a while, «ТАПАЙ — РАЗГОНЯЙ!» and a hand poking a ring.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { ring as ringTex } from "../../fx/textures";
import { navBusy, top } from "../../core/nav";
import { onFrame } from "../../core/loop";
import { palette } from "../../design/tokens";
import { playLook } from "../../design/parts/play";
import { t as tr } from "../../services/i18n";
import { haptic } from "../../core/telegram";
import { Sticker } from "../../ui/pixi/sticker";
import { shine } from "../../ui/pixi/letters";
import { capsule } from "../../ui/pixi/frames";
import { pic } from "../../ui/pixi/kit";
import { K0, RS } from "./geometry";
import { TrailLine, type FingerTrail } from "./trailLine";
import type { WheelState } from "./view";

const P = playLook;
const D2R = Math.PI / 180;
const now = (): number => performance.now();

/** Something is open over the scene (a sheet, the chest, the win window, a scene change under way) apart from the overlays
 *  `own` of the scene itself: no hint shows over it. */
export function overlayOpen(own: readonly string[] = []): boolean {
  const t = top();
  return navBusy() || (!!t && t.kind !== "scene" && !own.includes(t.id));
}

/** When the idle hint may show (old swipeLoop): first after a quiet while, again a while after a touch or after it hid. */
class Idle {
  private quiet: number = P.swipe.firstQuiet;
  shownNow = false;
  /** a finger or the mouse pressed: the hint goes and waits a while */
  seen(t: number): boolean {
    this.quiet = t + P.swipe.afterTouch;
    const was = this.shownNow;
    this.shownNow = false;
    return was;
  }
  /** true / false when the hint should turn on / off now, null when nothing changes */
  want(t: number, waiting: boolean): boolean | null {
    const w = waiting && t > this.quiet;
    if (w === this.shownNow) return null;
    this.shownNow = w;
    if (!w) this.quiet = Math.max(this.quiet, t + P.swipe.afterHide);
    return w;
  }
}

/** Where the wheel is on the screen: its centre, its rim radius (screen px), the stage scale and the wheel's own scale
 *  (screen px per wheel unit: the finger's trail lies right under the finger, in wheel units). */
export interface WheelAt { x: number; y: number; r: number; s: number; u: number }

export class Grab {
  private g: { a: number; th: number; sum: number; hist: [number, number][] } | null = null;
  private coast: { v: number; stop: () => void } | null = null;
  constructor(private S: WheelState, private step: () => number, private o: { can(): boolean; at(): WheelAt; onThrow(speed: number): void; onTouch(): void; trail?: FingerTrail }) {}
  get held(): boolean {
    return !!this.g;
  }
  /** (x, y) of the screen is on the wheel (rim to hub) */
  over(x: number, y: number): boolean {
    const c = this.o.at();
    return Math.hypot(x - c.x, y - c.y) <= c.r + P.grab.rimSlack * c.s;
  }
  /** a finger came down at (x, y) of the screen: true when it took the wheel */
  down(x: number, y: number): boolean {
    this.o.onTouch();
    const c = this.o.at();
    const rr = Math.hypot(x - c.x, y - c.y);
    if (!this.o.can() || rr > c.r + P.grab.rimSlack * c.s || rr < P.grab.hubMin * c.s) return false;
    gsap.killTweensOf(this.S, "theta");
    this.g = { a: Math.atan2(y - c.y, x - c.x), th: this.S.theta, sum: 0, hist: [[now(), 0]] };
    this.o.trail?.begin(this.g.a, rr / c.u, now());
    return true;
  }
  move(x: number, y: number): void {
    const g = this.g;
    if (!g) return;
    const c = this.o.at();
    const a = Math.atan2(y - c.y, x - c.x);
    let d = a - g.a;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    g.a = a;
    g.sum += d;
    this.S.theta = g.th + g.sum;
    this.o.trail?.move(a, Math.hypot(x - c.x, y - c.y) / c.u, now());
    g.hist.push([now(), g.sum]);
    if (g.hist.length > P.grab.samples) g.hist.shift();
  }
  up(): void {
    const g = this.g;
    if (!g) return;
    this.g = null;
    const t = now();
    const from = g.hist.find((p) => t - p[0] < P.grab.window) ?? g.hist[g.hist.length - 1];
    const dt = Math.max(P.grab.minDt, (t - from[0]) / 1000);
    const v = (g.sum - from[1]) / dt;
    this.o.trail?.release(t, Math.sign(v));
    if (this.o.can() && (v > P.grab.fast || (g.sum > P.grab.turn && v > P.grab.slow))) {
      haptic("press");
      const speed = Math.min(P.grab.max, Math.max(P.grab.min, v));
      this.glide(speed);
      this.o.onThrow(speed);
    } else this.settle();
  }
  /** the thrown wheel turns on by itself until the spin takes it (no freeze while the server answers) */
  private glide(speed: number): void {
    const c = { v: speed, stop: () => {} };
    const tw = gsap.to(c, { v: speed * P.grab.coast.keep, duration: P.grab.coast.time, ease: P.grab.coast.ease });
    const off = onFrame((dt) => (this.S.theta += (c.v * dt) / 1000));
    c.stop = () => {
      tw.kill();
      off();
    };
    this.coast = c;
  }
  /** the spin takes the wheel: the glide ends; its speed now (0 when nothing glides) */
  release(): number {
    const c = this.coast;
    if (!c) return 0;
    this.coast = null;
    c.stop();
    return c.v;
  }
  /** the browser took the finger away (pointercancel): the wheel goes back as after a weak drag, nothing is thrown */
  cancel(): void {
    if (!this.g) return;
    this.g = null;
    this.o.trail?.cancel(now());
    this.settle();
  }
  /** back onto the nearest sector (a weak drag, or a throw the server refused) */
  settle(): void {
    const st = this.step();
    gsap.to(this.S, { theta: Math.round(this.S.theta / st) * st, ...P.grab.back });
  }
}

/** A hand in parts (old .hd: the hand and its cuff), pivoted on its fingertip. */
function handParts(H: { w: number; cuffX: number; cuffY: number; cuffW: number; tipX: number; tipY: number }, cuff: "hd_cuff" | "nw_cuff" = "hd_cuff"): { c: Container; hn: Sprite; cf: Sprite } {
  const c = new Container({ label: "hand" });
  const hn = pic("hd_hand", H.w, 0, 0);
  const cf = pic(cuff, H.cuffW, 0, 0);
  cf.position.set(H.cuffX, H.cuffY);
  c.addChild(hn, cf);
  c.pivot.set(H.tipX, H.tipY);
  return { c, hn, cf };
}

/** The swipe hint, drawn inside the wheel's root (wheel units; the hand goes along an arc through the middle of the cells). */
export class SwipeHint extends Container {
  private hand: ReturnType<typeof handParts>;
  private ring = new Sprite(ringTex());
  /** the white line the hand draws over the cells and leaves fading behind it */
  private trail = new TrailLine(RS * P.swipe.r);
  private p = { a: P.swipe.a0 as number, press: 0, tail: 0, line: 0, ring: P.swipe.ring.from as number };
  private tl: gsap.core.Timeline;
  private idle = new Idle();
  constructor() {
    super({ label: "swipeHint" });
    this.hand = handParts(P.swipe.hand);
    const W = P.swipe;
    this.eventMode = "none";
    this.visible = false;
    this.alpha = 0;
    this.ring.anchor.set(0.5);
    this.ring.blendMode = "add";
    this.ring.tint = palette[W.ring.tint];
    this.addChild(this.trail, this.ring, this.hand.c);
    const T = W.tl, p = this.p;
    this.tl = gsap.timeline({ repeat: -1, repeatDelay: T.repeatDelay, paused: true })
      .set(p, { a: W.a0, press: 0, tail: 0, line: 0 })
      .set(this.hand.c, { alpha: 0 })
      .set(this.ring, { alpha: 0 })
      .to(this.hand.c, { alpha: 1, ...T.handIn }, 0)
      .to(p, { press: 1, ...T.press }, T.pressAt)
      .fromTo(this.ring, { alpha: 1 }, { alpha: 0, duration: W.ring.duration, ease: T.handOut.ease }, W.ring.at)
      .fromTo(p, { ring: W.ring.from }, { ring: W.ring.to, duration: W.ring.duration, ease: T.handOut.ease }, W.ring.at)
      .to(p, { a: W.a1, ...T.move }, T.moveAt)
      .to(p, { tail: W.trail.tail, ...T.tail }, T.moveAt)
      .to(p, { line: 1, ...T.lineIn }, T.moveAt)
      .to(p, { press: 0, ...T.lift }, T.liftAt)
      .to(this.hand.c, { alpha: 0, ...T.handOut }, T.outAt)
      .to(p, { tail: 0, line: 0, ...T.fadeTail }, T.outAt);
  }
  /** a finger touched the screen: the hint goes and waits a while */
  seen(t: number): void {
    if (this.idle.seen(t)) this.fade(false);
  }
  /** something opened over the scene (the chest, the win window, a sheet, a scene change): the hint is gone at once */
  hold(t: number): void {
    if (!this.visible) return;
    this.idle.seen(t);
    gsap.killTweensOf(this);
    this.alpha = 0;
    this.visible = false;
    this.tl.pause();
  }
  /** every frame: `waiting` = the wheel is idle, untouched, the camera out */
  update(t: number, waiting: boolean): void {
    const w = this.idle.want(t, waiting);
    if (w !== null) this.fade(w);
    if (this.visible) this.put();
  }
  private fade(on: boolean): void {
    if (on) {
      this.visible = true;
      this.tl.restart();
    }
    gsap.to(this, { alpha: on ? 1 : 0, duration: P.swipe.fade, overwrite: true, onComplete: () => {
      if (!this.idle.shownNow) {
        this.visible = false;
        this.tl.pause();
      }
    } });
  }
  private put(): void {
    const W = P.swipe, H = W.hand, p = this.p;
    const an = p.a * D2R, u = 1 / K0, R = RS * W.r, x = R * Math.cos(an), y = R * Math.sin(an);
    this.hand.c.position.set(x, y + H.lift * u * (1 - p.press));
    this.hand.c.rotation = (H.tilt + (p.a - W.a0) * H.tiltPerDeg) * D2R;
    this.hand.c.scale.set(u * (H.scale - H.pressScale * p.press));
    this.ring.position.set(x, y);
    this.ring.width = this.ring.height = W.ring.size * u * p.ring;
    // the arc: from the tail (`tail` % of the path behind the fingertip) to the fingertip, over the cells
    const span = W.a1 - W.a0, f = ((p.a - W.a0) / span) * 100, t0 = Math.max(0, f - p.tail);
    this.trail.set([(W.a0 + (span * t0) / 100) * D2R, an], p.line);
  }
  dispose(): void {
    this.tl.kill();
    gsap.killTweensOf(this);
    this.trail.destroy({ children: true, context: true });
  }
}

/** One frame of the poking hand (old .tap .hd keyframes): it presses the point (0, 0) every period, two rings ripple out. */
function pokeFrame(h: { c: Container; hn: Sprite; cf: Sprite }, rings: Sprite[], t: number): void {
  const T = P.tap;
  // the poke: rest → press at 45 % → rest
  const k = (t % T.poke.period) / T.poke.period;
  const u = k < T.poke.pressAt ? k / T.poke.pressAt : (1 - k) / (1 - T.poke.pressAt);
  const e = 0.5 - 0.5 * Math.cos(u * Math.PI);
  h.c.position.set(T.poke.restX * (1 - e), T.poke.restY * (1 - e));
  h.c.rotation = (T.poke.tilt + T.poke.restRot + (T.poke.pressRot - T.poke.restRot) * e) * D2R;
  const pk = 1 + (T.poke.pressScale - 1) * e;
  h.c.scale.set(pk);
  // the hand squashes, the cuff waves
  const Q = T.squash;
  const sq = k < Q.at1 ? k / Q.at1 : k < Q.at2 ? 1 + (k - Q.at1) / (Q.at2 - Q.at1) : 2 + (k - Q.at2) / (1 - Q.at2);
  const sx = sq < 1 ? 1 + (Q.sx1 - 1) * sq : sq < 2 ? Q.sx1 + (Q.sx2 - Q.sx1) * (sq - 1) : Q.sx2 + (1 - Q.sx2) * (sq - 2);
  const sy = sq < 1 ? 1 + (Q.sy1 - 1) * sq : sq < 2 ? Q.sy1 + (Q.sy2 - Q.sy1) * (sq - 1) : Q.sy2 + (1 - Q.sy2) * (sq - 2);
  const hw = h.hn.texture.width, hh = h.hn.texture.height;
  h.hn.scale.set((T.hand.w / hw) * sx, (T.hand.w / hw) * sy);
  h.hn.y = (T.hand.w * hh / hw) * (1 - sy);
  const cw = T.cuff, cu = k < cw.at ? k / cw.at : (1 - k) / (1 - cw.at);
  const ce = 0.5 - 0.5 * Math.cos(cu * Math.PI);
  h.cf.rotation = (cw.rotA + (cw.rotB - cw.rotA) * ce) * D2R;
  h.cf.y = T.hand.cuffY - cw.liftB * ce;
  // the rings ripple out from the fingertip
  rings.forEach((r, i) => {
    const R = T.rings;
    const q = (((t - i * R.lag) % T.poke.period) + T.poke.period) % T.poke.period / T.poke.period;
    r.width = r.height = R.size * (R.from + (R.to - R.from) * (1 - (1 - q) * (1 - q)));
    r.alpha = q < R.peakAt ? q / R.peakAt : (1 - q) / (1 - R.peakAt);
  });
}

/** The hub hint (the secret room, where the stone in the centre is the button): the hand pokes the hub, two rings ripple
 *  from it. Drawn inside the wheel's root at its centre (one stage px = 1 / K0 wheel units); it comes after a quiet while
 *  and goes at a touch, as the swipe hint does. */
export class HubHint extends Container {
  private hand = handParts(P.tap.hand, "nw_cuff");
  private rings = [new Sprite(ringTex()), new Sprite(ringTex())];
  private idle = new Idle();
  constructor() {
    super({ label: "hubHint" });
    this.eventMode = "none";
    this.visible = false;
    this.alpha = 0;
    const u = 1 / K0;
    this.scale.set(u);
    for (const r of this.rings) {
      r.anchor.set(0.5);
      r.blendMode = "add";
      r.tint = palette.gold2;
    }
    this.addChild(...this.rings, this.hand.c);
  }
  /** a finger touched the screen: the hint goes and waits a while */
  seen(t: number): void {
    if (this.idle.seen(t)) this.fade(false);
  }
  /** something opened over the scene (a sheet, the win window, a scene change): the hint is gone at once */
  hold(t: number): void {
    if (!this.visible) return;
    this.idle.seen(t);
    gsap.killTweensOf(this);
    this.alpha = 0;
    this.visible = false;
  }
  /** every frame: `waiting` = the wheel is idle, untouched, the camera out */
  update(t: number, waiting: boolean): void {
    const w = this.idle.want(t, waiting);
    if (w !== null) this.fade(w);
    if (this.visible) pokeFrame(this.hand, this.rings, t);
  }
  private fade(on: boolean): void {
    if (on) this.visible = true;
    gsap.to(this, { alpha: on ? 1 : 0, duration: P.swipe.fade, overwrite: true, onComplete: () => {
      if (!this.idle.shownNow) this.visible = false;
    } });
  }
  dispose(): void {
    gsap.killTweensOf(this);
  }
}

/** The tap hint, in the 390-wide stage (the scene places it at stage 195, 400 and scales it with the stage). */
export class TapHint extends Container {
  private word: Sticker;
  /** the plate with the word: it beats with each poke of the hand */
  private plate = new Container({ label: "tapWord" });
  private wordLoop: gsap.core.Timeline | null = null;
  private hand = handParts(P.tap.hand);
  private rings = [new Sprite(ringTex()), new Sprite(ringTex())];
  private shownNow = false;
  private lastTap = 0;
  private cruising = false;
  private turbo = false;
  constructor() {
    super({ label: "tapHint" });
    const T = P.tap, Wd = T.word;
    this.eventMode = "none";
    this.visible = false;
    this.alpha = 0;
    // the word on the game's capsule plate (as the wallet's), the plate as wide as the word and its side room
    this.word = new Sticker({ text: tr("wheel.tapHint"), style: "hint", letters: true, hot: true });
    this.word.setFit(Wd.maxW - Wd.padX * 2);
    const pw = this.word.textWidth + Wd.padX * 2;
    const plate = capsule(pw, Wd.h);
    plate.position.set(-pw / 2, -Wd.h / 2);
    const w = this.plate;
    w.addChild(plate, this.word);
    w.y = Wd.y;
    for (const r of this.rings) {
      r.anchor.set(0.5);
      r.blendMode = "add";
      r.tint = palette.gold2;
    }
    this.addChild(w, ...this.rings, this.hand.c);
  }
  /** the spin's start: the quiet time counts from the press (old spin.js) */
  start(t: number): void {
    this.lastTap = t;
    this.turbo = false;
  }
  cruise(on: boolean): void {
    this.cruising = on;
  }
  /** a tap: the hint goes and may come back after a quiet while (old turbo.js) */
  tapped(t: number): void {
    this.lastTap = t;
    if (this.shownNow) this.toggle(false);
  }
  turboOn(): void {
    this.turbo = true;
    if (this.shownNow) this.toggle(false);
  }
  /** something opened over the scene (the chest, the win window, a sheet): the hint is gone at once */
  hold(): void {
    if (!this.visible) return;
    gsap.killTweensOf(this);
    this.shownNow = false;
    this.alpha = 0;
    this.visible = false;
    this.wordLoop?.kill();
    this.wordLoop = null;
  }
  update(t: number, z: number): void {
    const T = P.tap;
    // it comes once nobody tapped for a while and stays until the wheel settles (old tick.js / settle())
    if (!this.shownNow && this.cruising && !this.turbo && z > T.zMin && t - this.lastTap > T.quiet) this.toggle(true);
    else if (this.shownNow && !this.cruising) this.toggle(false);
    if (!this.visible) return;
    pokeFrame(this.hand, this.rings, t);
    // the plate beats when the hand presses in, in time with it
    const Wd = T.word, k = (t % T.poke.period) / T.poke.period;
    const u = k < T.poke.pressAt ? k / T.poke.pressAt : (1 - k) / (1 - T.poke.pressAt);
    const beat = 1 + Wd.beat * (0.5 - 0.5 * Math.cos(u * Math.PI));
    this.plate.scale.set(beat);
  }
  private toggle(on: boolean): void {
    this.shownNow = on;
    if (on) {
      this.visible = true;
      this.wordLoop?.kill();
      this.wordLoop = shine(this.word, { ...P.tap.word.shine });
    }
    gsap.to(this, { alpha: on ? 1 : 0, duration: P.tap.fade, overwrite: true, onComplete: () => {
      if (!this.shownNow) {
        this.visible = false;
        this.wordLoop?.kill();
        this.wordLoop = null;
      }
    } });
  }
  dispose(): void {
    this.wordLoop?.kill();
    gsap.killTweensOf(this);
  }
}
