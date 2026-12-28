// The moves of the three chests' page (sale.ts): it comes in, a chest bursts open, the
// ribbon's word turns to the outcome. Look: design/parts/trio.ts.
import gsap from "gsap";
import type { Container, Sprite } from "pixi.js";
import { trioLook } from "../../design/parts/trio";
import { ease, time } from "../../design/tokens";
import { studio } from "../../design/parts/studio";
import { accent, cue, musicUnder } from "../../core/sound";
import { haptic } from "../../core/telegram";
import { fountain, sparks, type Emitter } from "../../fx/particles";
import type { Sticker } from "../../ui/pixi/sticker";
import { turnUp } from "./passage";
import type { Chest } from "./trioParts";

/** A title node on the sign (either a waving Ribbon or the integrated arched SignTitle). */
export interface TitleNode extends Container { title: Sticker; setText(text: string, short?: string): void }

const L = trioLook.layout, M = trioLook.motion, O = M.open, X = M.burst;

/** the largest scale of a chest whose open heap still keeps inside a screen `W` wide at its place `x` */
export const fitsOpen = (c: Chest, x: number, W: number): number => ((W / 2 - L.side - Math.abs(x - W / 2)) * 2) / (c.size * L.chest.wK * O.openW);

/** chest `c` opens at `at` on `tl`: it stops swaying (`still`), grows to `grow`, frets, the lock flies off, it bursts; `nth`: of several
 *  that open one after another */
export function burstOpen(c: Chest, nth: number, at: number, tl: gsap.core.Timeline, grow: number, fx: Emitter, still: () => void): void {
  const Sn = O.sound;
  tl.add(() => {
    still();
    if (!nth) musicUnder("still");
    c.rig.s.tense = true;
    accent("wood");
    haptic("press");
  }, at);
  tl.to(c.rig, { y: 0, rotation: 0, duration: time.medium1 }, at);
  tl.to(c.slot.scale, { x: grow, y: grow, duration: O.tense, ease: ease.out }, at);
  tl.to(c.rig.s, { lock: 1, duration: O.lock, ease: ease.out }, at + O.tense);
  const burst = at + O.tense + O.lock;
  cue(tl, "stamp", at + O.tense, Sn.lock);
  cue(tl, "hinge", at + O.tense, nth ? studio.chest.next : studio.chest.hinge, studio.chest.speed);
  cue(tl, "chest", burst, nth ? Sn.next : Sn.first, 1 + nth * Sn.higher);
  tl.add(() => {
    musicUnder("show");
    musicUnder("room", Sn.rises);
    c.rig.s.tense = false;
    c.rig.s.open = true;
    c.rig.s.born = 0;
    haptic("big");
    sparks(fx, c.slot.x, c.slot.y, X.sparks, X.sparksK);
    fountain(fx, c.slot.x, c.slot.y, X.fountain, X.fountainK);
  }, burst);
  const lk = c.light.scale.x;
  tl.fromTo(c.light, { alpha: X.flash }, { alpha: L.chest.light.alpha, duration: time.xlong2, ease: ease.out }, burst);
  tl.fromTo(c.light.scale, { x: lk * X.flashK, y: lk * X.flashK }, { x: lk, y: lk, duration: time.xlong2, ease: ease.out }, burst);
}

/** the title (at scale `k`) names the outcome: its word shrinks away, the new one pops in, the title swells once */
export function retitle(title: TitleNode, [text, short]: readonly [text: string, short?: string], tl: gsap.core.Timeline, k: number): void {
  const R = M.retitle;
  tl.to(title.title.scale, { x: 0, y: 0, duration: R.out, ease: ease.in }, R.at);
  tl.add(() => title.setText(text, short), R.at + R.out);
  tl.fromTo(title.title.scale, { x: 0, y: 0 }, { ...M.unit, duration: R.pop, ease: ease.popStrong, immediateRender: false }, R.at + R.out);
  tl.fromTo(title.scale, { x: k, y: k }, { x: k * O.grow, y: k * O.grow, duration: R.pop / 2, yoyo: true, repeat: 1, immediateRender: false }, R.at + R.out);
}

/** what comes in, in this order: the rays, the title (at scale `rk`), the chests, the bar */
export interface Entering { rays: Sprite; title: TitleNode; row: Chest[]; bar: Container; rk: number }

/** The screen comes in; each chest then sways, pushed into `sways` in the order 0, 2, 1 (`swayOf`). `run` keeps what it
 *  starts in the screen's gsap context. `falls`: when each chest is there, if something else brings it (passage.ts). */
export function enter(e: Entering, run: (fn: () => void) => void, sways: gsap.core.Tween[], falls?: readonly number[]): gsap.core.Timeline {
  const tl = gsap.timeline();
  tl.to(e.rays, { alpha: L.rays.shown, duration: time.long3 }, 0);
  tl.from(e.title.scale, { x: e.rk * M.chestIn.from, y: e.rk * M.chestIn.from, duration: time.long2, ease: ease.popStrong }, M.at.ribbon);
  [0, 2, 1].forEach((i, n) => {
    const c = e.row[i], at = falls ? falls[i] : M.at.chests + n * M.at.stagger;
    if (falls) turnUp(tl, c, at);
    else {
      tl.from(c.slot, { y: c.slot.y + M.chestIn.dy, alpha: 0, duration: time.long1, ease: ease.pop }, at);
      tl.from(c.slot.scale, { x: M.chestIn.from, y: M.chestIn.from, duration: time.long2, ease: ease.spring }, at);
    }
    tl.add(() => run(() => void sways.push(gsap.to(c.rig, { y: -M.bob.dy, rotation: M.bob.tilt, duration: M.bob.t, ease: ease.wave, yoyo: true, repeat: -1, delay: n * M.bob.lag }))), at);
  });
  tl.fromTo(e.bar, { alpha: 0, y: M.buttonRise }, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop, immediateRender: false }, M.at.buttons);
  return tl;
}

/** chest i's sway of `enter` (undefined until it has started) */
export const swayOf = (sways: gsap.core.Tween[], i: number): gsap.core.Tween | undefined => sways[[0, 2, 1].indexOf(i)];
