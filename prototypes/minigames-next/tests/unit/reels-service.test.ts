// «Барабаны» against a made-up server (services/reels.ts and what is behind it): a spin is paid once and none is lost, the numbers tell of a win
// once it is seen, what waits for the player comes to him once, and in the practice nothing is asked at all.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reelsClosed, reelsGears, reelsList, reelsSale, reelsSpin, reelsStars, reelsTries, reelsVideos, REFUSED, refusal, saleBody } from "../bot/reels";
import { bodies, changing, server, stateBody } from "./game-server";
import { asked, CHEST, CHOOSE, game, LIST, lost, made, numbers, pass, player, reels, SALE, setUp, slow, SPIN, start, take } from "./reels-game";

setUp();

describe("a spin", () => {
  it("is asked for one ticket; its stars stand in the wallet when they have flown there", async () => {
    server.answers[SPIN] = [{ body: reelsStars(50) }];
    const show = await reels.reelsPlay();
    expect(bodies(SPIN)).toEqual([{ request_id: expect.any(String), pay: null, price: null, chests: true }]);
    expect(show).toMatchObject({ stars: 50, kind: "stars" });
    expect(numbers()).toEqual({ tries: 4, stars: 100, play: 30, out: 70, keys: 1 });
    reels.reelsSeen();
    expect(game.getWallet().stars).toBe(100);
    reels.reelsPaid(50);
    expect(numbers()).toEqual({ tries: 4, stars: 150, play: 30, out: 120, keys: 1 });
    expect(game.getWithdraw()).toMatchObject({ min: 500, available: 0 });
  });
  it("the day's free try was spent on another device: a spin that was not free says that it is gone", async () => {
    player({ games: (stateBody().games as object[]).map((g) => ({ ...g, free_available: true })) });
    await game.refresh();
    const had = game.getWallet().tries;
    server.answers[SPIN] = [{ body: reelsSpin({}, { free: false, tries: 4 }) }];
    await reels.reelsPlay();
    expect(game.getWallet()).toMatchObject({ free: false, tries: 4 });
    expect(had).toBe(6);
  });
  it("a reading of the state while the reels run does not tell what is coming", async () => {
    server.answers[SPIN] = [{ body: reelsStars(50) }];
    await reels.reelsPlay();
    player({ stars: 150, wallet: { play: 30, out: 120 } }, 4);
    await game.refresh();
    expect(numbers()).toEqual({ tries: 4, stars: 100, play: 30, out: 70, keys: 1 });
    reels.reelsPaid(50);
    expect(numbers()).toMatchObject({ stars: 150, out: 120 });
    // paid twice by mistake: nothing more comes
    reels.reelsPaid(50);
    expect(game.getWallet().stars).toBe(150);
  });
  it("won tries are counted when the reels stand", async () => {
    server.answers[SPIN] = [{ body: reelsTries(3) }];
    const show = await reels.reelsPlay();
    expect(show).toMatchObject({ lines: [{}], kind: "tries", tries: 3, amount: 3 });
    expect(game.getWallet().tries).toBe(4);
    player({}, 7);
    await game.refresh();
    expect(game.getWallet().tries).toBe(4);
    reels.reelsSeen();
    expect(game.getWallet().tries).toBe(7);
  });
  it("a won coupon is the player's discount when the reels stand", async () => {
    server.answers[SPIN] = [{ body: reelsSpin({ kind: "coupon", amount: 20 }, { discount: 20, coupon: true, offer: { percent: 20, left: 86_400, scope: "video" } }) }];
    await reels.reelsPlay();
    expect(game.getOffer()).toBeNull();
    reels.reelsSeen();
    expect(game.getOffer()?.pct).toBe(20);
  });
  it("what nobody said was seen is told when the reels rest, and before the next spin", async () => {
    server.answers[SPIN] = [{ body: reelsTries(1) }, { body: reelsStars(50, { play_id: 501 }) }, { body: reelsSpin({}, { play_id: 502, stars_balance: 150 }) }];
    await reels.reelsPlay();
    expect(reels.reelsWaits()).toBeNull();
    expect(game.getWallet().tries).toBe(5);
    await reels.reelsPlay();
    await reels.reelsPlay();
    expect(game.getWallet().stars).toBe(150);
  });
  it("the daily gift that comes with it waits for the home, once, and is in the numbers", async () => {
    server.answers[SPIN] = [{ body: reelsSpin({}, { streak_days: 3, streak_gift: { kind: "stars", amount: 7 }, stars_balance: 107 }) }];
    await reels.reelsPlay();
    expect(numbers()).toMatchObject({ stars: 107, play: 30, out: 77 });
    expect(game.takeStreakGift()).toMatchObject({ days: 3, kind: "stars", n: 7 });
    server.usual[LIST] = reelsList({ waits: [reelsVideos(1, { streak_days: 3, streak_gift: { kind: "stars", amount: 7 } })] });
    await reels.reelsEnter();
    expect(game.streakGift()).toBeNull();
  });
  it("a refusal spends nothing, and the numbers are read again before he is told", async () => {
    for (const code of ["no_tries", "no_stars", "price_changed", "reels_off", "nothing_to_win"] as const) {
      server.sent.length = 0;
      server.answers[SPIN] = [{ status: REFUSED[code], body: refusal(code) }];
      await expect(reels.reelsPlay()).rejects.toMatchObject({ code, message: `отказ: ${code}` });
      expect(asked("/api/state"), code).toBe(1);
      expect(numbers()).toMatchObject({ tries: 5, stars: 100 });
      expect(game.unsettled()).toBe(false);
    }
  });
  it("«too often» is asked again after a second, twice at the most", async () => {
    const no = { status: 429, body: refusal("too_often") };
    server.answers[SPIN] = [no, { body: reelsSpin() }];
    const one = reels.reelsPlay();
    await pass(1);
    expect(await one).toMatchObject({ play: 500 });
    server.answers[SPIN] = [no, no, no];
    const two = reels.reelsPlay();
    void two.catch(() => undefined);
    await pass(3);
    await expect(two).rejects.toMatchObject({ code: "too_often" });
    expect(asked(SPIN)).toBe(5);
    // the server may be busy with the very first of them: under a new number it would take a second ticket
    expect(new Set(bodies(SPIN).slice(2).map((b) => b!.request_id)).size, "one spin, one number").toBe(1);
  });
  it("an answer of another shape is a failure: nothing of it is written, the state is read", async () => {
    const say = vi.spyOn(console, "error").mockImplementation(() => undefined);
    server.answers[SPIN] = [{ body: reelsStars(50, { reels: { grid: [], lines: [] } }) }];
    await expect(reels.reelsPlay()).rejects.toMatchObject({ code: "network" });
    expect(numbers()).toMatchObject({ tries: 5, stars: 100 });
    expect(asked("/api/state")).toBe(1);
    expect(game.unsettled()).toBe(false);
    say.mockRestore();
  });
});

