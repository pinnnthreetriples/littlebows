// The scene's moves that play once (a press, a pop, a window's way in): every GSAP tween of «Барабаны» is made here, so leaving the
// scene ends them all at once. What moves in every frame (the reels, the numbers, the lights) is not a tween: it is a function of time.
import gsap from "gsap";

const KEEP = 64; // not-look: how many tweens are kept before the finished ones are let go

export class Acts {
  private live: gsap.core.Animation[] = [];
  /** how many it still holds */
  get size(): number {
    return this.live.length;
  }
  /** the scene has gone: nothing is made any more, and what waits never goes on */
  private dead = false;
  /** a killed or overwritten one has no clock over it (`parent`) and never comes to its end */
  private static runs(a: gsap.core.Animation): boolean {
    return !!a.parent && a.totalProgress() < 1;
  }
  private add<T extends gsap.core.Animation>(a: T): T {
    if (this.live.length > KEEP) this.live = this.live.filter(Acts.runs);
    this.live.push(a);
    return a;
  }
  /** what is asked for after the scene has gone: its targets are destroyed, nothing touches them */
  private none(): gsap.core.Tween {
    return gsap.delayedCall(1, () => undefined).kill(); // not-look: it is dead before it is born
  }
  to(target: gsap.TweenTarget, vars: gsap.TweenVars): gsap.core.Tween {
    return this.dead ? this.none() : this.add(gsap.to(target, vars));
  }
  fromTo(target: gsap.TweenTarget, from: gsap.TweenVars, to: gsap.TweenVars): gsap.core.Tween {
    return this.dead ? this.none() : this.add(gsap.fromTo(target, from, to));
  }
  line(vars?: gsap.TimelineVars): gsap.core.Timeline {
    return this.dead ? gsap.timeline(vars).kill() : this.add(gsap.timeline(vars));
  }
  call(s: number, fn: () => void): gsap.core.Tween {
    return this.dead ? this.none() : this.add(gsap.delayedCall(s, fn));
  }
  /** Resolves after `s` seconds; never, if the scene was left before. */
  wait(s: number): Promise<void> {
    return new Promise((done) => void this.call(s, done));
  }
  /** Resolves when the animation has ended; never, if the scene was left before. */
  end(a: gsap.core.Animation): Promise<void> {
    return new Promise((done) => void a.eventCallback("onComplete", done));
  }
  /** The clocks stand for a moment, or go on: only what ran stands, and only that goes on. */
  hold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    if (on) this.stopped = this.live.filter((a) => !a.paused() && Acts.runs(a));
    // `paused` puts even a killed one back on its clock: what was killed meanwhile is left alone
    for (const a of this.stopped) if (a.parent) a.paused(on);
    if (!on) this.stopped = [];
  }
  private held = false;
  private stopped: gsap.core.Animation[] = [];
  kill(): void {
    this.dead = true;
    for (const a of this.live) a.kill();
    this.live = this.stopped = [];
  }
}
