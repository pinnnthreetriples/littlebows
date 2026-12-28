// When the reels of «Барабаны» stop and whose a tap is (games/reels/stops.ts, drumming.ts). Round 3 of the review: no tap shortened a spin, and one tap late in
// a spin made the ruby dead for .8 s, longer with every next one.
import { describe, expect, it } from "vitest";
import { reelsLook } from "../../src/design/parts/reels";
import { Drumming } from "../../src/games/reels/drumming";
import { pairDelay, Stops } from "../../src/games/reels/stops";

const W = reelsLook.wind, B = W.beats, G = W.guard, PLAIN = 1, all = (s: Stops, brake: number): number[] => [0, 1, 2, 3].map((i) => s.at(i, brake));
const made = (x = PLAIN, tense = 0): Stops => {
  const s = new Stops();
  s.start(W.gap, true);
  s.beat(W.gap, true, x);
  s.wait(tense);
  return s;
};
/** when the reel `i` strikes, s after the first */
const at = (i: number): number => B.at[i] * W.gap;
const near = (a: number[], b: number[]): void => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 4));

describe("the stops of the reels", () => {
  it("a pair adds no delay in turbo, and leaves the last reel's own wait intact", () => {
    for (const hit of [false, true]) {
      const s = made(), last = hit ? W.tense.quick : 0;
      s.wait(last, pairDelay(true, !hit, hit));
      near(all(s, 1), all(made(PLAIN, last), 1));
      s.wait(last, pairDelay(false, !hit, hit));
      const extra = hit ? W.tense.pairHit : W.tense.pair;
      near(all(s, 1), [1, 1 + at(1), 1 + at(2) + extra, 1 + at(3) + extra + last]);
      s.slam(1);
      s.struck(1);
      expect(s.midTense).toBe(0);
    }
  });
  it("one after another, now and then two as one or the last one late", () => {
    near(all(made(), 1), [1, 1 + at(1), 1 + at(2), 1 + at(3)]);
    // each one is waited for longer than the one before, and the whole of it is no longer than an even beat
    expect(at(1)).toBeLessThan(at(2) - at(1));
    expect(at(2) - at(1)).toBeLessThan(at(3) - at(2));
    expect(at(3)).toBeCloseTo(3 * W.gap, 4);
    near(all(made(B.pair / 2), 1), [1, 1, 1 + at(2) - at(1), 1 + at(3) - at(1)]);
    near(all(made(B.pair + B.late / 2), 1), [1, 1 + at(1), 1 + at(2), 1 + at(3) + B.lateS]);
  });
  it("a wait takes the place of the late last one", () => {
    const s = made(B.pair + B.late / 2, W.tense.s);
    expect(s.lags).toBe(false);
    expect(s.at(3, 1)).toBeCloseTo(1 + 3 * W.gap + W.tense.s, 4);
  });
  it("a tap before the first blow throws the rest down with it, not the first", () => {
    const s = made();
    expect(s.slam(0.9)).toBe(false);
    expect(s.at(0, 1)).toBe(1);
    expect(s.struck(1.2)).toBe(true);
    near(all(s, 1).slice(1), [1.2, 1.2 + W.slam.gap, 1.2 + 2 * W.slam.gap]);
  });
  it("a tap between two blows throws down only those that run; the last of them strikes for all", () => {
    const s = made();
    s.struck(1.2);
    s.struck(1.4);
    expect(s.slam(1.5)).toBe(true);
    expect(s.slam(1.55)).toBe(false);
    near(all(s, 1).slice(2), [1.5, 1.5 + W.slam.gap]);
    expect([0, 1, 2, 3].map((i) => s.common(i))).toEqual([null, null, false, true]);
  });
  it("it never puts a stop off", () => {
    const s = made();
    s.struck(1.2);
    s.struck(1.6);
    s.struck(2);
    s.slam(2.3);
    expect(s.at(3, 1)).toBeCloseTo(1 + 3 * W.gap, 4);
  });
  it("three alike: the wait is cut, but there is one, and its reel strikes for itself", () => {
    const s = made(PLAIN, W.tense.s);
    s.struck(1.2);
    s.slam(1.3);
    expect(s.at(3, 1)).toBeCloseTo(1.3 + 2 * W.slam.gap + W.tense.quick, 4);
    expect([1, 2, 3].map((i) => s.common(i))).toEqual([false, true, null]);
    const t = made(PLAIN, W.tense.s);
    for (const at of [1.2, 1.6, 2]) t.struck(at);
    t.slam(2.4);
    expect(t.at(3, 1)).toBeCloseTo(2.4 + W.slam.wait, 4);
  });
  it("nothing is left of it in the next spin", () => {
    const s = made();
    s.struck(1.2);
    s.slam(1.3);
    s.start(W.gap, false);
    near(all(s, 1), [1, 1 + at(1), 1 + at(2), 1 + at(3)]);
    expect(s.common(3)).toBeNull();
  });
});

describe("a finger that drums", () => {
  /** taps every `gap` s while the reels run (each of the first `wound` winds), then on; how long after they stand its first press counts */
  const dead = (gap: number, wound: number, from = 0): number => {
    const d = new Drumming(), stand = 3;
    let taps = 0;
    for (let t = from; ; t += gap) {
      if (t >= stand) d.rest(stand);
      d.touch(t, taps, t < stand);
      if (t >= stand && !d.slip) return t - stand;
      if (t < stand && taps < wound) {
        taps++;
        d.wound(t);
      }
    }
  };
  it("a press that has wound nothing is never dead", () => {
    for (const gap of [0.2, 0.25, 0.3, 0.4]) expect(dead(gap, 0, 2.6)).toBeLessThanOrEqual(gap);
    expect(dead(0.2, 2)).toBeLessThanOrEqual(0.2);
  });
  it("one that drums on is let in soon, however long it drums", () => {
    for (const gap of [0.1, 0.143, 0.2, 0.3]) expect(dead(gap, 99)).toBeLessThanOrEqual(G.over + gap);
  });
  it("its overflow buys nothing", () => {
    const d = new Drumming();
    for (let i = 0; i < 6; i++) {
      d.touch(i / 7, i, true);
      d.wound(i / 7);
    }
    d.rest(0.8);
    d.touch(6 / 7, 6, false);
    expect(d.slip).toBe(true);
    // a pause: the next one is meant
    d.touch(6 / 7 + G.again + 0.01, 6, false);
    expect(d.slip).toBe(false);
  });
});