describe("a prize of a newer server", () => {
  it("costs one ticket like any other, and the numbers are read again", async () => {
    server.answers[SPIN] = [{ body: reelsSpin({ kind: "gold", amount: 5 }) }];
    expect(await reels.reelsPlay()).toMatchObject({ other: true, lines: [] });
    expect(game.getWallet().tries).toBe(4);
    await pass(0);
    expect(asked("/api/state")).toBe(1);
    expect(asked(SPIN)).toBe(1);
  });
});

describe("a spin whose answer was lost", () => {
  it("the server took the ticket: the same request brings it, and it waits for the reels to rest", async () => {
    server.answers[SPIN] = [lost, { body: reelsStars(50) }];
    server.usual[LIST] = made();
    player({ stars: 150, wallet: { play: 30, out: 120 } }, 4);
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    expect(game.unsettled()).toBe(true);
    await pass(1);
    const [a, b] = bodies(SPIN);
    expect(b).toEqual(a);
    expect(game.unsettled()).toBe(false);
    expect(game.getWallet().stars).toBe(150);
    // the reels take it: its stars are kept back until they have flown
    expect(take()).toMatchObject({ play: 500, stars: 50 });
    expect(game.getWallet().stars).toBe(100);
    reels.reelsPaid(50);
    expect(numbers()).toEqual({ tries: 4, stars: 150, play: 30, out: 120, keys: 1 });
    expect(reels.reelsWaits()).toBeNull();
  });
  it("its stars are not in the numbers while it is looked for", async () => {
    let answer = (): void => undefined;
    server.answers[SPIN] = [lost, { body: reelsStars(50), wait: new Promise((r) => (answer = r)) }];
    server.usual[LIST] = made();
    player({ stars: 150, wallet: { play: 30, out: 120 } }, 4);
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    await pass(5);
    expect(asked(SPIN)).toBe(2);
    expect(game.getWallet().stars).toBe(100);
    answer();
    await pass(0);
    expect(reels.reelsWaits()).toMatchObject({ play: 500, found: true });
  });
  it("the server did not take it: nothing is asked without a press, and the press sends the same request", async () => {
    server.answers[SPIN] = [lost, { body: reelsSpin() }];
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    await pass(30);
    expect(asked(SPIN)).toBe(1);
    expect(asked(LIST)).toBe(1);
    expect(reels.reelsWaits()).toBeNull();
    await reels.reelsPlay();
    const [a, b] = bodies(SPIN);
    expect(b).toEqual(a);
    expect(numbers()).toMatchObject({ tries: 4 });
  });
  it("it brought the gears too: it comes whole, not the gears alone", async () => {
    server.answers[SPIN] = [lost, { body: reelsTries(1, { reels: { ...(reelsTries(1).reels as object), gears: reelsGears({ offered: true }) } }) }];
    server.usual[LIST] = made({ gears: { round: 500, all: 8, step: 5 } });
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    await pass(1);
    expect(take()).toMatchObject({ play: 500, kind: "tries", catch: true });
    expect(game.getWallet().tries).toBe(4);
    reels.reelsSeen();
    expect(game.getWallet().tries).toBe(5);
    expect(take()).toBeNull();
  });
  it("a press while it is asked again gets it, and it comes once", async () => {
    let answer = (): void => undefined;
    server.answers[SPIN] = [lost, { body: reelsVideos(1), wait: new Promise((r) => (answer = r)) }];
    server.usual[LIST] = made();
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    await pass(1);
    const pressed = reels.reelsPlay();
    answer();
    expect(await pressed).toMatchObject({ play: 500, video: true });
    await pass(1);
    expect(reels.reelsWaits()).toBeNull();
    expect(asked(SPIN)).toBe(2);
  });
  it("a server that keeps failing is not asked without end", async () => {
    server.answers[SPIN] = Array.from({ length: 40 }, () => lost);
    server.usual[LIST] = made();
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    await pass(300);
    expect(asked(SPIN)).toBeLessThanOrEqual(6);
    expect(game.unsettled()).toBe(true);
    // he is back in the reels: it is looked for once more
    server.answers[SPIN] = [{ body: reelsStars(50) }];
    await reels.reelsEnter();
    await pass(1);
    expect(reels.reelsWaits()).toMatchObject({ play: 500, stars: 50 });
  });
  it("he left and is back before the answer: the reels before him take it, and what they show stays theirs", async () => {
    let answer = (): void => undefined;
    server.answers[SPIN] = [{ body: reelsStars(50, { play_id: 510 }), wait: new Promise((r) => (answer = r)) }];
    const left = reels.reelsPlay();
    server.usual[LIST] = reelsList({ waits: [reelsVideos(1)] });
    await reels.reelsEnter();
    expect(take()).toMatchObject({ play: 500, video: true });
    answer();
    // the reels he left pay nothing and put nothing away; those before him have not shown it yet, so the numbers do not tell of it
    reels.reelsPaid((await left).stars);
    expect(game.getWallet().stars).toBe(100);
    reels.reelsChosen();
    expect(take()).toMatchObject({ play: 510, stars: 50 });
    expect(game.getWallet().stars).toBe(100);
    reels.reelsPaid(50);
    expect(game.getWallet().stars).toBe(150);
  });
  it("found while he stands before the reels: the numbers do not tell of it ahead of them", async () => {
    server.answers[SPIN] = [lost, { body: reelsTries(3, { stars_balance: 100 }) }];
    server.usual[LIST] = made();
    player({}, 7);
    expect(reels.reelsWaits()).toBeNull();
    const seen: number[] = [];
    game.onWallet((w) => seen.push(w.tries));
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    await pass(1);
    // the frames until the machine rests ask again and again
    for (let i = 0; i < 3; i++) expect(reels.reelsWaits()).toMatchObject({ play: 500, tries: 3 });
    expect(take()).toMatchObject({ tries: 3 });
    expect(Math.max(...seen)).toBeLessThanOrEqual(5);
    reels.reelsSeen();
    expect(game.getWallet().tries).toBe(7);
  });
  it("found, and he goes before the reels show it: the home's numbers have it", async () => {
    server.answers[SPIN] = [lost, { body: reelsStars(50) }];
    server.usual[LIST] = made();
    player({ stars: 150, wallet: { play: 30, out: 120 } }, 4);
    expect(reels.reelsWaits()).toBeNull();
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    await pass(1);
    expect(game.getWallet().stars).toBe(100);
    reels.reelsLeft();
    expect(numbers()).toMatchObject({ tries: 4, stars: 150, out: 120 });
    // and he comes back: the reels show it, its stars fly once
    await reels.reelsEnter();
    expect(take()).toMatchObject({ play: 500, stars: 50 });
    expect(game.getWallet().stars).toBe(100);
    reels.reelsPaid(50);
    expect(game.getWallet().stars).toBe(150);
  });
});

