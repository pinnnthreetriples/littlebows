// «Барабаны» when the page does not know everything (services/reels.ts, the made-up server): an answer that comes late or never, another device
// that plays at the same time, a player who has left and is back. Nothing is spent without a press, nothing won is lost or told too soon.
import { describe, expect, it } from "vitest";
import { reelsGears, reelsList, reelsSale, reelsSpin, reelsStars, reelsTries, reelsVideos, refusal, saleBody } from "../bot/reels";
import { bodies, playBody, server } from "./game-server";
import { asked, game, LIST, lost, made, numbers, pass, player, reels, SALE, setUp, slow, SPIN, start, take } from "./reels-game";

setUp();

it("late previews replace the empty list and a later withdrawal clears them", async () => {
  const urls = ["/next/peek/new.webp"], seen: (readonly string[])[] = [];
  const { answer, come } = slow(reelsList({ tease_peeks: urls }));
  server.answers[LIST] = [answer];
  const way = reels.reelsEnter();
  await pass(4);
  expect(await way).toBe("in");
  const stop = reels.reelsTeasePeeks((pieces) => seen.push(pieces));
  expect(seen).toEqual([[]]);
  await come();
  expect(seen).toEqual([[], urls]);
  reels.reelsPrizesAnew();
  await pass(0);
  expect(seen).toEqual([[], urls, []]);
  stop();
  reels.reelsPrizesAnew();
  await pass(0);
  expect(seen).toHaveLength(3);
});
const offered = { gears: reelsGears({ offered: true }) }, all = { round: 500, all: 8, step: 5 };

describe("he left during a slow spin and is back before its answer", () => {
  it("the won video comes once, and the choice is of the reels before him", async () => {
    const { answer, come } = slow(reelsVideos(1));
    server.answers[SPIN] = [answer];
    server.usual[LIST] = made({ waits: [reelsVideos(1)] });
    const left = reels.reelsPlay(), way = reels.reelsEnter();
    await pass(4);
    expect(await way).toBe("in");
    await come();
    expect(asked(SPIN), "the request on its way is not sent again").toBe(1);
    // the reels he left have nothing to pay and nothing to put away
    const old = await left;
    expect(old).toMatchObject({ play: 500, stars: 0, video: false, sale: 0, catch: false, lines: [] });
    expect(take()).toMatchObject({ play: 500, video: true });
    reels.reelsKeep({ ...old, video: true });
    reels.reelsChosen();
    expect(reels.reelsWaits()).toBeNull();
  });
  it("what he left before the answer is not put away over the same prize that has come to him since", async () => {
    server.answers[SPIN] = [{ body: reelsVideos(1) }];
    const left = await reels.reelsPlay();
    server.usual[LIST] = reelsList({ waits: [reelsVideos(1)] });
    await reels.reelsEnter();
    expect(take()).toMatchObject({ play: 500, video: true });
    reels.reelsKeep(left);
    expect(reels.reelsWaits(), "it does not come a second time").toBeNull();
    reels.reelsChosen();
    expect(reels.reelsWaits()).toBeNull();
  });
});

describe("what a spin won is told when it is seen", () => {
  it("nobody hears of its stars or its tries before that", async () => {
    server.answers[SPIN] = [{ body: reelsStars(250) }, { body: reelsTries(3, { play_id: 501, tries: 6, stars_balance: 350 }) }];
    const heard: { stars: number; tries: number }[] = [];
    game.onWallet(({ stars, tries }) => heard.push({ stars, tries }));
    await reels.reelsPlay();
    expect(heard.length).toBeGreaterThan(0);
    expect(new Set(heard.map((w) => w.stars))).toEqual(new Set([100]));
    reels.reelsPaid(250);
    heard.length = 0;
    await reels.reelsPlay();
    expect(new Set(heard.map((w) => w.tries))).toEqual(new Set([3]));
  });
});

