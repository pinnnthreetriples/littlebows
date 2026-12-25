// «БАРАБАНЫ» of the owner's editor: the draft moves «Пусто» alone, what is sent and what is told are only the changes, and the
// owner's changes are put on what the server has at the moment of the save. The numbers here are invented.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ru as owner } from "../../src/i18n/owner/ru";
import { addTexts, t, type Key } from "../../src/services/i18n";
import { bodyOf, draftOf, emptyOf, givesOf, lineOf, newestOver, NUMBERS, oneIn, percentOf, rebase, reelChanges, samePrizes, saveOf, SETTING_NAMES, settingText, SWITCHES, type ReelRow, type ReelSpins, type ReelsState } from "../../src/services/reelsTable";

vi.hoisted(() => {
  const none = { getItem: () => null };
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", none);
  vi.stubGlobal("sessionStorage", none);
  vi.stubGlobal("location", { hostname: "game.example", search: "", hash: "" });
  vi.stubGlobal("document", { addEventListener: () => undefined });
});

const row = (id: number, kind: ReelRow["kind"], amount: number, free: number, bought: number, over: Partial<ReelRow> = {}): ReelRow => ({ id, kind, amount, symbol: kind === "empty" ? null : "Шар", length: 3, rows: 1, free, bought, ...over });
const NOW: ReelsState = {
  units: 100_000,
  prizes: [row(1, "empty", 0, 70_000, 60_000), row(2, "stars", 5, 20_000, 25_000), row(3, "videos", 2, 10, 5_000, { length: 4, rows: 2 }), row(4, "coupon", 20, 9_990, 10_000)],
  settings: { reels_enabled: false, reels_gears_enabled: true, reels_week_stars_cap: 100, reels_week_video_cap: 3, reels_day_tries_cap: 3, reels_big_stars: 500, reels_fund_pct: 50 },
  ranges: { reels_week_stars_cap: [0, 9], reels_week_video_cap: [0, 9], reels_day_tries_cap: [0, 9], reels_big_stars: [0, 9], reels_fund_pct: [0, 9] },
  verdict: { sides: null, refusal: null, never: {}, dollars: null }, terms: { price: 25, cents: 50, key_stars: 120 }, fund: 0, week: { free: 0, bought: 0, income: 0, given: 0 }, main_admin: true,
};
const changed = (change: (s: ReelsState) => void): ReelsState => {
  const s = structuredClone(NOW);
  change(s);
  return s;
};
/** a draft of what stands there, with changes */
const draft = (change: (d: ReturnType<typeof draftOf>) => void) => {
  const d = draftOf(NOW);
  change(d);
  return d;
};

beforeAll(() => addTexts(owner));

