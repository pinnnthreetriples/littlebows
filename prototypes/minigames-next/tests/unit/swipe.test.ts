import { describe, expect, it } from "vitest";
import { deckLook } from "../../src/design/parts/deck";
import { release } from "../../src/games/chest/swipe";

const D = deckLook.motion.drag;
const moves = (dx: number, ms: number) => [{ t: 0, x: 0 }, { t: ms, x: dx }];

describe("the deck's swipe", () => {
  it("left past the threshold sells, right keeps", () => {
    expect(release(-(D.threshold + 1), moves(-(D.threshold + 1), 400))).toBe("s");
    expect(release(D.threshold + 1, moves(D.threshold + 1, 400))).toBe("g");
  });
  it("a short slow drag springs back", () => {
    expect(release(40, moves(40, 400))).toBeNull();
    expect(release(-40, moves(-40, 400))).toBeNull();
  });
  it("a short fast flick decides", () => {
    expect(release(50, moves(50, 60))).toBe("g");
    expect(release(-50, moves(-50, 60))).toBe("s");
  });
  it("a flick of a card the hint's hand held aside is judged by the finger's way", () => {
    expect(release(22, moves(60, 65), 60)).toBe("g");
    expect(release(-8, moves(30, 30), 30)).toBe("g");
  });
  it("a flick back against the drag, or a twitch shorter than the minimum, does not", () => {
    expect(release(50, [{ t: 0, x: 100 }, { t: 40, x: 50 }])).toBeNull();
    expect(release(D.flickMin - 1, moves(D.flickMin - 1, 5))).toBeNull();
  });
});
