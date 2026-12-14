// THE FINGER ON THE WHEEL (old wheel/input.js, hints.js, hint.css, swipe.css), shared by the home's game mode and the
// secret room:
// - Grab: in the idle state a finger takes the rim and the wheel follows it; let go fast enough clockwise and the spin
//   starts from that speed (the prize is still the server's); too weak and it swings back onto the nearest sector.
// - SwipeHint: on touch screens, while the wheel waits untouched, a hand comes down on the upper right of the rim, drags
//   along it clockwise with a soft trail behind the finger, and lets go; it hides on the first touch.
// - PokeHint: with a mouse instead (Telegram on a computer), the poking hand presses the spin control while it waits.
// - TapHint: during the cruise, when nobody tapped for a while, «ТАПАЙ — РАЗГОНЯЙ!» and a hand poking a ring.
// - backArrow: the round gold arrow at the top of the game screens.
import gsap from "gsap";
import { Container, Graphics, MeshRope, Point, Sprite, type Texture } from "pixi.js";
import { ring as ringTex, swipeTrail } from "../../fx/textures";
import { fxLook } from "../../design/parts/fx";
import { onFrame } from "../../core/loop";
import { palette } from "../../design/tokens";
import { playLook } from "../../design/parts/play";
import { t as tr } from "../../services/i18n";
import { haptic } from "../../core/telegram";
import { Sticker } from "../../ui/pixi/sticker";
import { surge } from "../../ui/pixi/letters";
import { pic, pressable } from "../../ui/pixi/kit";
import { bakeParts } from "../../ui/pixi/painter";
import { K0, RO } from "./geometry";
import type { WheelState } from "./view";

const P = playLook;
const D2R = Math.PI / 180;
const now = (): number => performance.now();
export const TOUCH = typeof matchMedia === "function" && (matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);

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

/** Where the wheel is on the screen: its centre, its rim radius (screen px) and the stage scale. */
export interface WheelAt { x: number; y: number; r: number; s: number }

