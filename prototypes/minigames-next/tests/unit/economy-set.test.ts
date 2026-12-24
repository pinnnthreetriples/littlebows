// «Набор целиком»: the pasted text is read without a crash whatever it is, and the list names only the numbers that become others. The
// numbers here are invented.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ru as owner } from "../../src/i18n/owner/ru";
import { changes, readSet, type EconomySet } from "../../src/services/economySet";
import { addTexts } from "../../src/services/i18n";

// the page around services/api.ts, which the prizes' names come with
vi.hoisted(() => {
  const none = { getItem: () => null };
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", none);
  vi.stubGlobal("sessionStorage", none);
  vi.stubGlobal("location", { hostname: "game.example", search: "", hash: "" });
  vi.stubGlobal("document", { addEventListener: () => undefined });
});

const NOW: EconomySet = {
  sectors: [{ stars: 11, weight: 4 }, { stars: 22, weight: 3 }, { stars: 33, weight: 2 }, { stars: 44, weight: 1 }], top_deposit: 70, free_cap: 60,
  prizes: [{ videos: 0, tries: 0, discount: 0, weight: 50, paid_weight: 700 }, { videos: 2, tries: 0, discount: 0, weight: 30, paid_weight: 200 }, { videos: 0, tries: 0, discount: 15, weight: 20, paid_weight: 100 }],
  week_video_cap: 9, first_plays: 1, first_boost: 120,
};
const next = (change: (s: EconomySet) => void): EconomySet => {
  const s = structuredClone(NOW);
  change(s);
  return s;
};

describe("the text of a set", () => {
  it("is read with any spaces and line ends", () => {
    expect(readSet(JSON.stringify(NOW))).toEqual(NOW);
    expect(readSet(`\r\n  ${JSON.stringify(NOW, null, 2).replace(/\n/g, "\r\n")}\r\n`)).toEqual(NOW);
  });
  it("is refused when it is anything else", () => {
    const cut = JSON.stringify(NOW).slice(0, -20);
    for (const text of ["", "привет", "null", "5", "[]", "{}", "{\"sectors\":[]}", cut]) expect(readSet(text), text).toBeNull();
    for (const bad of [{ sectors: null }, { sectors: [null] }, { sectors: [{ stars: "11", weight: 5 }] }, { prizes: {} }, { prizes: [{ videos: 1 }] }, { free_cap: null }, { first_boost: 1.5 }])
      expect(readSet(JSON.stringify({ ...NOW, ...bad })), JSON.stringify(bad)).toBeNull();
  });
});

describe("what a set changes", () => {
  beforeAll(() => addTexts(owner));
  it("nothing, when the numbers are the same in another order of the prizes", () => {
    expect(changes(NOW, next((s) => s.prizes.reverse()))).toEqual([]);
  });
  it("names only the numbers that become others, under their tabs", () => {
    const to = next((s) => {
      s.sectors[1].stars = 25;
      s.free_cap = 65;
      s.prizes[0].paid_weight = 775;
      s.prizes[1].paid_weight = 125;
      s.first_plays = 4;
      s.week_video_cap = 7;
    });
    expect(changes(NOW, to)).toEqual([
      { tab: "КОМНАТА", lines: [{ name: "Сектор 2, звёзд", was: "22", next: "25" }, { name: "Без него — до, звёзд", was: "60", next: "65" }] },
      { tab: "КОЛЕСО", lines: [{ name: "Пусто: шанс за купленную, %", was: "70", next: "77,5" }, { name: "2 видео: шанс за купленную, %", was: "20", next: "12,5" }, { name: "Щедрые первые купленные", was: "1", next: "4" }] },
      { tab: "НАСТРОЙКИ", lines: [{ name: "Видео игроку в неделю", was: "9", next: "7" }] },
    ]);
  });
  /** the room's lines alone, in short */
  const room = (now: number[], to: number[]): string[] => {
    const set = (w: number[]): EconomySet => ({ ...NOW, sectors: w.map((weight) => ({ stars: 5, weight })) });
    return changes(set(now), set(to)).flatMap((g) => g.lines.map((x) => `${x.name.match(/\d+/)} ${x.was} → ${x.next}`));
  };
  it("weights are told as chances: a smaller weight of a smaller sum comes out more often", () => {
    expect(room([4, 3, 2, 1], [1, 1, 1, 2])).toEqual(["1 40 → 20", "2 30 → 20", "4 10 → 40"]);
    expect(room([4, 3, 2, 1], [28, 21, 14, 7]), "the same chances").toEqual([]);
  });
  it("a changed weight is always told, as fine as it takes; what only moves with the sum is not", () => {
    expect(room([7000, 2000, 960, 40], [7000, 2000, 960, 44])).toEqual(["4 0,4 → 0,44"]);
    expect(room([9000, 996, 2, 2], [9000, 996, 2, 3])).toEqual(["4 0,02 → 0,03"]);
  });
  it("what can come out never reads as 0", () => {
    expect(room([9000, 996, 4, 0], [9000, 996, 0, 4])).toEqual(["3 0,04 → 0", "4 0 → 0,04"]);
    expect(room([100_000, 100_000, 100_000, 0], [100_000, 100_000, 100_000, 1])).toEqual(["4 0 → 0,001"]);
  });
  it("0 of a limit is no limit", () => {
    const open = changes(NOW, next((s) => (s.top_deposit = s.free_cap = s.week_video_cap = 0)));
    expect(open.flatMap((g) => g.lines.map((x) => `${x.was} → ${x.next}`))).toEqual(["70 → без лимита", "60 → без лимита", "9 → без лимита"]);
  });
  it("a sector more or less, a prize the wheel has not", () => {
    const to = next((s) => {
      s.sectors.pop();
      s.sectors[0].weight = 5;
      s.prizes.push({ videos: 5, tries: 0, discount: 0, weight: 0, paid_weight: 0 });
    });
    expect(changes(NOW, to)).toEqual([
      { tab: "КОМНАТА", lines: [{ name: "Сектор 1, шанс, %", was: "40", next: "50" }, { name: "Сектор 4, звёзд", was: "44", next: "нет" }, { name: "Сектор 4, шанс, %", was: "10", next: "нет" }] },
      { tab: "КОЛЕСО", lines: [{ name: "5 видео: шанс, %", was: "нет", next: "0" }, { name: "5 видео: шанс за купленную, %", was: "нет", next: "0" }] },
    ]);
  });
});
