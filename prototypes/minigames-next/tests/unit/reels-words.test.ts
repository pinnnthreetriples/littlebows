import { describe, expect, it } from "vitest";
import { chestsLine, lacksWord, triesForm } from "../../src/i18n/reels/ru";

describe("«НЕ ХВАТАЕТ N …»", () => {
  it("ends as the number asks", () => {
    for (const n of [1, 21, 101]) expect(lacksWord(n)).toBe("ПОПЫТКИ");
    for (const n of [2, 3, 5, 9, 11, 12, 20, 22, 111]) expect(lacksWord(n)).toBe("ПОПЫТОК");
  });
});

describe("«+N …»", () => {
  it("«попытка», «попытки», «попыток» as the number asks", () => {
    for (const n of [1, 21, 101]) expect(triesForm(n)).toBe(0);
    for (const n of [2, 3, 4, 22, 34, 103]) expect(triesForm(n)).toBe(1);
    for (const n of [5, 9, 10, 11, 12, 14, 20, 25, 111, 113]) expect(triesForm(n)).toBe(2);
  });
});

it("the board of a discount that waits names the chests that are left", () => {
  expect([3, 2, 1].map(chestsLine)).toEqual(["Три сундука с видео за попытки", "Два сундука с видео за попытки", "Один сундук с видео за попытки"]);
});