describe("the way in", () => {
  it("what waits comes to him, the oldest first, for no ticket and once", async () => {
    server.usual[LIST] = reelsList({ waits: [reelsVideos(1), reelsSale({}, { play_id: 503 })], gears: { round: 502, all: 8, step: 5 } });
    expect(await reels.reelsEnter()).toBe("in");
    expect(take()).toMatchObject({ play: 500, video: true });
    server.answers[CHEST] = [{ body: { outcome: "one", chest: 0, keys: 1, tries: 5, rest: "taken", taken: [0, 1, 2] } }];
    await game.chooseChests("some", { chests: [0, 1, 2], price: 6, play: 500 });
    reels.reelsChosen();
    expect(take()).toMatchObject({ play: 502, catch: true, lines: [], video: false });
    reels.reelsCaught(3);
    expect(take()).toMatchObject({ play: 503, sale: 25 });
    expect(reels.reelsWaits()).toBeNull();
    // an older list comes back: nothing of it is shown again
    await reels.reelsReturn(() => false);
    expect(reels.reelsWaits()).toBeNull();
    expect(changing()).toEqual([CHEST]);
    expect(game.getWallet().tries).toBe(5);
  });
  it("he left the prize before he saw it: it waits, and its stars are his", async () => {
    server.answers[SPIN] = [{ body: reelsStars(50, { reels: { ...(reelsStars(50).reels as object), gears: reelsGears({ offered: true }) } }) }];
    const show = await reels.reelsPlay();
    reels.reelsPaid(show.stars);
    reels.reelsKeep({ ...show, stars: 0, lines: [] });
    expect(game.getWallet().stars).toBe(150);
    expect(take()).toMatchObject({ play: 500, stars: 0, catch: true });
    expect(game.getWallet().stars).toBe(150);
    expect(reels.reelsWaits()).toBeNull();
  });
  it("closed to him: he is let in for a prize that waits, and else told", async () => {
    server.usual[LIST] = reelsClosed();
    expect(await reels.reelsEnter()).toBe("off");
    server.usual[LIST] = reelsClosed([reelsVideos(1)]);
    expect(await reels.reelsEnter()).toBe("in");
    expect(reels.reelsWaits()).toMatchObject({ play: 500, video: true });
  });
  it("does not wait for a slow server; what it says later comes all the same", async () => {
    let answer = (): void => undefined;
    server.answers[LIST] = [{ body: reelsList({ waits: [reelsVideos(1)] }), wait: new Promise((r) => (answer = r)) }];
    const way = reels.reelsEnter();
    await pass(4);
    expect(await way).toBe("in");
    expect(reels.reelsWaits()).toBeNull();
    answer();
    await pass(0);
    expect(reels.reelsWaits()).toMatchObject({ play: 500 });
    server.answers[LIST] = [{ status: 500, body: null }];
    expect(await reels.reelsEnter()).toBe("in");
  });
  it("the prize he stands on is over when the server's time is", async () => {
    server.usual[LIST] = reelsList({ waits: [reelsVideos(1)] });
    await reels.reelsEnter();
    expect(reels.reelsOver()).toBe(false);
    take();
    expect(reels.reelsOver()).toBe(false);
    await pass(15 * 60 + 1);
    expect(reels.reelsOver()).toBe(true);
  });
  it("he left a video and is back after its time: he hears of it once, though the server has it no more", async () => {
    server.answers[SPIN] = [{ body: reelsVideos(1) }];
    const show = await reels.reelsPlay();
    reels.reelsKeep(show);
    server.usual[LIST] = reelsList();
    await pass(15 * 60 + 1);
    await reels.reelsEnter();
    await reels.reelsReturn(() => false);
    expect(take()).toMatchObject({ play: 500, lapsed: true, video: false });
    await reels.reelsEnter();
    expect(reels.reelsWaits()).toBeNull();
  });
  it("a visit in between does not start its time anew", async () => {
    server.answers[SPIN] = [{ body: reelsVideos(1) }];
    reels.reelsKeep(await reels.reelsPlay());
    server.usual[LIST] = reelsList({ waits: [reelsVideos(1)] });
    await pass(8 * 60);
    await reels.reelsEnter();
    server.usual[LIST] = reelsList();
    await pass(8 * 60);
    await reels.reelsEnter();
    expect(take()).toMatchObject({ play: 500, lapsed: true });
  });
  it("he left a video and chose on another device in time: nothing is told", async () => {
    server.answers[SPIN] = [{ body: reelsVideos(1) }];
    reels.reelsKeep(await reels.reelsPlay());
    server.usual[LIST] = reelsList();
    await reels.reelsEnter();
    expect(reels.reelsWaits()).toBeNull();
  });
  it("what can be won is known from the way in on, and a closed game does not take it away", async () => {
    expect(reels.reelsPrizes()).toEqual([]);
    await reels.reelsEnter();
    const all = reels.reelsPrizes();
    expect(all.map((p) => [p.symbol, p.kind])).toEqual([["horse", "stars"], ["orb", "videos"]]);
    server.usual[LIST] = reelsClosed();
    await reels.reelsEnter();
    expect(reels.reelsPrizes()).toBe(all);
  });
  it("a prize the reels cannot show is left to the server, a broken one spoils nothing", async () => {
    const say = vi.spyOn(console, "error").mockImplementation(() => undefined);
    server.usual[LIST] = reelsList({ waits: [reelsTries(5), { play_id: 501 }, reelsVideos(1, { play_id: 502 })] });
    await reels.reelsEnter();
    expect(take()).toMatchObject({ play: 502 });
    expect(reels.reelsWaits()).toBeNull();
    say.mockRestore();
  });
  it("the gift of a spin he did not see to the end is told on the home, once", async () => {
    const gift = (id: number, days: number) => reelsVideos(1, { play_id: id, streak_days: days, streak_gift: { kind: "try", amount: 1 } });
    server.usual[LIST] = reelsList({ waits: [gift(500, 3), gift(501, 4)] });
    await reels.reelsEnter();
    expect(game.takeStreakGift()).toMatchObject({ days: 3 });
    await reels.reelsEnter();
    expect(game.takeStreakGift()).toMatchObject({ days: 4 });
    await reels.reelsEnter();
    expect(game.streakGift()).toBeNull();
  });
  it("the card: open to him, or something waits; never by an older server", async () => {
    expect(game.reelsOpen()).toBe(true);
    for (const [state, is] of [[{ reels: false, reels_waits: true }, true], [{ reels: false, reels_waits: false }, false], [{ reels: undefined, reels_waits: undefined }, false]] as const) {
      player(state);
      await game.refresh();
      expect(game.reelsOpen(), JSON.stringify(state)).toBe(is);
    }
  });
});

