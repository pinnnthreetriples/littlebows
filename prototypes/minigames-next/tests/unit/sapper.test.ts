// «Сапёр»: the server's order on the hats (services/sapperOrder.ts), one game as a list (games/sapper/round.ts) and the
// order of the turns (games/sapper/turns.ts) with a field that only writes down what it was asked.
import { describe, expect, it, vi } from "vitest";
import { prizeOf, type Prize } from "../../src/design/catalog";
import { Round } from "../../src/games/sapper/round";
import { Turns, type Spot, type TurnHost } from "../../src/games/sapper/turns";
import { ordered } from "../../src/services/sapperOrder";
import type { SapperPlay } from "../../src/services/sapper";

const video = prizeOf({ videos: 1 }), tries = prizeOf({ tries: 3 }), off = prizeOf({ discount: 20 }), none = prizeOf({});
const game = (reveal: Prize[]): SapperPlay => ({ ...ordered(reveal, reveal[reveal.length - 1]), result: { index: 0, prize: reveal[reveal.length - 1], play: null, paid: false, wallet: { tries: 1, stars: 0, play: 0, out: 0, keys: 0, won: 0, free: false, price: 25 } } });

describe("the server's order", () => {
  it("is shown as it came when it adds up", () => {
    expect(ordered([video, tries, video, video], video)).toEqual({ reveal: [video, tries, video, video], bomb: false });
    expect(ordered([video, tries, video, none], none)).toEqual({ reveal: [video, tries, video, none], bomb: true });
    expect(ordered([none], none)).toEqual({ reveal: [none], bomb: true });
  });
  it("ends with the play's own prize whatever else it says", () => {
    const three = { reveal: [video, video, video], bomb: false };
    for (const said of [[], [video, undefined, video, video], [video, video], [tries, tries, tries], [video, video, video, video], [tries, tries, tries, video, video, video], [video, none, video, video]]) expect(ordered(said, video)).toEqual(three);
    for (const said of [[], [video, video, video, none], [none, video, none], [video, tries]]) expect(ordered(said, none)).toEqual({ reveal: [none], bomb: true });
  });
});

describe("a round", () => {
  it("counts the same prizes and knows its end", () => {
    const r = new Round();
    r.start({ reveal: [video, tries, video, video], bomb: false });
    expect(r.open()).toMatchObject({ nest: 0, same: [0], last: false });
    expect(r.pair).toBe(false);
    expect(r.open()).toMatchObject({ nest: 1, same: [1], last: false });
    expect(r.open()).toMatchObject({ nest: 2, same: [0, 2], last: false });
    expect(r.pair).toBe(true);
    expect(r.open()).toMatchObject({ nest: 3, same: [0, 2, 3], last: true, bomb: false });
    expect(r.over).toBe(true);
    expect(() => r.open()).toThrow();
  });
  it("a bomb is the last and belongs to no kind", () => {
    const r = new Round();
    r.start({ reveal: [off, none], bomb: true });
    r.open();
    expect(r.open()).toMatchObject({ bomb: true, same: [], last: true });
  });
});

