// The wheel is off, or has nothing to win on it: with another game open the page starts with it closed (services/game/wheel.ts).
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { changing, fresh, open, server, wheel, type Game } from "./game-server";

type Body = Record<string, unknown>;
const mines = (free = false): Body => ({ ...wheel(free), id: 3, kind: "mines" });
const tries = { balance: 2, price_stars: 25, packs: [], methods: ["stars"] };
const start = (state: Body): Promise<Game> => ((server.state = { tries, ...state }), open());

// the first page compiles the whole game: on a busy machine that took longer than one test may last
beforeAll(async () => void (await open()), 60_000);
beforeEach(fresh);

describe("a wheel with nothing to win", () => {
  const off: [string, Body[]][] = [["is switched off", []], ["has an empty table", [{ ...wheel(), tiers: [] }]]];
  for (const [what, games] of off) {
    it(`${what}: closed, while another game is open or a prize of one waits`, async () => {
      for (const more of [{ reels: true }, { reels_waits: true }, { games: [...games, mines()] }]) {
        const game = await start({ games, ...more });
        expect(game.wheelClosed(), JSON.stringify(Object.keys(more))).toBe(true);
        expect(game.getSectors().length, "it has what to stand with").toBeGreaterThanOrEqual(4);
        expect(game.getRoom().map((p) => p.n), "the room is the server's").toEqual([100, 5]);
      }
      expect(changing()).toEqual([]);
    });

    it(`${what}, and nothing else is open: the page does not start`, async () => {
      await expect(start({ games })).rejects.toMatchObject({ code: "empty" });
    });
  }

  it("the page starts over when it is back, not while it stays closed", async () => {
    const game = await start({ games: [], reels: true });
    await game.refresh();
    expect(game.wheelChanged()).toBe(false);
    server.state.games = [wheel()];
    await game.refresh();
    expect(game.wheelChanged()).toBe(true);
  });

  it("the page starts over when an open wheel is closed, and when the last game beside a closed one is", async () => {
    const open = await start({ reels: true });
    expect(open.wheelClosed()).toBe(false);
    server.state.games = [];
    await open.refresh();
    expect(open.wheelChanged()).toBe(true);
    const game = await start({ games: [], reels: true });
    server.state.reels = false;
    await game.refresh();
    expect(game.wheelChanged()).toBe(true);
  });

  it("the day's free try is any game's: «Сапёр»'s, and that of the reels, which are not in the list of games", async () => {
    const free = { free_available: true, free_resets_in: 3600 }, spent = { free_available: false, free_resets_in: 3600 };
    expect((await start({ games: [mines(true)] })).getWallet()).toMatchObject({ free: true, tries: 3 });
    expect((await start({ games: [], reels: true, ...free })).getWallet()).toMatchObject({ free: true, tries: 3 });
    const game = await start({ games: [], reels: true, ...spent });
    expect(game.getWallet()).toMatchObject({ free: false, tries: 2 });
    expect(game.freeLeft(), "when the next one comes").toBeGreaterThan(3500);
  });
});
