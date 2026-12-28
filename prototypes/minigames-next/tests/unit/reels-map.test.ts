// What the server says of a spin of «Барабаны» and what the reels show of it (services/reels/map.ts), and the queue of what waits for the player.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reelsLook, SYMBOLS } from "../../src/design/parts/reels";
import type { Play } from "../../src/services/api";
import { words } from "../../src/i18n/reels/ru";
import { asks, fits, PICTURES, playOf, prizesOf } from "../../src/services/reels/map";
import { TIME } from "../../src/services/reels/queue";
import { reelsCards, reelsGears, reelsSale, reelsSpin, reelsStars, reelsTries, reelsVideos, TERMS } from "../bot/reels";

vi.mock("../../src/services/api", () => ({ ApiError: Error }));
const show = (b: Record<string, unknown>) => {
  fits(b as unknown as Play);
  return playOf(b as unknown as Play);
};

describe("the list both sides keep (tests/bot/reels-terms.json)", () => {
  it("every symbol of the server has a picture of its own, and no other has", () => {
    expect(Object.keys(PICTURES).sort()).toEqual([...TERMS.symbols].sort());
    expect(new Set(Object.values(PICTURES)).size).toBe(TERMS.symbols.length);
    expect([...Object.values(PICTURES)].sort()).toEqual([...SYMBOLS].sort());
  });
  it("the gears count as the server counts them, and what waits waits as long as there", () => {
    expect({ all: reelsLook.catch.n, step: reelsLook.catch.percent }).toEqual(TERMS.gears);
    expect(TIME).toEqual({ video: TERMS.wait_minutes.videos * 60_000, sale: TERMS.wait_minutes.discount * 60_000 });
    expect(words.couponLives).toBe(`${TERMS.coupon_hours} ЧАСА`);
  });
});

describe("a spin on the reels", () => {
  it("stars: the pictures, the line, the sum", () => {
    const s = show(reelsStars(25));
    expect(s.grid[1]).toEqual(["horse", "horse", "horse", "orb"]);
    expect(s).toMatchObject({ lines: [{ path: [1, 1, 1, 1], n: 3 }], stars: 25, video: false, sale: 0, catch: false, ticket: "bonus", cost: 0, play: 500, kind: "stars", amount: 25, opened: true, late: false });
  });
  it("a video that waits, a discount that is open", () => {
    expect(show(reelsVideos(1))).toMatchObject({ stars: 0, video: true, chests: { count: 3, price: 6 }, sale: 0, peeks: ["/api/peek/a.jpg", "", "/api/peek/c.jpg"], lines: [{ n: 3 }] });
    expect(show(reelsSale())).toMatchObject({ stars: 0, video: false, sale: 25, peeks: ["/api/peek/a.jpg", "", "/api/peek/c.jpg"], lines: [{ n: 3 }] });
  });
  it("nothing, and the gears after it", () => {
    expect(show(reelsSpin({ gears: reelsGears({ offered: true }) }))).toMatchObject({ lines: [], stars: 0, video: false, sale: 0, catch: true, kind: "empty" });
  });
  it("won tries and a coupon come with their lines, and are named for the owner's numbers", () => {
    const coupon = reelsSpin({ kind: "coupon", amount: 20, lines: [{ path: [1, 1, 1, 1], n: 3 }] }, { discount: 20, coupon: true });
    expect(show(reelsTries(3))).toMatchObject({ lines: [{ n: expect.any(Number) }], tries: 3, stars: 0, video: false, sale: 0, kind: "tries", amount: 3, late: false });
    expect(show(coupon)).toMatchObject({ lines: [{ n: 3 }], coupon: 20, stars: 0, video: false, sale: 0, kind: "coupon", amount: 20, late: false });
  });
  it("several videos at once: their lines, one choice for all of them", () => {
    const s = show(reelsVideos(5));
    expect(s).toMatchObject({ video: false, videos: 5, sale: 0, stars: 0, late: false, kind: "videos", amount: 5 });
    expect(s.lines).toHaveLength(1);
    expect(show(reelsVideos(10, { held: false, cards: undefined }))).toMatchObject({ lines: [], late: true });
    // an archive without three videos he has not seen: the one he won comes as the several do
    const one = show(reelsVideos(1, { chests: undefined, cards: reelsCards(1) }));
    expect(one).toMatchObject({ video: false, videos: 1, late: false, lines: [{ n: 3 }] });
    expect(one.chests).toBeUndefined();
    expect([asks(s), asks(show(reelsVideos(1))), asks(show(reelsSale())), asks(show(reelsStars(5))), asks(show(reelsTries(1)))]).toEqual([true, true, true, false, false]);
  });
  it("a prize of a newer server: the reels stand on it without its line, and it is in his numbers", () => {
    expect(show(reelsSpin({ kind: "gold", amount: 5, lines: [{ path: [1, 1, 1, 1], n: 3 }] }))).toMatchObject({ lines: [], stars: 0, video: false, sale: 0, late: false, other: true });
    expect(show(reelsStars(5)).other).toBeUndefined();
  });
  it("the rules show what can be won, by the pictures the reels have", () => {
    const p = (over: Record<string, unknown>) => ({ kind: "stars" as const, amount: 5, symbol: "s1", length: 3, rows: 1, free: 0.1, bought: 0.1, ...over });
    expect(prizesOf([p({}), p({ amount: 1000, symbol: "s4", length: 4, free: 0 }), p({ kind: "empty" }), p({ free: 0, bought: 0 }), p({ symbol: "s99" })])).toEqual([
      { kind: "stars", amount: 5, symbol: "horse", length: 3, rows: 1, paid: false },
      { kind: "stars", amount: 1000, symbol: "seven", length: 4, rows: 1, paid: true },
    ]);
  });
  it("a repeat after the prize's time: nothing to choose, and it says so", () => {
    expect(show(reelsVideos(1, { held: false, cards: undefined }))).toMatchObject({ lines: [], video: false, late: true });
    expect(show(reelsSale({ state: "done" }))).toMatchObject({ lines: [], sale: 0, late: true });
    expect(show(reelsSale({}, { sale: undefined }))).toMatchObject({ lines: [], sale: 0, late: true });
  });
  it("a discount that came as the coupon has no chests: it is shown as the coupon it is", () => {
    expect(show(reelsSale({}, { sale: undefined, coupon: true }))).toMatchObject({ lines: [{ n: 3 }], coupon: 25, sale: 0, late: false, kind: "discount" });
  });
  it("an answer of another shape is refused whole", () => {
    const say = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const good = reelsStars(5), reels = good.reels as Record<string, unknown>, grid = reels.grid as string[][];
    for (const bad of [
      null, {}, { ...good, reels: undefined }, { ...good, tries: undefined }, { ...good, stars_balance: "100" }, { ...good, play_id: null },
      ...[{ grid: grid.slice(1) }, { grid: grid.map((r) => r.slice(1)) }, { grid: "s1" }, { grid: grid.map((r) => r.map(() => 1)) }, { lines: null }, { lines: [{ path: [0, 1, 2], n: 3 }] },
        { lines: [{ path: [0, 1, 2, 4], n: 3 }] }, { lines: [{ path: [0, 1, 2, 3], n: 2 }] }, { lines: [null] }, { kind: 7 }, { kind: undefined }, { amount: -1 }, { amount: null }].map((r) => ({ ...good, reels: { ...reels, ...r } })),
    ]) expect(() => fits(bad as unknown as Play), JSON.stringify(bad)).toThrow();
    say.mockRestore();
  });
});