describe("a lost spin is asked for again only when the server names it", () => {
  const nothing = async (): Promise<void> => {
    await pass(30);
    await reels.reelsEnter();
    await reels.reelsReturn(() => false);
    await pass(30);
    expect(asked(SPIN)).toBe(1);
    expect(reels.reelsWaits()).toBeNull();
  };
  const lose = async (): Promise<void> => {
    server.answers[SPIN] = [lost, { body: reelsSpin() }];
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
  };
  it("he spun the wheel since: the ticket was the wheel's", async () => {
    await lose();
    server.answers["/api/play"] = [{ body: playBody({ tries: 4, stars_balance: 100 }) }];
    await game.spin();
    player({}, 4);
    await nothing();
  });
  it("another device used a ticket: its spin is the last one", async () => {
    server.usual[LIST] = reelsList({ last: "another-device" });
    player({}, 4);
    await lose();
    await nothing();
  });
  it("an older server says nothing of it: the next press asks", async () => {
    const { last: _, ...older } = reelsList();
    server.usual[LIST] = older;
    player({}, 4);
    await lose();
    await nothing();
    await reels.reelsPlay();
    const [a, b] = bodies(SPIN);
    expect(b).toEqual(a);
  });
  it("the list fails too: it is asked again until the server is back", async () => {
    server.answers[LIST] = [lost, lost];
    server.usual[LIST] = made();
    server.answers[SPIN] = [lost, { body: reelsStars(50) }];
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    await pass(10);
    expect(asked(SPIN)).toBe(2);
    expect(take()).toMatchObject({ play: 500, stars: 50 });
  });
  it("a list that was on its way when it was asked does not count", async () => {
    const { answer, come } = slow(reelsList());
    server.answers[LIST] = [answer];
    server.usual[LIST] = made();
    server.answers[SPIN] = [lost, { body: reelsVideos(1) }];
    void reels.reelsEnter();
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    await pass(1);
    expect(asked(SPIN)).toBe(2);
    await come();
    expect(reels.reelsWaits()).toMatchObject({ play: 500, video: true });
  });
});

describe("a list that is older than what the page knows", () => {
  it("the gears of a spin made since do not jump out again", async () => {
    server.answers[SPIN] = [{ body: reelsSpin(offered) }];
    await reels.reelsPlay();
    reels.reelsCaught(8);
    await start();
    const { answer, come } = slow(reelsList({ gears: all, gears_next: 3 }));
    server.answers[LIST] = [answer];
    server.usual[LIST] = reelsList({ gears_next: 3 });
    const way = reels.reelsEnter();
    await pass(4);
    expect(await way).toBe("in");
    server.answers[SPIN] = [{ body: reelsSpin({ gears: reelsGears({ used: 8, added: true }) }, { play_id: 501 }) }, { body: reelsSpin({}, { play_id: 502 }) }];
    await reels.reelsPlay();
    await come();
    expect(reels.reelsWaits()).toBeNull();
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).not.toHaveProperty("round");
  });
  it("the chance he has caught since stays", async () => {
    const { answer, come } = slow(reelsList());
    server.answers[LIST] = [answer];
    server.usual[LIST] = reelsList({ gears: all });
    void reels.reelsEnter();
    server.answers[SPIN] = [{ body: reelsSpin(offered) }];
    await reels.reelsPlay();
    reels.reelsCaught(8);
    await come();
    expect(reels.reelsChance()).toBe(100);
    expect(reels.reelsWaits()).toBeNull();
  });
  it("the video he has left since waits for him", async () => {
    const { answer, come } = slow(reelsList());
    server.answers[LIST] = [answer];
    server.usual[LIST] = reelsList({ waits: [reelsVideos(1)] });
    void reels.reelsEnter();
    server.answers[SPIN] = [{ body: reelsVideos(1) }];
    reels.reelsKeep(await reels.reelsPlay());
    await come();
    expect(take()).toMatchObject({ play: 500, video: true });
  });
  it("he spins faster than the lists come: they are not asked for without end, and what waited before comes all the same", async () => {
    const late = Array.from({ length: 10 }, () => slow(reelsList({ waits: [reelsVideos(1, { play_id: 490 })] })));
    server.answers[LIST] = late.map((l) => l.answer);
    server.answers[SPIN] = late.map((_, n) => ({ body: reelsSpin({}, { play_id: 500 + n }) }));
    void reels.reelsEnter();
    for (const { come } of late) {
      await reels.reelsPlay();
      await come();
    }
    expect(asked(LIST)).toBeLessThanOrEqual(3);
    expect(reels.reelsWaits()).toMatchObject({ play: 490, video: true });
  });
});

