// A prize shown big is baked finer than on the wheel, but never finer than its art (ui/pixi/painter.ts bakeParts): past
// what the art has, a bigger piece only costs memory.
import { describe, expect, it } from "vitest";
import { fineCap } from "../../src/fx/curves";

describe("how fine a part is baked", () => {
  it("as asked while the art has the pixels", () => expect(fineCap(1.45, 380, 248)).toBe(1.45));
  it("no finer than the art", () => expect(fineCap(1.6, 380, 248)).toBeCloseTo(380 / 248));
  it("never coarser than on the wheel", () => expect(fineCap(1.3, 200, 248)).toBe(1));
});
