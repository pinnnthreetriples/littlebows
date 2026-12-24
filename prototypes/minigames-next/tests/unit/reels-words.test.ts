import { describe, expect, it } from "vitest";
import { lacksWord } from "../../src/i18n/reels/ru";

describe("«НЕ ХВАТАЕТ N …»", () => {
  it("ends as the number asks", () => {
    for (const n of [1, 21, 101]) expect(lacksWord(n)).toBe("ПОПЫТКИ");
    for (const n of [2, 3, 5, 9, 11, 12, 20, 22, 111]) expect(lacksWord(n)).toBe("ПОПЫТОК");
  });
});