describe("the gears he has caught", () => {
  it("stay for the next spin when a press brings a lost spin that was made before them", async () => {
    server.answers[SPIN] = Array.from({ length: 20 }, () => lost);
    server.usual[LIST] = made({ gears: all });
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    void reels.reelsEnter();
    await pass(60);
    expect(take()).toMatchObject({ play: 500, catch: true });
    reels.reelsCaught(5);
    server.answers[SPIN] = [{ body: reelsSpin(offered) }, { body: reelsSpin({ gears: reelsGears({ used: 5 }) }, { play_id: 501 }) }];
    await reels.reelsPlay();
    expect(reels.reelsChance()).toBe(25);
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).toMatchObject({ round: 500, caught: 5 });
    expect(reels.reelsChance()).toBe(0);
  });
});

describe("the gears of a round he does not have any more", () => {
  it("another device used them and a ticket: the numbers are read too", async () => {
    server.answers[SPIN] = [{ body: reelsSpin(offered) }, { status: 409, body: refusal("gears_gone") }];
    await reels.reelsPlay();
    reels.reelsCaught(4);
    player({}, 3);
    await expect(reels.reelsPlay()).rejects.toMatchObject({ code: "gears_gone" });
    expect(game.getWallet().tries).toBe(3);
  });
  it("another device used them and was offered the next: that one comes at the return", async () => {
    server.answers[SPIN] = [{ body: reelsSpin(offered) }];
    await reels.reelsPlay();
    reels.reelsCaught(4);
    server.usual[LIST] = reelsList({ gears: { ...all, round: 504 }, gears_next: 4 });
    await reels.reelsReturn(() => false);
    expect(reels.reelsChance()).toBe(0);
    expect(take()).toMatchObject({ play: 504, catch: true });
  });
  it("his spin with them was lost, and he has caught the next ones since: those stay when it comes", async () => {
    server.answers[SPIN] = [{ body: reelsSpin(offered) }, ...Array.from({ length: 20 }, () => lost)];
    await reels.reelsPlay();
    reels.reelsCaught(4);
    await expect(reels.reelsPlay()).rejects.toMatchObject({ status: 500 });
    server.usual[LIST] = reelsList({ gears: { ...all, round: 504 }, gears_next: 4, last: "the other device's" });
    await reels.reelsReturn(() => false);
    expect(take()).toMatchObject({ play: 504, catch: true });
    reels.reelsCaught(8);
    server.answers[SPIN] = [{ body: reelsSpin({ gears: reelsGears({ used: 4 }) }, { play_id: 501 }) }, { body: reelsSpin({ gears: reelsGears({ used: 8 }) }, { play_id: 505 }) }];
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1), "the lost one, as it was").toMatchObject({ round: 500, caught: 4 });
    expect(reels.reelsChance()).toBe(100);
    await reels.reelsPlay();
    expect(bodies(SPIN).at(-1)).toMatchObject({ round: 504, caught: 8 });
    expect(reels.reelsChance()).toBe(0);
  });
});

describe("a discount that is open on two devices", () => {
  const open = async (): Promise<void> => {
    server.answers[SPIN] = [{ body: reelsSale() }];
    await reels.reelsPlay();
  };
  /** the other one has bought the chest 1 */
  const other = { body: saleBody({ state: "rest", bought: 1, taken: [1], tries: 3 }) };
  it("chests the server did not sell are not shown as bought", async () => {
    await open();
    for (const chests of [[0, 1], [0, 1, 2]]) {
      server.answers[SALE] = [other];
      expect(await reels.reelsBuyChests(chests, 2 * chests.length), String(chests)).toBe("changed");
      expect(reels.reelsSale(25).taken).toEqual([1]);
    }
    expect(game.getWallet().tries).toBe(3);
    server.answers[SALE] = [{ body: saleBody({ state: "done", bought: 3, taken: [0, 1, 2], tries: 0 }) }];
    expect(await reels.reelsBuyChests([0, 2], 4)).toBe("bought");
  });
  it("the very chest that the other device has bought is his", async () => {
    await open();
    server.answers[SALE] = [other];
    expect(await reels.reelsBuyChests([1], 2)).toBe("bought");
  });
  it("his answer was lost, and only the other device's chest was sold: he is told, and may choose anew", async () => {
    await open();
    server.answers[SALE] = [lost, { body: saleBody({ state: "rest", bought: 2, taken: [0, 1], tries: 0 }) }];
    server.usual[LIST] = reelsList({ waits: [reelsSale({ state: "rest", bought: 1, taken: [1] })] });
    expect(await reels.reelsBuyChests([0], 2)).toBe("changed");
    expect(reels.reelsSale(25).taken).toEqual([1]);
    expect(await reels.reelsBuyChests([0], 2)).toBe("bought");
  });
  it("his answer was lost while an older list was on its way: that one does not say what he bought", async () => {
    const [before, meanwhile] = [slow(reelsList()), slow(reelsList({ waits: [reelsSale()] }))];
    server.answers[LIST] = [before.answer, meanwhile.answer];
    server.usual[LIST] = reelsList({ waits: [reelsSale({ state: "rest", bought: 1, taken: [0] })] });
    void reels.reelsEnter();
    await open();
    await before.come();
    server.answers[SALE] = [lost];
    const buying = reels.reelsBuyChests([0], 2);
    void buying.catch(() => undefined);
    await pass(0);
    await meanwhile.come();
    expect(await buying).toBe("bought");
    expect(asked(SALE)).toBe(1);
  });
  it("closed there: here nothing is bought any more", async () => {
    await open();
    server.answers[SALE] = [{ body: saleBody({ state: "done", bought: 1, taken: [1], tries: 3 }) }];
    expect(await reels.reelsBuyChests([0, 2], 4)).toBe("gone");
  });
});

