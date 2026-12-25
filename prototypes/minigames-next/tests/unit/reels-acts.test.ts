// The tweens of «Барабаны» (games/reels/acts.ts) and the hit-stop. Review 2026-12-24: every stop brought killed tweens back to life (the ticket window opened
// over a win, two hints pulled the video's window), and the killed ones were kept for ever.
import gsap from "gsap";
import { describe, expect, it } from "vitest";
import { Acts } from "../../src/games/reels/acts";

/** GSAP's clock, stepped by hand */
const run = (s: number): void => {
  const tl = gsap.globalTimeline;
  for (let t = 0; t < s; t += 0.01) tl.time(tl.time() + 0.01);
};

describe("the reels' tweens", () => {
  it("a stop holds what runs, and it goes on after it", () => {
    const acts = new Acts();
    let n = 0;
    acts.call(0.1, () => n++);
    acts.hold(true);
    run(0.3);
    expect(n).toBe(0);
    acts.hold(false);
    run(0.3);
    expect(n).toBe(1);
  });
  it("what was killed before the stop, or during it, stays dead", () => {
    const acts = new Acts(), o = { x: 0 };
    let n = 0;
    const before = acts.call(0.1, () => n++), during = acts.call(0.1, () => n++), loop = acts.line({ repeat: -1 }).to(o, { x: 1, duration: 0.1, onUpdate: () => n++ });
    before.kill();
    loop.kill();
    acts.hold(true);
    during.kill();
    acts.hold(false);
    run(0.5);
    expect(n).toBe(0);
    expect(o.x).toBe(0);
  });
  it("the killed and the overwritten ones are let go", () => {
    const acts = new Acts(), o = { x: 0 };
    for (let i = 0; i < 300; i++) {
      acts.call(1, () => undefined).kill();
      acts.to(o, { x: i, duration: 1, overwrite: true });
    }
    expect(acts.size).toBeLessThan(140);
    acts.kill();
  });
  it("after the scene has gone nothing is made and nothing goes on", async () => {
    const acts = new Acts();
    let n = 0;
    acts.kill();
    void acts.wait(0.05).then(() => n++);
    acts.call(0.05, () => n++);
    acts.fromTo({ x: 0 }, { x: 0 }, { x: 1, duration: 0.05, onUpdate: () => n++ });
    run(0.3);
    await Promise.resolve();
    expect(n).toBe(0);
    expect(acts.size).toBe(0);
  });
});
