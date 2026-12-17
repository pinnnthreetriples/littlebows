// The rules of a newbies' scenario on the page are the server's (services/games/scenario_rules.py).
import { describe, expect, it } from "vitest";
import { goodTitle, NEW_STEPS, noTriesAt } from "../../src/services/scenarios";

describe("a newbies' scenario", () => {
  it("leaves a try for every step", () => {
    expect(noTriesAt(["try1", "video"])).toBe(0);
    expect(noTriesAt(["try3", "empty", "empty", "video"])).toBe(0);
    expect(noTriesAt(["try1", "try1", "try1", "video"])).toBe(0);
    expect(noTriesAt(NEW_STEPS)).toBe(0);
  });
  it("names the step the newbie cannot make", () => {
    expect(noTriesAt(["empty", "video"])).toBe(2);
    expect(noTriesAt(["try3", "empty", "empty", "empty", "video"])).toBe(5);
  });
  it("has a name of 1 to 64 characters", () => {
    expect(["", "  ", "a", "\u{1F3A1}".repeat(64), "a".repeat(65)].map(goodTitle)).toEqual([false, false, true, true, false]);
  });
});