describe("the turns", () => {
  const hats = (): Spot[] => Array.from({ length: 9 }, () => ({ state: "closed" }));
  function table(reveal: Prize[], more: Partial<TurnHost> = {}) {
    const log: string[] = [], hs = hats(), name = (h: Spot) => hs.indexOf(h);
    let open: (() => void) | null = null;
    /** `hold`: the hats open only when the test says so */
    const o = { hold: false };
    const field = {
      pick: async (h: Spot) => (h.state = "busy", void log.push(`pick ${name(h)}`)), tremble: (h: Spot) => void log.push(`tremble ${name(h)}`),
      putBack: (h: Spot) => (h.state = "closed", void log.push(`back ${name(h)}`)), nudge: (h: Spot) => void log.push(`nudge ${name(h)}`),
      open: async (h: Spot, _: unknown, hush: boolean) => {
        log.push(`open ${name(h)}${hush ? " hush" : ""}`);
        if (o.hold) await new Promise<void>((r) => (open = r));
        h.state = "open";
      },
    };
    /** the hats whose prize was decided */
    const opened: number[] = [];
    const host: TurnHost = {
      can: () => true, afford: () => true, ask: vi.fn(async () => game(reveal)), say: (l) => void log.push(`say ${l}`), broke: () => void log.push("broke"),
      failed: () => void log.push("failed"), opened: (h) => void opened.push(name(h)), over: async () => void log.push("over"), ...more,
    };
    return { log, hs, host, o, opened, field, turns: new Turns(field, host), release: () => open?.() };
  }
  it("asks once a game, holds the breath over a pair, ends with the window", async () => {
    const t = table([video, video, tries, video]);
    for (const i of [4, 0, 8, 2]) await t.turns.tap(t.hs[i]);
    expect(t.host.ask).toHaveBeenCalledTimes(1);
    expect(t.log).toEqual(["pick 4", "open 4", "say start", "pick 0", "open 0", "say pair", "pick 8", "say last", "open 8 hush", "say pair", "pick 2", "say last", "open 2 hush", "say won", "over"]);
    expect(t.turns.play).toBeNull();
  });
  it("an opened hat takes no tap, a tap made during an opening is the next one", async () => {
    const t = table([video, tries, video, video]);
    t.o.hold = true;
    const first = t.turns.tap(t.hs[1]);
    await vi.waitFor(() => expect(t.log).toContain("open 1"));
    await t.turns.tap(t.hs[5]);
    expect(t.log.at(-1)).toBe("nudge 5");
    t.o.hold = false;
    t.release();
    await first;
    await vi.waitFor(() => expect(t.log).toContain("open 5"));
    await vi.waitFor(() => expect(t.turns.busy).toBe(false));
    await t.turns.tap(t.hs[1]);
    expect(t.log.filter((x) => x === "pick 1")).toHaveLength(1);
  });
  it("a hat tapped while the wand flies to the last one does not start a new game", async () => {
    const t = table([video, video, tries, video]);
    for (const i of [0, 1, 2]) await t.turns.tap(t.hs[i]);
    const last = t.turns.tap(t.hs[3]);
    await t.turns.tap(t.hs[4]);
    expect(t.log).toContain("nudge 4");
    await last;
    await new Promise((r) => setTimeout(r));
    expect(t.host.ask).toHaveBeenCalledTimes(1);
    expect(t.log.slice(-1)).toEqual(["over"]);
  });
  it("nothing to pay with: no request, the hat only shakes", async () => {
    const t = table([video], { afford: () => false });
    await t.turns.tap(t.hs[3]);
    expect(t.log).toEqual(["nudge 3", "broke"]);
    expect(t.host.ask).not.toHaveBeenCalled();
  });
  it("no answer: the hat is closed again and the next tap asks anew", async () => {
    let fail = true;
    const t = table([video, video, video], { ask: async () => (fail ? Promise.reject(new Error("net")) : game([video, video, video])) });
    await t.turns.tap(t.hs[0]);
    expect(t.log.filter((x) => !x.startsWith("tremble"))).toEqual(["pick 0", "back 0", "failed"]);
    fail = false;
    await t.turns.tap(t.hs[0]);
    expect(t.log).toContain("open 0");
  });
  it("the player has gone before the answer: nothing of the field is touched and no hat counts as opened", async () => {
    let answer!: (p: SapperPlay) => void;
    const t = table([video], { ask: () => new Promise((r) => (answer = r)) });
    const tap = t.turns.tap(t.hs[0]);
    await vi.waitFor(() => expect(t.log).toContain("tremble 0"));
    t.turns.dispose();
    answer(game([video, video, video]));
    await tap;
    expect([t.log, t.opened, t.turns.play]).toEqual([["pick 0", "tremble 0"], [], null]);
  });
  it("the player has gone and the request fails: the field taken down is left alone", async () => {
    let refuse!: (e: Error) => void;
    const t = table([video], { ask: () => new Promise((_, r) => (refuse = r)) });
    const tap = t.turns.tap(t.hs[0]);
    await vi.waitFor(() => expect(t.log).toContain("tremble 0"));
    t.turns.dispose();
    refuse(new Error("net"));
    await tap;
    expect(t.log).toEqual(["pick 0", "tremble 0"]);
  });
  it("a hat left in the middle of its somersault counts as opened, and nothing follows it", async () => {
    const t = table([video, video, video]);
    t.o.hold = true;
    const tap = t.turns.tap(t.hs[2]);
    await vi.waitFor(() => expect(t.log).toContain("open 2"));
    expect(t.opened).toEqual([2]);
    t.turns.dispose();
    t.release();
    await tap;
    expect(t.log).toEqual(["pick 2", "open 2"]);
  });
  it("a round that waited goes on where it was: nothing is asked, two of a kind still call for the third", async () => {
    const t = table([video, tries, video, video]);
    expect(t.turns.resume(game([video, tries, video, video]), 3).map((o) => [o.nest, o.same, o.last])).toEqual([[0, [0], false], [1, [1], false], [2, [0, 2], false]]);
    for (const i of [4, 0, 8]) t.hs[i].state = "open";
    await t.turns.tap(t.hs[4]);
    await t.turns.tap(t.hs[2]);
    expect(t.log).toEqual(["pick 2", "say last", "open 2 hush", "say won", "over"]);
    expect([t.host.ask, t.opened, t.turns.play]).toEqual([expect.anything(), [2], null]);
    expect(t.host.ask).not.toHaveBeenCalled();
  });
  it("a bomb in the first hat is a whole game", async () => {
    const t = table([none]);
    await t.turns.tap(t.hs[7]);
    expect(t.log).toEqual(["pick 7", "open 7", "over"]);
  });
});
