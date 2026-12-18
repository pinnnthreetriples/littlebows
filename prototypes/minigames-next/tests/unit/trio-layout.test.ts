// The three chests on the smallest phones: the line of the outcome stands under the podium's rim of lamps
// (it lay on it on 360 × 640 and 320 × 568), and the roomy screen keeps its place.
import { describe, expect, it } from "vitest";
import { trioLook } from "../../src/design/parts/trio";
import { trioLayout } from "../../src/games/chest/trioLayout";

const L = trioLook.layout;

describe("the three chests' line of the outcome", () => {
  it.each([[320, 480], [320, 568], [360, 640], [375, 667], [280, 653], [390, 844], [430, 932]])("stands clear under the podium on %i × %i", (w, h) => {
    const lay = trioLayout(w, h), rim = lay.podium.y + L.podium.below * lay.podium.k;
    expect(lay.resultY - rim).toBeGreaterThanOrEqual(L.result.clear);
    // and over the lower button (the only one after «ОТКРЫТЬ ВСЕ»)
    expect(lay.resultY).toBeLessThan(lay.exits.lower.y - lay.exits.lower.h / 2);
  });
  it("keeps its place in the middle of its room on a roomy screen", () => {
    const lay = trioLayout(390, 844);
    expect(lay.resultY).toBe(lay.all.y - lay.all.h / 2 - L.result.reserve / 2);
  });
});