describe("the return to the app", () => {
  it("the numbers and what waits are read again, not while a win is shown", async () => {
    await pass(5);
    expect(await reels.reelsReturn(() => true)).toBe("in");
    expect(server.sent).toEqual([]);
    server.usual[LIST] = reelsList({ waits: [reelsVideos(1)] });
    expect(await reels.reelsReturn(() => false)).toBe("in");
    expect(asked("/api/state")).toBe(1);
    expect(reels.reelsWaits()).toMatchObject({ play: 500 });
  });
  it("they were closed meanwhile: he is told so", async () => {
    server.usual[LIST] = reelsClosed();
    expect(await reels.reelsReturn(() => false)).toBe("off");
  });
});

describe("one won video", () => {
  it("its chests are the spin's own, wherever he played since; chosen, it waits no more", async () => {
    server.answers[SPIN] = [{ body: reelsVideos(1) }];
    expect(await reels.reelsPlay()).toMatchObject({ play: 500, video: true, chests: { count: 3, price: 6 } });
    server.sent.length = 0;
    server.answers[CHEST] = [{ body: { outcome: "one", chest: 2, keys: 1, tries: 1, rest: "held", taken: [0, 2] } }];
    expect(await game.chooseChests("some", { chests: [0, 2], price: 3, play: 500 })).toMatchObject({ taken: [0, 2], tries: 1 });
    expect(bodies(CHEST)).toEqual([{ play_id: 500, action: "some", chest: null, chests: [0, 2], price: 3 }]);
    expect(game.getWallet().tries).toBe(1);
    reels.reelsChosen();
    server.usual[LIST] = reelsList({ waits: [reelsVideos(1)] });
    await reels.reelsReturn(() => false);
    expect(reels.reelsWaits(), "an older list does not bring it back").toBeNull();
  });
  it("left without a choice it waits for him with its chests", async () => {
    server.answers[SPIN] = [{ body: reelsVideos(1) }];
    reels.reelsKeep(await reels.reelsPlay());
    expect(take()).toMatchObject({ play: 500, video: true, chests: { count: 3 } });
  });
});

