// The scene's moves that play once (a press, a pop, a window's way in): every GSAP tween of «Барабаны» is made here, so leaving the
// scene ends them all at once. What moves in every frame (the reels, the numbers, the lights) is not a tween: it is a function of time.
import gsap from "gsap";

const KEEP = 64; // not-look: how many tweens are kept before the finished ones are let go

export class Acts {
  private live: gsap.core.Animation[] = [];
  private add<T extends gsap.core.Animation>(a: T): T {
    if (this.live.length > KEEP) this.live = this.live.filter((x) => x.totalProgress() < 1);
    this.live.push(a);
    return a;
  }
  to(target: gsap.TweenTarget, vars: gsap.TweenVars): gsap.core.Tween {
    return this.add(gsap.to(target, vars));
  }
  fromTo(target: gsap.TweenTarget, from: gsap.TweenVars, to: gsap.TweenVars): gsap.core.Tween {
    return this.add(gsap.fromTo(target, from, to));
  }
  line(vars?: gsap.TimelineVars): gsap.core.Timeline {
    return this.add(gsap.timeline(vars));
  }
  call(s: number, fn: () => void): gsap.core.Tween {
    return this.add(gsap.delayedCall(s, fn));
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
    if (on) this.stopped = this.live.filter((a) => !a.paused() && a.totalProgress() < 1);
    for (const a of this.stopped) a.paused(on);
    if (!on) this.stopped = [];
  }
  private held = false;
  private stopped: gsap.core.Animation[] = [];
  kill(): void {
    for (const a of this.live) a.kill();
    this.live = [];
  }
}