describe("the draft", () => {
  it("leaves «Пусто» what is left, below 0 when the wins are over 100 %", () => {
    expect(Object.keys(draftOf(NOW).chances)).toEqual(["2", "3", "4"]);
    expect(emptyOf(draftOf(NOW), "free", NOW.units)).toBe(70_000);
    expect(emptyOf(draft((d) => (d.chances[2].free = 20_001)), "free", NOW.units)).toBe(69_999);
    expect(emptyOf(draft((d) => (d.chances[2].bought = 99_000)), "bought", NOW.units)).toBe(-14_000);
  });
  it("sends every chance and only the settings that become others", () => {
    const d = draft((x) => ((x.chances[4].free = 1), (x.settings.reels_enabled = true), (x.settings.reels_fund_pct = 0)));
    expect(bodyOf(d, NOW)).toEqual({ prizes: [{ id: 2, free: 20_000, bought: 25_000 }, { id: 3, free: 10, bought: 5_000 }, { id: 4, free: 1, bought: 10_000 }], settings: { reels_enabled: true, reels_fund_pct: 0 } });
    expect(bodyOf(draftOf(NOW), NOW)).toMatchObject({ settings: {} });
  });
  it("is saved with what the list was made from: the prizes, their chances and the old values of the settings it changes", () => {
    const d = draft((x) => ((x.chances[2].free = 1), (x.settings.reels_fund_pct = 40), (x.settings.reels_enabled = true)));
    expect(saveOf(d, NOW)).toEqual({ ...bodyOf(d, NOW), was: {
      prizes: [{ id: 2, kind: "stars", amount: 5, free: 20_000, bought: 25_000 }, { id: 3, kind: "videos", amount: 2, free: 10, bought: 5_000 }, { id: 4, kind: "coupon", amount: 20, free: 9_990, bought: 10_000 }],
      settings: { reels_fund_pct: 50, reels_enabled: false },
    } });
  });
  it("is put on what is there now: what the owner did not touch stays as it was changed meanwhile", () => {
    const mine = draft((d) => ((d.chances[2].free = 21_000), (d.settings.reels_big_stars = 0)));
    const now = changed((s) => ((s.prizes[1].bought = 24_000), (s.prizes[2].free = 20), (s.settings.reels_week_stars_cap = 70), (s.settings.reels_big_stars = 900)));
    const next = rebase(mine, draftOf(NOW), NOW, now);
    expect(next.chances).toEqual({ 2: { free: 21_000, bought: 24_000 }, 3: { free: 20, bought: 5_000 }, 4: { free: 9_990, bought: 10_000 } });
    expect([next.settings.reels_week_stars_cap, next.settings.reels_big_stars]).toEqual([70, 0]);
  });
  it("loses only the chances of the prizes that are gone or are others by now", () => {
    const mine = draft((d) => ((d.chances[2].free = 21_000), (d.chances[3].free = 30), (d.chances[4].bought = 9_000), (d.settings.reels_big_stars = 0)));
    const now = changed((s) => ((s.prizes[2].kind = "stars"), s.prizes.splice(3, 1, row(5, "tries", 1, 7, 8))));
    const next = rebase(mine, draftOf(NOW), NOW, now);
    expect(next.chances).toEqual({ 2: { free: 21_000, bought: 25_000 }, 3: { free: 10, bought: 5_000 }, 5: { free: 7, bought: 8 } });
    expect(next.settings.reels_big_stars).toBe(0);
    expect(rebase(draftOf(NOW), draftOf(NOW), NOW, NOW)).toEqual(draftOf(NOW));
  });
  it("stands a prize that was added while a save ran: the save's draft knows nothing of it", () => {
    const more = changed((s) => void s.prizes.push(row(5, "tries", 1, 7, 8))), d = draftOf(more);
    d.chances[5].free = 9;
    expect(rebase(d, draftOf(NOW), more, more).chances[5]).toEqual({ free: 9, bought: 8 });
  });
  it("knows when the prizes are others: one more, one less, another under the same id; the chances do not matter", () => {
    const others = [(s: ReelsState) => void s.prizes.pop(), (s: ReelsState) => void s.prizes.push(row(5, "tries", 1, 0, 0)), (s: ReelsState) => void (s.prizes[1].amount = 6), (s: ReelsState) => void (s.prizes[1].kind = "tries"), (s: ReelsState) => void (s.prizes[1].id = 9)];
    expect(others.map((change) => samePrizes(NOW, changed(change)))).toEqual(others.map(() => false));
    expect(samePrizes(NOW, changed((s) => (s.prizes[1].free = 1)))).toBe(true);
  });
});