describe("several won videos", () => {
  const won = async (): Promise<void> => {
    server.answers[SPIN] = [{ body: reelsVideos(5) }];
    await reels.reelsPlay();
  };
  const ALL = [1, 2, 3, 4, 5];
  it("kept, sold: the server hears of each, and the keys are counted when it says so", async () => {
    for (const [fate, sell, answered, came] of [["keep", [], { keys: 1, sold: 0, kept: 5 }, "kept"], ["sell", ALL, { keys: 6, sold: 5, kept: 0 }, "sold"]] as const) {
      await won();
      server.sent.length = 0;
      let answer = (): void => undefined;
      server.answers[CHOOSE] = [{ body: answered, wait: new Promise((r) => (answer = r)) }];
      const before = game.getWallet().keys, end = reels.reelsFate(fate);
      expect(game.getWallet().keys).toBe(before);
      expect(game.unsettled()).toBe(true);
      answer();
      expect(await end).toBe(came);
      expect(bodies(CHOOSE)).toEqual([{ play_id: 500, sell }]);
      expect(game.getWallet().keys).toBe(answered.keys);
      expect(game.unsettled()).toBe(false);
    }
  });
  it("chosen already on another device: the first choice is what came of it", async () => {
    await won();
    server.answers[CHOOSE] = [{ body: { keys: 1, sold: 0, kept: 5 } }];
    expect(await reels.reelsFate("sell")).toBe("kept");
    expect(game.getWallet().keys).toBe(1);
  });
  it("the time was over: the videos are in the chat, no key", async () => {
    await won();
    server.answers[CHOOSE] = [{ status: 400, body: { error: "notice", message: "Время выбора вышло: видео уже отправлены в чат." } }];
    expect(await reels.reelsFate("sell")).toBe("late");
    expect(game.getWallet().keys).toBe(1);
    expect(game.unsettled()).toBe(false);
  });
  it("a lost answer: the same choice is sent when the server is back", async () => {
    await won();
    server.answers[CHOOSE] = [lost, { body: { keys: 6, sold: 5, kept: 0 } }];
    const end = reels.reelsFate("sell");
    await pass(1);
    expect(await end).toBe("sold");
    const [a, b] = bodies(CHOOSE);
    expect(b).toEqual(a);
    expect(game.getWallet().keys).toBe(6);
  });
});

