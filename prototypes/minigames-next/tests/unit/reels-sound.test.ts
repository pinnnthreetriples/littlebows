import { beforeEach, describe, expect, it, vi } from "vitest";
import { silently } from "../../src/core/telegram";
import { studio } from "../../src/design/parts/studio";
import { reelsLook } from "../../src/design/parts/reels";
import { accent, ReelSound } from "../../src/games/reels/sound";

vi.hoisted(() => vi.stubGlobal("window", {}));
const { play, bed } = vi.hoisted(() => ({ play: vi.fn(), bed: { set: vi.fn(), stop: vi.fn() } }));
vi.mock("../../src/core/sound", () => ({ sfx: play, earliestHit: () => 0.12, musicUnder: vi.fn(), reelBed: () => bed }));

describe("reel effects", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("the hidden rehearsal neither sounds nor uses up the next visible strike", () => {
    silently(() => accent("line"));
    expect(play).not.toHaveBeenCalled();
    accent("line");
    accent("line");
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("a spin follows speed without writing automation every frame, and fades once", () => {
    const sound = new ReelSound(), W = reelsLook.wind;
    sound.start(false, false);
    sound.turn(W.base, 1, false, false);
    sound.turn(W.base, 1, false, false);
    sound.turn(W.peak, 1, false, false);
    sound.turn(W.tense.v, 0.25, true, false);
    expect(bed.set).toHaveBeenCalledTimes(3);
    const [normal, fast, held] = bed.set.mock.calls;
    expect(fast[1]).toBeGreaterThan(normal[1]);
    expect(held[0]).toBeLessThan(normal[0]);
    expect(held[2]).toBeLessThan(normal[2]);
    reelsLook.cols.forEach((_, i) => sound.strike(i, null));
    expect(play.mock.calls.map(([name]) => name)).toEqual(["clutch", "brake", "latch0", "brake", "latch2", "brake", "latch0", "frame", "latch2"]);
    sound.stop();
    expect(bed.stop).toHaveBeenCalledTimes(1);
  });

  it("keeps accelerating past 40 cells per second and falls silent at zero", () => {
    const sound = new ReelSound();
    sound.start(false, false);
    sound.turn(40, 1, false, false);
    sound.turn(reelsLook.wind.peak, 1, false, false);
    sound.turn(0, 1, false, false);
    const [fast, peak, idle] = bed.set.mock.calls;
    expect(peak[1]).toBeGreaterThan(fast[1]);
    expect(idle[0]).toBe(0);
    sound.stop();
  });

  it("a common slam has one impact, ending a spin early releases its loop", () => {
    const sound = new ReelSound();
    sound.start(true, true);
    sound.strike(0, null);
    sound.strike(1, false);
    sound.strike(2, false);
    sound.strike(3, true);
    expect(play.mock.calls.map(([name]) => name)).toEqual(["clutch", "brake", "latch0", "frame", "latch2"]);
    expect(play.mock.calls[2][1]).toBeCloseTo(0.12 + studio.reels.return);
    expect(play.mock.calls[4][1]).toBeCloseTo(0.12 + studio.reels.finish);
    sound.start(false, false);
    sound.stop();
    expect(bed.stop).toHaveBeenCalledTimes(2);
  });
});