describe("in words", () => {
  it("a chance: to its last figure, and one of how many", () => {
    expect([13_500, 1, 5_000, 0].map((n) => percentOf(n, NOW.units))).toEqual(["13,5", "0,001", "5", "0"]);
    expect([13_000, 50_000, 5_000, 1, 0].map((n) => oneIn(n, NOW.units).replace(/\s/g, " "))).toEqual(["1 из 7,7", "1 из 2", "1 из 20", "1 из 100 000", "не выпадает"]);
  });
  it("a prize: what it gives and its row of pictures", () => {
    expect(NOW.prizes.map(givesOf)).toEqual(["Пусто", "5 звёзд", "2 видео", "Купон 20 %"]);
    expect(NOW.prizes.slice(1).map(lineOf)).toEqual(["Шар ×3", "Шар ×4, 2 ряда", "Шар ×3"]);
    expect(givesOf(row(9, "tries", 3, 0, 0))).toBe("3 билета");
  });
  it("the price of a ticket agrees with its number", () => {
    const said = (price: number): string => t("editor.reelsTerms" as Key, { price, usd: "$1", key: "120,9" }).replace(/\s/g, " ");
    expect([21, 22, 25, 111].map((n) => said(n).match(/стоит (.+) или/)![1])).toEqual(["21 звезду", "22 звезды", "25 звёзд", "111 звёзд"]);
  });
  it("a setting: 0 has a word of its own where it means «no limit»", () => {
    expect([settingText("reels_week_stars_cap", 0), settingText("reels_big_stars", 0), settingText("reels_fund_pct", 0), settingText("reels_enabled", true)]).toEqual(["без лимита", "нет крупных", "0", "ВКЛ"]);
    expect([...NUMBERS, ...SWITCHES].filter((k) => !((SETTING_NAMES[k]) in owner))).toEqual([]);
  });
});

describe("the latest spins read again", () => {
  const spins = (...ids: number[]): ReelSpins["spins"] => ids.map((id) => ({ id, at: 0, player: "", ticket: "free", kind: "empty", amount: 0, cost: 0, gears: null, added: false }));
  const ids = (s: ReelSpins): [number[], number | null] => [s.spins.map((x) => x.id), s.next];
  const had: ReelSpins = { spins: spins(9, 8, 7, 5, 4), next: 4 };
  it("stand over those that are here, none twice; the next page is the one after the old ones", () => expect(ids(newestOver({ spins: spins(12, 11, 9), next: 9 }, had))).toEqual([[12, 11, 9, 8, 7, 5, 4], 4]));
  it("nothing new changes nothing", () => expect(ids(newestOver({ spins: spins(9, 8, 7), next: 7 }, had))).toEqual(ids(had)));
  it("a gap between the two: the old ones go", () => expect(ids(newestOver({ spins: spins(30, 29, 28), next: 28 }, had))).toEqual([[30, 29, 28], 28]));
  it("nothing was here", () => expect([newestOver(had, null), newestOver(had, { spins: [], next: null })]).toEqual([had, had]));
});

describe("«было → станет»", () => {
  it("nothing, when nothing is changed", () => expect(reelChanges(NOW, draftOf(NOW))).toEqual([]));
  it("names only what becomes other, «Пусто» too", () => {
    const d = draft((x) => ((x.chances[2].free = 21_000), (x.chances[3].bought = 5_001), (x.settings.reels_enabled = true), (x.settings.reels_week_video_cap = 0)));
    expect(reelChanges(NOW, d)).toEqual([
      { tab: "ШАНСЫ ДАРОМ, %", lines: [{ name: "5 звёзд", was: "20", next: "21" }, { name: "Пусто", was: "70", next: "69" }] },
      { tab: "ШАНСЫ КУПЛЕННОГО, %", lines: [{ name: "2 видео", was: "5", next: "5,001" }, { name: "Пусто", was: "60", next: "59,999" }] },
      { tab: "ЛИМИТЫ", lines: [{ name: "Барабаны для игроков", was: "ВЫКЛ", next: "ВКЛ" }, { name: "Видео игроку за 7 дней", was: "3", next: "без лимита" }] },
    ]);
  });
  it("one chance for another leaves «Пусто» alone", () => {
    const lines = reelChanges(NOW, draft((x) => ((x.chances[2].free -= 5), (x.chances[4].free += 5))))[0].lines;
    expect(lines.map((x) => x.name)).toEqual(["5 звёзд", "Купон 20 %"]);
  });
  it("tells two prizes that give the same apart by their pictures", () => {
    const twins = changed((s) => (s.prizes[2] = row(3, "stars", 5, 10, 5_000, { symbol: "Часы" }))), d = draftOf(twins);
    d.chances[3].free = 20;
    expect(reelChanges(twins, d)[0].lines[0].name).toBe("5 звёзд (Часы ×3)");
  });
});
