import { describe, expect, it } from "vitest";
import {
  addClip,
  clipProblem,
  DEFAULT_LIMITS,
  defaultClips,
  formatSec,
  moveClip,
  removeClip,
  sanitizeClips,
  spliceNext,
  splitClip,
  totalDuration,
  trimClip,
} from "../../src/services/peekClips";

describe("peekClips", () => {
  it("builds 3 default clips for long videos and 1 for short videos", () => {
    expect(defaultClips(2.5)).toEqual([{ start: 0, end: 2.5 }]);
    const clips = defaultClips(40);
    expect(clips).toHaveLength(3);
    expect(totalDuration(clips)).toBeGreaterThan(2);
    expect(clipProblem(clips)).toBeNull();
  });

  it("trims, moves, adds, splits, and removes clips within bounds", () => {
    const base = [{ start: 2, end: 6 }];
    expect(trimClip(base, 0, "start", 1, 20)).toEqual([{ start: 1, end: 6 }]);
    expect(trimClip(base, 0, "end", 25, 20)).toEqual([{ start: 2, end: 20 }]);
    expect(trimClip(base, 0, "start", 5.95, 20)[0].start).toBe(5.8);
    expect(moveClip(base, 0, 18, 20)).toEqual([{ start: 16, end: 20 }]);

    const split = splitClip(base, 0, 4);
    expect(split?.clips).toEqual([{ start: 2, end: 4 }, { start: 4, end: 6 }]);
    expect(splitClip(base, 0, 2.05)).toBeNull();

    const added = addClip(split!.clips, 10, 20);
    expect(added?.clips).toHaveLength(3);
    expect(added?.clips[2]).toEqual({ start: 10, end: 12 });

    const removed = removeClip(added!.clips, 1);
    expect(removed?.clips).toHaveLength(2);
    expect(removeClip([{ start: 0, end: 2 }], 0)).toBeNull();
  });

  it("validates total duration limits and formats timestamps", () => {
    expect(clipProblem([{ start: 0, end: 0.3 }], DEFAULT_LIMITS)).toBe("short");
    expect(clipProblem([{ start: 0, end: 12.5 }], DEFAULT_LIMITS)).toBe("long");
    expect(clipProblem([{ start: 0, end: 12.0 }], DEFAULT_LIMITS)).toBeNull();
    expect(formatSec(0)).toBe("0:00.0");
    expect(formatSec(65.4)).toBe("1:05.4");
    expect(sanitizeClips([{ start: -1, end: 50 }], 10)).toEqual([{ start: 0, end: 10 }]);
  });

  it("advances spliced preview playback across clips in a loop", () => {
    const clips = [{ start: 1, end: 3 }, { start: 8, end: 10 }];
    expect(spliceNext(clips, 0, 2.0)).toBeNull();
    expect(spliceNext(clips, 0, 0.5)).toEqual({ index: 0, seek: 1 });
    expect(spliceNext(clips, 0, 2.98)).toEqual({ index: 1, seek: 8 });
    expect(spliceNext(clips, 1, 9.99)).toEqual({ index: 0, seek: 1 });
  });
});
