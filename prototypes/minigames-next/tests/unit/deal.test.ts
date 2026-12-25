// The browser tests are dealt to CI's machines by their seconds (tests/bot/deal.ts): none left out, none twice, no machine much longer.
import { describe, expect, it } from "vitest";
import { deal, LONG_TESTS } from "../bot/deal";
import seconds from "../bot/seconds.json";

const names = Object.keys(seconds), took: Record<string, number> = seconds;
const loads = (dealt: Map<string, number>, machines: number) => Array.from({ length: machines }, (_, m) => [...dealt].filter(([, to]) => to === m).reduce((sum, [n]) => sum + (took[n] ?? 0), 0));

describe("the deal of the browser tests", () => {
  it("gives every test one machine, the same whatever order they come in", () => {
    const all = [...names, "new.spec.ts › nobody has timed it"], dealt = deal(all, took, 9);
    expect([...dealt.keys()].sort()).toEqual([...all].sort());
    expect(new Set(dealt.values()).size).toBe(9);
    expect(deal([...all].reverse(), took, 9)).toEqual(dealt);
  });
  it.each([4, 5, 6, 9])("leaves no one of %i machines more than a minute longer than another", (machines) => {
    const l = loads(deal(names, took, machines), machines);
    expect(Math.max(...l) - Math.min(...l)).toBeLessThan(60);
  });
  it("gives the tests that need the demo to the two machines that have it", () => {
    const demo = new Set(names.filter((_, i) => i % 20 === 0)), dealt = deal(names, took, 5, demo);
    expect(new Set([...demo].map((n) => dealt.get(n)))).toEqual(new Set([0, 1]));
    expect(new Set(dealt.values()).size).toBe(5);
    expect(dealt.size).toBe(names.length);
  });
  it("starts the tests of 20 seconds and more first, and only them", () => {
    expect(names.filter((n) => LONG_TESTS.test(n.replaceAll(" › ", " ")))).toEqual(names.filter((n) => (took[n] ?? 0) >= 20));
  });
  it("works without any seconds: by number", () => {
    const l = [0, 0, 0];
    for (const to of deal(["a", "b", "c", "d", "e", "f"], {}, 3).values()) l[to]++;
    expect(l).toEqual([2, 2, 2]);
  });
});