export class Grab {
  private g: { a: number; th: number; sum: number; hist: [number, number][] } | null = null;
  private coast: { v: number; stop: () => void } | null = null;
  constructor(private S: WheelState, private step: () => number, private o: { can(): boolean; at(): WheelAt; onThrow(speed: number): void; onTouch(): void }) {}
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

/** The swipe hint, drawn inside the wheel's root (wheel units; the rim radius is RO). */
export class SwipeHint extends Container {
  private hand: ReturnType<typeof handParts>;
  private ring = new Sprite(ringTex());
  private pts = Array.from({ length: P.swipe.trail.points }, () => new Point());
  private rope = new MeshRope({ texture: swipeTrail(), points: this.pts });
  private trail = new Container({ label: "trail" });
  private p = { a: P.swipe.a0 as number, press: 0, tail: 0, glow: 0, ring: P.swipe.ring.from as number };
  private tl: gsap.core.Timeline;
  private idle = new Idle();
  /** `mouse`: shows with a mouse too (the room has no spin control: a drag of the rim is the only way to spin);
   *  `night`: the night room's wheel (its cuff, and its wider rim of radius `ro`) */
  constructor(private mouse = false, night = false, private ro: number = RO) {
    super({ label: "swipeHint" });
    this.hand = handParts(P.swipe.hand, night ? "nw_cuff" : "hd_cuff");
    const W = P.swipe;
    this.eventMode = "none";
    this.visible = false;
    this.alpha = 0;
    this.ring.anchor.set(0.5);
    this.ring.blendMode = "add";
    this.ring.tint = palette[W.ring.tint];
    // drawn over the glass, not added to it: added light vanished on the bright sectors
    this.trail.addChild(this.rope);
    this.addChild(this.trail, this.ring, this.hand.c);
    const T = W.tl, p = this.p;
    this.tl = gsap.timeline({ repeat: -1, repeatDelay: T.repeatDelay, paused: true })
      .set(p, { a: W.a0, press: 0, tail: 0, glow: 0 })
      .set(this.hand.c, { alpha: 0 })
      .set(this.ring, { alpha: 0 })
      .to(this.hand.c, { alpha: 1, ...T.handIn }, 0)
      .to(p, { press: 1, ...T.press }, T.pressAt)
      .fromTo(this.ring, { alpha: 1 }, { alpha: 0, duration: W.ring.duration, ease: T.handOut.ease }, W.ring.at)
      .fromTo(p, { ring: W.ring.from }, { ring: W.ring.to, duration: W.ring.duration, ease: T.handOut.ease }, W.ring.at)
      .to(p, { a: W.a1, ...T.move }, T.moveAt)
      .to(p, { tail: W.trail.tail, ...T.tail }, T.moveAt)
      .to(p, { glow: 1, ...T.glow }, T.moveAt)
      .to(p, { press: 0, ...T.lift }, T.liftAt)
      .to(this.hand.c, { alpha: 0, ...T.handOut }, T.outAt)
      .to(p, { tail: 0, glow: 0, ...T.fadeTail }, T.outAt);
  }
  /** a finger touched the screen: the hint goes and waits a while */
  seen(t: number): void {
    if (this.idle.seen(t)) this.fade(false);
  }
  /** every frame: `waiting` = the wheel is idle, untouched, the camera out (touch screens only) */
  update(t: number, waiting: boolean): void {
    if (!TOUCH && !this.mouse) return;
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
    const R = this.ro * W.radius, an = p.a * D2R, u = 1 / K0;
    const x = R * Math.cos(an), y = R * Math.sin(an);
    this.hand.c.position.set(x, y + H.lift * u * (1 - p.press));
    this.hand.c.rotation = (H.tilt + (p.a - W.a0) * H.tiltPerDeg) * D2R;
    this.hand.c.scale.set(u * (H.scale - H.pressScale * p.press));
    this.ring.position.set(x, y);
    this.ring.width = this.ring.height = W.ring.size * u * p.ring;
    // the comet: from the tail to the fingertip along the arc, `width` px thick on screen
    const span = W.a1 - W.a0, f = ((p.a - W.a0) / span) * 100, t0 = Math.max(0, f - p.tail);
    this.trail.visible = p.glow > 0 && f - t0 > 0;
    if (!this.trail.visible) return;
    const k = (W.trail.width * u) / fxLook.tex.swipeTrail.h, n = this.pts.length - 1;
    this.trail.scale.set(k);
    this.trail.alpha = W.trail.alpha * p.glow;
    this.pts.forEach((pt, i) => {
      const at = (W.a0 + (span * (t0 + ((f - t0) * i) / n)) / 100) * D2R;
      pt.set((R * Math.cos(at)) / k, (R * Math.sin(at)) / k);
    });
  }
  dispose(): void {
    this.tl.kill();
    gsap.killTweensOf(this);
  }
}

/**
 * The idle hint on a screen with a mouse (Telegram on a computer): the poking hand of the tap hint presses the spin
 * control while the wheel waits; it hides on a press and comes back after the same quiet time as the swipe hint.
 * The scene places it on the control (its fingertip presses the hint's (0, 0)).
 */
export class PokeHint extends Container {
  private hand = handParts(P.tap.hand);
  private rings = [new Sprite(ringTex()), new Sprite(ringTex())];
  private idle = new Idle();
  constructor() {
    super({ label: "pokeHint" });
    this.eventMode = "none";
    this.visible = false;
    this.alpha = 0;
    for (const r of this.rings) {
      r.anchor.set(0.5);
      r.blendMode = "add";
      r.tint = palette.gold2;
    }
    this.addChild(...this.rings, this.hand.c);
  }
  seen(t: number): void {
    if (this.idle.seen(t)) this.fade(false);
  }
  update(t: number, waiting: boolean): void {
    if (TOUCH) return;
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

/** The tap hint, in the 390-wide stage (the scene places it at stage 195, 400 and scales it with the stage). */
export class TapHint extends Container {
  private word: Sticker;
  private wordLoop: gsap.core.Timeline | null = null;
  private hand = handParts(P.tap.hand);
  private rings = [new Sprite(ringTex()), new Sprite(ringTex())];
  private shownNow = false;
  private lastTap = 0;
  private cruising = false;
  private turbo = false;
  constructor() {
    super({ label: "tapHint" });
    const T = P.tap, Pl = T.word.pill;
    this.eventMode = "none";
    this.visible = false;
    this.alpha = 0;
    const pill = new Graphics()
      .roundRect(-Pl.w / 2 - Pl.outer, -Pl.h / 2 - Pl.outer, Pl.w + Pl.outer * 2, Pl.h + Pl.outer * 2, Pl.r + Pl.outer).fill({ color: palette.orange8, alpha: Pl.outerAlpha })
      .roundRect(-Pl.w / 2, -Pl.h / 2, Pl.w, Pl.h, Pl.r).fill({ color: palette.violet11, alpha: Pl.alpha }).stroke({ color: palette.gold7, width: Pl.border });
    this.word = new Sticker({ text: tr("wheel.tapHint"), style: "hint", fit: T.word.fit, letters: true, hot: true });
    const w = new Container({ label: "tapWord" });
    w.addChild(pill, this.word);
    w.y = T.word.y;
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
  update(t: number, z: number): void {
    const T = P.tap;
    // it comes once nobody tapped for a while and stays until the wheel settles (old tick.js / settle())
    if (!this.shownNow && this.cruising && !this.turbo && z > T.zMin && t - this.lastTap > T.quiet) this.toggle(true);
    else if (this.shownNow && !this.cruising) this.toggle(false);
    if (!this.visible) return;
    pokeFrame(this.hand, this.rings, t);
  }
  private toggle(on: boolean): void {
    this.shownNow = on;
    if (on) {
      this.visible = true;
      this.wordLoop?.kill();
      this.wordLoop = surge(this.word);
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

let BK: Texture | null = null;
/** The round gold back arrow (old .back): mirrored for right-to-left by the caller (scale.x of its arrow). */
export function backArrow(onTap: () => void): Container & { arrow: Graphics } {
  const B = P.back;
  const c = new Container({ label: "back" }) as Container & { arrow: Graphics };
  // baked with the drop shadow of the old .bk (ds --sh-drop-md: 0 3px 3px ink-5 / .5)
  BK ??= bakeParts({ bk: ["bt_on", B.size] }).bk.tex;
  const bk = new Sprite(BK);
  bk.anchor.set(0.5);
  const arrow = new Graphics().moveTo(B.arrowX, -B.arrowY).lineTo(B.arrowTip, 0).lineTo(B.arrowX, B.arrowY).stroke({ color: palette.orange8, width: B.arrowW, cap: "round", join: "round" });
  c.addChild(bk, arrow);
  c.arrow = arrow;
  pressable(c, onTap, { hit: { ...B.hit } });
  return c;
}