describe("a won discount", () => {
  beforeEach(async () => {
    server.answers[SPIN] = [{ body: reelsSale() }];
    await reels.reelsPlay();
    server.sent.length = 0;
  });
  const bought = (taken: number[], left: number) => ({ body: saleBody({ state: taken.length === 3 ? "done" : "rest", bought: taken.length, taken, tries: left }) });
  it("its prices are the server's", () => {
    expect(reels.reelsSale(25)).toEqual({ full: 3, unit: 2, taken: [] });
  });
  it("some of the chests, then the rest; success is what the server says was bought", async () => {
    server.answers[SALE] = [bought([0, 2], 0), bought([0, 1, 2], 0)];
    expect(await reels.reelsBuyChests([0, 2], 4)).toBe("bought");
    expect(reels.reelsSale(25).taken).toEqual([0, 2]);
    expect(game.getWallet().tries).toBe(0);
    expect(await reels.reelsBuyChests([1], 2)).toBe("bought");
    expect(bodies(SALE)).toEqual([{ play_id: 500, action: "some", chest: null, chests: [0, 2], price: 2 }, { play_id: 500, action: "rest", chest: null, price: 2 }]);
    reels.reelsSaleClosed();
    expect(asked(SALE)).toBe(2);
  });
  it("all three at once", async () => {
    server.answers[SALE] = [bought([0, 1, 2], 10)];
    expect(await reels.reelsBuyChests([0, 1, 2], 6)).toBe("bought");
    expect(bodies(SALE)).toEqual([{ play_id: 500, action: "all", chest: null, price: 2 }]);
  });
  it("not enough tries: the wallet is read again when the page thought there were", async () => {
    server.answers[SALE] = [{ status: 400, body: refusal("no_tries") }, { status: 400, body: refusal("no_tries") }];
    expect(await reels.reelsBuyChests([0], 2)).toBe("short");
    expect(asked("/api/state")).toBe(1);
    expect(await reels.reelsBuyChests([0, 1, 2], 6)).toBe("short");
    expect(asked("/api/state")).toBe(1);
  });
  it("the offer is over: nothing was bought, and it is told apart", async () => {
    server.answers[SALE] = [{ body: saleBody({ state: "done", tries: 5 }) }];
    expect(await reels.reelsBuyChests([0], 2)).toBe("gone");
    expect(await reels.reelsBuyChests([0], 2)).toBe("gone");
    expect(asked(SALE)).toBe(1);
  });
  it("a lost answer, bought: the list says so, and nothing is bought twice", async () => {
    server.answers[SALE] = [lost];
    server.usual[LIST] = reelsList({ waits: [reelsSale({ state: "rest", bought: 1, taken: [1] })] });
    player({}, 3);
    expect(await reels.reelsBuyChests([1], 2)).toBe("bought");
    expect(asked(SALE)).toBe(1);
    expect(game.getWallet().tries).toBe(3);
    expect(game.unsettled()).toBe(false);
  });
  it("a lost answer, all bought: the discount is over, and the same request says how many", async () => {
    server.answers[SALE] = [lost, bought([0, 1, 2], 0)];
    expect(await reels.reelsBuyChests([0, 1, 2], 6)).toBe("bought");
    const [a, b] = bodies(SALE);
    expect(b).toEqual(a);
  });
  it("a lost answer, not bought: he is told, and may choose anew", async () => {
    server.answers[SALE] = [lost, bought([2], 3)];
    server.usual[LIST] = reelsList({ waits: [reelsSale()] });
    await expect(reels.reelsBuyChests([1], 2)).rejects.toMatchObject({ status: 500 });
    expect(await reels.reelsBuyChests([2], 2)).toBe("bought");
    expect(bodies(SALE).map((b) => b.chests)).toEqual([[1], [2]]);
  });
  it("the server stayed away: the next press learns first what came of the last one", async () => {
    server.answers[SALE] = [lost];
    server.answers[LIST] = [{ status: 500, body: null }];
    await expect(reels.reelsBuyChests([1], 2)).rejects.toMatchObject({ status: 500 });
    expect(game.unsettled()).toBe(true);
    server.usual[LIST] = reelsList({ waits: [reelsSale({ state: "rest", bought: 1, taken: [1] })] });
    // other chests than those: they are not bought in their place
    expect(await reels.reelsBuyChests([0, 2], 4)).toBe("changed");
    expect(reels.reelsSale(25).taken).toEqual([1]);
    expect(asked(SALE)).toBe(1);
    server.answers[SALE] = [bought([0, 1, 2], 0)];
    expect(await reels.reelsBuyChests([0, 2], 4)).toBe("bought");
  });
  it("closed with chests left: they go back, and it does not come again", async () => {
    server.answers[SALE] = [{ body: saleBody({ state: "done", tries: 5 }) }];
    reels.reelsSaleClosed();
    await pass(0);
    expect(bodies(SALE)).toEqual([{ play_id: 500, action: "skip", chest: null }]);
    server.usual[LIST] = reelsList({ waits: [reelsSale()] });
    await reels.reelsEnter();
    expect(reels.reelsWaits()).toBeNull();
  });
  it("he left it and is back: the chests bought before are known", async () => {
    server.usual[LIST] = reelsList({ waits: [reelsSale({ state: "rest", bought: 1, taken: [1] })] });
    await reels.reelsEnter();
    expect(take()).toMatchObject({ play: 500, sale: 25 });
    expect(reels.reelsSale(25)).toEqual({ full: 3, unit: 2, taken: [1] });
  });
});

