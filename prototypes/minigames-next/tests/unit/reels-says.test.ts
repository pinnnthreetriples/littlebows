// What «Барабаны» say with a number in it (i18n/reels/ru.ts): the word's form, and what each prize is in the rules' list.
import { describe, expect, it } from "vitest";
import { daysWord, prizeLine, triesWord } from "../../src/i18n/reels/ru";

const plain = (s: string): string => s.replace(/\u00A0/g, " ");
const prize = (kind: string, amount: number, length = 3, rows = 1) => ({ kind, amount, length, rows });

describe("the words after a number", () => {
  it("1, 2 to 4, the others, 11 to 14", () => {
    expect([1, 2, 5, 11, 14, 21, 22, 25, 111, 121].map(daysWord).map(plain)).toEqual(["1 день", "2 дня", "5 дней", "11 дней", "14 дней", "21 день", "22 дня", "25 дней", "111 дней", "121 день"]);
    expect([1, 3, 12].map(triesWord).map(plain)).toEqual(["1 попытка", "3 попытки", "12 попыток"]);
  });
});

describe("a picture's prizes in one line", () => {
  it("says what each gives, a coupon as what it is: a percent off videos, not off tries", () => {
    expect(plain(prizeLine([prize("stars", 5), prize("stars", 25, 4)]))).toBe("3 в ряд: 5 ★, 4 в ряд: 25 ★");
    expect(plain(prizeLine([prize("coupon", 20)]))).toBe("3 в ряд: скидка 20 % на покупку видео");
    expect(plain(prizeLine([prize("videos", 1), prize("videos", 5, 4), prize("videos", 10, 4, 2)]))).toBe("3 в ряд: видео, 4 в ряд: 5 видео, две линии: 10 видео");
  });
  it("a kind this page does not know is still a prize", () => {
    expect(plain(prizeLine([prize("gold", 3)]))).toBe("3 в ряд: приз");
  });
});
