// The frame pacing of core/loop.ts: how many of a screen's refreshes become frames.
import { describe, expect, it } from "vitest";
import { nextDue } from "../../src/core/loop";

/** Frames drawn in one second of a screen refreshing at `hz` (with a little jitter), paced at `fps`. */
function frames(hz: number, fps: number, jitter = 0.4): number {
  const screen = 1000 / hz, gap = 1000 / fps;
  let due = 0, n = 0;
  for (let i = 0; i < hz * 3; i++) {
    const real = 1000 + i * screen + (i % 2 ? jitter : -jitter);
    const next = nextDue(real, due, screen, gap);
    if (next === null) continue;
    due = next;
    if (real >= 2000 && real < 3000) n++;
  }
  return n;
}

describe("frame pacing", () => {
  it("a 120 Hz screen draws 60 frames a second, not 120", () => {
    const n = frames(120, 60);
    expect(n).toBeGreaterThanOrEqual(59);
    expect(n).toBeLessThanOrEqual(61);
  });
  it("a 90 Hz screen averages about 60", () => {
    const n = frames(90, 60);
    expect(n).toBeGreaterThanOrEqual(55);
    expect(n).toBeLessThanOrEqual(62);
  });
  it("a 60 Hz screen loses no frame to jitter", () => expect(frames(60, 60, 1.5)).toBeGreaterThanOrEqual(59));
  it("at rest pace a 60 Hz screen draws 30, a 120 Hz one 30 too", () => {
    expect(frames(60, 30)).toBeGreaterThanOrEqual(29);
    expect(frames(60, 30)).toBeLessThanOrEqual(31);
    expect(frames(120, 30)).toBeGreaterThanOrEqual(29);
    expect(frames(120, 30)).toBeLessThanOrEqual(31);
  });
  it("a long pause starts the count over instead of a burst of frames", () => {
    const due = nextDue(5000, 1000, 16.7, 16.7);
    expect(due).toBeCloseTo(5016.7, 1);
  });
});