describe("the gears", () => {
  const offered = { gears: reelsGears({ offered: true }) }, used = (n: number) => ({ gears: reelsGears({ used: n }) });
  it("what was caught goes with the next spin and no other, none too", async () => {
    server.answers[SPIN] = [{ body: reelsSpin(offered) }, { body: reelsSpin(used(3), { play_id: 501 }) }, { body: reelsSpin({}, { play_id: 502 }) }];
    expect(await reels.reelsPlay()).toMatchObject({ catch: true });
    reels.reelsCaught(3);
    expect(reels.reelsChance()).toBe(15);
    await reels.reelsPlay();
    expect(reels.reelsChance()).toBe(0);
    await reels.reelsPlay();
    expect(bodies(SPIN).map(({ round, caught }) => [round, caught])).toEqual([[undefined, undefined], [500, 3], [undefined, undefined]]);
    server.answers[SPIN] = [{ body: reelsSpin(offered, { play_id: 503 }) }, { body: reelsSpin(used(0), { play_id: 504 }) }];
    await reels.reelsPlay();
    reels.reelsCaught(0);
    expect(reels.reelsChance()).toBe(0);
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).toMatchObject({ round: 503, caught: 0 });
  });
  it("neither a reload nor a refusal takes the chance away; all of them make it sure", async () => {
    server.answers[SPIN] = [{ body: reelsSpin(offered) }, { status: 409, body: refusal("nothing_to_win") }];
    await reels.reelsPlay();
    reels.reelsCaught(8);
    await expect(reels.reelsPlay()).rejects.toMatchObject({ code: "nothing_to_win" });
    expect(reels.reelsChance()).toBe(100);
    server.usual[LIST] = reelsList({ gears: { round: 500, all: 8, step: 5 } });
    await start();
    await reels.reelsEnter();
    expect(reels.reelsWaits(), "they are not offered again").toBeNull();
    expect(reels.reelsChance()).toBe(100);
    server.answers[SPIN] = [{ body: reelsSpin(used(8), { play_id: 501 }) }];
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).toMatchObject({ round: 500, caught: 8 });
    await start();
    expect(reels.reelsChance()).toBe(0);
  });
  it("the round is gone: the chance goes, and the list is read again", async () => {
    server.answers[SPIN] = [{ body: reelsSpin(offered) }, { status: 409, body: refusal("gears_gone") }, { body: reelsSpin({}, { play_id: 501 }) }];
    await reels.reelsPlay();
    reels.reelsCaught(4);
    await expect(reels.reelsPlay()).rejects.toMatchObject({ code: "gears_gone" });
    expect(asked(LIST)).toBe(1);
    expect(reels.reelsChance()).toBe(0);
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).not.toHaveProperty("round");
  });
  it("the server knows of another round, or of none: what was caught for the old one goes; closed, it says nothing of it", async () => {
    server.answers[SPIN] = [{ body: reelsSpin(offered) }];
    await reels.reelsPlay();
    reels.reelsCaught(4);
    server.usual[LIST] = reelsClosed();
    await reels.reelsEnter();
    expect(reels.reelsChance()).toBe(20);
    server.usual[LIST] = reelsList();
    await reels.reelsEnter();
    expect(reels.reelsChance()).toBe(0);
  });
  it("a temporarily paused round keeps round id and caught count across reloads, skips ordinary spins, restores 100% without re-catching, and clears after use", async () => {
    server.answers[SPIN] = [{ body: reelsSpin(offered) }, { body: reelsSpin({}, { play_id: 501 }) }, { body: reelsSpin(used(8), { play_id: 502 }) }];
    await reels.reelsPlay();
    reels.reelsCaught(8);
    expect(reels.reelsChance()).toBe(100);

    // Server reports the same round as paused: chance drops to 0, ordinary spin sends no gears, survives reload
    server.usual[LIST] = reelsList({ gears: { round: 500, all: 8, step: 5, paused: true } });
    await start();
    await reels.reelsEnter();
    expect(reels.reelsChance()).toBe(0);
    expect(reels.reelsWaits()).toBeNull();
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).not.toHaveProperty("round");
    expect(bodies(SPIN).at(-1)).not.toHaveProperty("caught");

    // Second reload while still paused preserves round id & caught count
    await start();
    await reels.reelsEnter();
    expect(reels.reelsChance()).toBe(0);

    // Pause lifts: original 8/8 (100%) restores with no re-catching and is sent on the next spin
    server.usual[LIST] = reelsList({ gears: { round: 500, all: 8, step: 5 } });
    await start();
    await reels.reelsEnter();
    expect(reels.reelsChance()).toBe(100);
    expect(reels.reelsWaits()).toBeNull();
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).toMatchObject({ round: 500, caught: 8 });
    expect(reels.reelsChance()).toBe(0);

    // Consumed round (server now returns gears: null) never comes back after reload
    server.usual[LIST] = reelsList({ gears: null });
    await start();
    await reels.reelsEnter();
    expect(reels.reelsChance()).toBe(0);
  });
  it("a gears_paused refusal preserves caught gears instead of dropping them and lets ordinary spins continue", async () => {
    server.answers[SPIN] = [
      { body: reelsSpin(offered) },
      { status: REFUSED.gears_paused, body: refusal("gears_paused") },
      { body: reelsSpin({}, { play_id: 501 }) },
      { body: reelsSpin(used(8), { play_id: 502 }) },
    ];
    await reels.reelsPlay();
    reels.reelsCaught(8);
    server.usual[LIST] = reelsList({ gears: { round: 500, all: 8, step: 5, paused: true } });
    await expect(reels.reelsPlay()).rejects.toMatchObject({ code: "gears_paused" });
    expect(reels.reelsChance()).toBe(0);
    // Ordinary spin runs without gears while paused
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).not.toHaveProperty("round");
    // Unpause restores 100% without re-catching
    server.usual[LIST] = reelsList({ gears: { round: 500, all: 8, step: 5 } });
    await reels.reelsEnter();
    expect(reels.reelsChance()).toBe(100);
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).toMatchObject({ round: 500, caught: 8 });
  });
  it("an uncaught paused round does not open the catch mini-game until unpaused", async () => {
    server.usual[LIST] = reelsList({ gears: { round: 500, all: 8, step: 5, paused: true } });
    await reels.reelsEnter();
    expect(reels.reelsWaits()).toBeNull();
    server.usual[LIST] = reelsList({ gears: { round: 500, all: 8, step: 5 } });
    await reels.reelsEnter();
    expect(reels.reelsWaits()).toMatchObject({ play: 500, catch: true });
  });
  it("tracks shared tries zero-transitions across positive and zero refreshes", async () => {
    const startEpoch = game.triesZeroEpoch();
    // Positive-only changes keep the same epoch
    player({}, 10);
    await game.refresh();
    player({}, 3);
    await game.refresh();
    expect(game.triesZeroEpoch()).toBe(startEpoch);
    // Hitting 0 and refilling to 5 advances the epoch even outside Reels
    player({}, 0);
    await game.refresh();
    const atZero = game.triesZeroEpoch();
    expect(atZero).toBeGreaterThan(startEpoch);
    player({}, 5);
    await game.refresh();
    expect(game.triesZeroEpoch()).toBeGreaterThan(atZero);
  });
});