describe("what waits", () => {
  type Queue = typeof import("../../src/services/reels/queue");
  let q: Queue;
  const wait = (id: number, over = {}) => ({ id, show: { ...playOf(reelsVideos(1, { play_id: id }) as unknown as Play) }, play: null, until: Infinity, ours: false, ...over });
  beforeEach(async () => {
    vi.resetModules();
    q = await import("../../src/services/reels/queue");
  });
  const ids = (): number[] => {
    const out: number[] = [];
    for (let w = q.first(); w; w = q.first()) (out.push(w.id), q.drop(w.id));
    return out;
  };
  it("the oldest first, none twice", () => {
    [7, 3, 5, 3, 7].forEach((id) => q.put(wait(id)));
    expect(ids()).toEqual([3, 5, 7]);
  });
  it("after its time only a word is left of it", () => {
    q.put(wait(3, { until: Date.now() - 1 }));
    q.put(wait(5, { until: Date.now() + 60_000 }));
    expect(q.first()).toMatchObject({ id: 3, show: { lines: [], stars: 0, video: false, sale: 0, late: true, lapsed: true, kind: "videos" } });
    expect(q.first(), "nothing is made twice").toBe(q.first());
    q.drop(3);
    expect(q.first()).toMatchObject({ id: 5, show: { video: true, late: false } });
    expect(q.first()!.show.lapsed).toBeUndefined();
  });
  it("an older list of the server does not bring back what was answered", () => {
    q.fill([wait(3), wait(5)]);
    q.answer(3);
    q.fill([wait(3), wait(5)]);
    expect(ids()).toEqual([5]);
  });
  it("a new list takes the place of the old one, but not of what the page itself has found", () => {
    q.put(wait(4, { ours: true }));
    q.fill([wait(3)]);
    q.fill([wait(4), wait(6)]);
    expect(q.first()).toMatchObject({ id: 4, ours: true });
    expect(ids()).toEqual([4, 6]);
  });
  it("a list that is older than what the page knows takes nothing away", () => {
    q.put(wait(5));
    q.fill([wait(3)], true);
    expect(ids()).toEqual([3, 5]);
  });
  it("a video waits a quarter of an hour, a discount half an hour, the gears for ever", () => {
    vi.useFakeTimers();
    const now = Date.now(), s = playOf(reelsSpin() as unknown as Play);
    expect(q.until({ ...s, video: true })).toBe(now + 15 * 60_000);
    expect(q.until({ ...s, videos: 5 })).toBe(now + 15 * 60_000);
    expect(q.until({ ...s, sale: 25 })).toBe(now + 30 * 60_000);
    expect(q.until({ ...s, catch: true })).toBe(Infinity);
    vi.useRealTimers();
  });
});