describe("a discount closed while a purchase is in doubt", () => {
  it("the doubt ends, and the numbers are what the server says", async () => {
    server.answers[SPIN] = [{ body: reelsSale() }];
    await reels.reelsPlay();
    server.answers[SALE] = [lost, { body: saleBody({ state: "done", bought: 1, taken: [1], tries: 3 }) }];
    server.answers[LIST] = [lost];
    await expect(reels.reelsBuyChests([1], 2)).rejects.toMatchObject({ status: 500 });
    expect(numbers()).toMatchObject({ tries: 4 });
    expect(game.unsettled()).toBe(true);
    player({}, 3);
    reels.reelsSaleClosed();
    await pass(1);
    expect(bodies(SALE).map((b) => b.action)).toEqual(["some", "skip"]);
    expect(numbers()).toMatchObject({ tries: 3 });
    expect(game.unsettled()).toBe(false);
  });
});

describe("how soon the gears may come again", () => {
  it("the server says it at the way in and with every spin", async () => {
    expect(reels.reelsGearsNext(), "nothing is known yet").toBeNull();
    server.usual[LIST] = reelsList({ gears_next: 2 });
    await reels.reelsEnter();
    expect(reels.reelsGearsNext()).toBe(2);
    server.answers[SPIN] = [{ body: reelsSpin({ gears: reelsGears({ next: 1 }) }) }, { body: reelsSpin(offered, { play_id: 501 }) }, { body: reelsSpin({ gears: reelsGears({ next: null }) }, { play_id: 502 }) }];
    await reels.reelsPlay();
    expect(reels.reelsGearsNext()).toBe(1);
    await reels.reelsPlay();
    expect(reels.reelsGearsNext()).toBe(4);
    await reels.reelsPlay();
    expect(reels.reelsGearsNext(), "the owner has switched them off").toBeNull();
  });
  it("an older server says nothing, and an older list does not count", async () => {
    const { gears_next: _, ...older } = reelsList(), { answer, come } = slow(reelsList({ gears_next: 2 }));
    server.usual[LIST] = older;
    await reels.reelsEnter();
    expect(reels.reelsGearsNext()).toBeNull();
    server.answers[LIST] = [answer];
    server.usual[LIST] = reelsList({ gears_next: 1 });
    void reels.reelsEnter();
    server.answers[SPIN] = [{ body: reelsSpin({ gears: reelsGears({ next: 1 }) }) }];
    await reels.reelsPlay();
    await come();
    expect(reels.reelsGearsNext()).toBe(1);
  });
  it("the spin that takes the last ticket brings none", async () => {
    server.usual[LIST] = reelsList({ gears_next: 1 });
    for (const [left, next] of [[2, 1], [1, 2], [0, 2]]) {
      player({}, left);
      await game.refresh();
      await reels.reelsEnter();
      expect(reels.reelsGearsNext(), `${left} tickets`).toBe(next);
    }
  });
});