describe("the owner's practice", () => {
  beforeEach(async () => {
    server.state.admin = true;
    server.usual["/api/admin/practice"] = { peeks: [], chest_price: 120, video_stars: 90 };
    await start();
    await game.setPractice(true);
    server.sent.length = 0;
  });
  it("shares a slow practice request and updates only the open reels", async () => {
    const path = "/api/admin/practice", peeks = ["a.webp", "b.webp", "c.webp"];
    await game.practiceReady();
    expect(asked(path)).toBe(0);
    const { answer, come } = slow({ peeks });
    server.answers[path] = [answer];
    const req = game.practiceLoad();
    expect(game.practiceLoad()).toBe(req);
    const closed = vi.fn(), open = vi.fn();
    reels.reelsTeasePeeks(closed)();
    const stop = reels.reelsTeasePeeks(open);
    await come();
    await req;
    expect(asked(path)).toBe(1);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenLastCalledWith(peeks);
    stop();
  });
  it("retries a lost practice response once for all the windows, and accepts an empty list", async () => {
    const path = "/api/admin/practice";
    server.answers[path] = [{ status: 502, body: {} }, { body: { peeks: [] } }];
    await game.practiceLoad();
    await Promise.all([game.practiceReady(), game.practiceReady()]);
    await game.practiceReady();
    expect(asked(path)).toBe(2);
  });
  it("uses the three practice previews once each, including after a chest closes", async () => {
    const peeks = ["a.webp", "b.webp", "c.webp"], seen: (readonly string[])[] = [];
    server.usual["/api/admin/practice"] = { peeks, chest_price: 120, video_stars: 90 };
    await game.practiceLoad();
    const show = (urls: readonly string[]) => seen.push(urls);
    const stop = reels.reelsTeasePeeks(show);
    reels.renewTeasePeeks(show);
    expect(seen).toEqual([peeks, peeks]);
    stop();
  });
  it("nothing is asked, spent or won by the owner himself, whatever he does", async () => {
    const before = numbers();
    expect(await reels.reelsEnter()).toBe("in");
    for (let i = 0; i < 8; i++) {
      const s = await reels.reelsPlay();
      reels.reelsSeen();
      if (s.stars) reels.reelsPaid(s.stars);
      if (s.video) expect(await reels.reelsFate("sell")).toBe("sold");
      if (s.sale) {
        expect(await reels.reelsBuyChests([0, 1], 1e6)).toBe("bought");
        reels.reelsSaleClosed();
      }
      if (s.catch) reels.reelsCaught(5);
      expect(reels.reelsWaits()).toBeNull();
    }
    expect(await reels.reelsReturn(() => false)).toBe("in");
    await pass(60);
    expect(server.sent.map((x) => x.path).filter((p) => p !== "/api/state")).toEqual([]);
    expect(numbers()).toEqual(before);
  });
  it("he has tickets for it when his own are over", async () => {
    player({ admin: true }, 0);
    await game.refresh();
    expect(game.getWallet().tries).toBe(0);
    expect(reels.reelsWallet().tries).toBe(1);
    expect(await reels.reelsPlay()).toMatchObject({ grid: expect.any(Array) });
    expect(game.getWallet().tries).toBe(0);
  });
  it("a made-up player pays and wins with his made-up numbers", async () => {
    await game.setPretend({ tries: 3, play: 200, out: 0, keys: 0 });
    const s = await reels.reelsPlay();
    expect(game.getWallet().tries).toBe(2);
    reels.reelsPaid(s.stars);
    expect(numbers()).toMatchObject({ stars: 200 + s.stars, out: s.stars });
    expect(await reels.reelsFate("sell")).toBe("sold");
    expect(game.getWallet().keys).toBe(1);
    expect(reels.reelsSale(25)).toEqual({ full: 3, unit: 2, taken: [] });
    expect(changing()).toEqual([]);
  });
});
