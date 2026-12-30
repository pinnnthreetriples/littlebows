// The player's real money and prizes on the page (services/game.ts against a made-up server): the two accounts of stars, a refused
// top-up, a read of the state older than a change, the chests, the sale, the withdrawal, the gifts. The repeats of a paid play are in
// paid-requests.test.ts.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bodies, changing, fresh, GIFTS, open, playBody, server, store, wheel, WITHDRAW, type Game } from "./game-server";

let game: Game;
const accounts = (): number[] => [game.getWallet().play, game.getWallet().out, game.getWallet().stars];
const start = async (state: Record<string, unknown> = {}): Promise<void> => {
  server.state = state;
  game = await open();
  server.sent.length = 0;
};
/** a state with `balance` tries, and the day's free one with `free` */
const withTries = (balance: number, free = false): Record<string, unknown> => ({
  tries: { balance, price_stars: 25, packs: [{ count: 1, cents: 50, stars: 25 }], methods: ["stars"] },
  games: [wheel(free)],
});
/** a play whose answer is `over` */
const play = async (over: Record<string, unknown> = {}, id = 1): Promise<Awaited<ReturnType<Game["askPlay"]>>> => {
  (server.answers["/api/play"] ??= []).push({ body: playBody(over) });
  return game.askPlay(id, 1);
};
// the first page compiles the whole game: on a busy machine that took longer than one test may last
beforeAll(async () => void (await open()), 60_000);
beforeEach(async () => {
  fresh();
  await start();
});

describe("the two accounts of stars", () => {
  it("are the server's; without them the whole balance can be taken out", async () => {
    expect(accounts()).toEqual([30, 70, 100]);
    await start({ wallet: undefined });
    expect(accounts()).toEqual([0, 100, 100]);
  });

  it("a bet takes the topped-up stars first, then the won ones", async () => {
    await play({ stars_balance: 75 });
    expect(accounts()).toEqual([5, 70, 75]);
    await play({ stars_balance: 50 });
    expect(accounts()).toEqual([0, 50, 50]);
  });

  it("the room's stars are won ones", async () => {
    server.answers["/api/room/spin"] = [{ body: { spin_id: 1, prize_id: 1, index: 0, stars: 100, keys: 0, stars_balance: 200 } }];
    await game.roomSpin();
    expect(accounts()).toEqual([30, 170, 200]);
    expect(game.getWallet().keys).toBe(0);
    await expect(game.roomSpin()).rejects.toMatchObject({ code: "no_keys" });
    expect(changing()).toHaveLength(1);
  });

  it("the staking moves the won stars alone, never below nothing, and the screens are told", () => {
    const told: number[] = [];
    const off = game.onWallet((w) => told.push(w.out));
    game.moveOut(-20);
    game.moveOut(-999);
    game.moveOut(5);
    off();
    game.moveOut(1);
    expect(told).toEqual([50, 0, 5]);
    expect(accounts()).toEqual([30, 6, 36]);
  });
});

describe("the gift of days in a row", () => {
  const gift = (kind: string, amount: number, over = {}) => ({ streak_days: 3, streak_gift: { kind, amount }, ...over });

  it("its stars wait for the window, then can be taken out like the won ones, and the state is read again", async () => {
    await play(gift("stars", 10, { stars_balance: 85 }));
    expect(accounts(), "the gift is not in the numbers yet").toEqual([5, 70, 75]);
    server.state = { stars: 85, wallet: { play: 5, out: 80 } };
    await game.refresh();
    expect(accounts(), "nor after a read of the state").toEqual([5, 70, 75]);
    server.sent.length = 0;
    game.streakLanded();
    expect(accounts()).toEqual([5, 80, 85]);
    expect(server.sent.map((x) => x.path)).toEqual(["/api/state"]);
    game.streakLanded();
    expect(accounts(), "it lands once").toEqual([5, 80, 85]);
  });

  it("given by another game it is in the numbers at once", async () => {
    await play(gift("stars", 10, { stars_balance: 85 }), 2);
    expect(accounts()).toEqual([5, 80, 85]);
  });

  it("taken out while it flies to the counter, it is not counted once more", async () => {
    await play(gift("stars", 10, { stars_balance: 85 }));
    server.answers["/api/withdraw"] = [{ body: { amount: 80, stars_balance: 5, stars_out: 0, withdraw: WITHDRAW } }];
    expect(await game.withdraw()).toBe(80);
    server.state = { stars: 5, wallet: { play: 5, out: 0 } };
    game.streakLanded();
    await vi.waitFor(() => expect(accounts()).toEqual([5, 0, 5]));
  });

  it("its key and its try wait too", async () => {
    await play(gift("key", 1, { keys: 2 }));
    expect(game.getWallet().keys).toBe(1);
    game.streakLanded();
    expect(game.getWallet().keys).toBe(2);
    await play(gift("try", 1, { play_id: 8, tries: 1, stars_balance: 50 }));
    expect([game.getWallet().tries, game.tryComing(), game.spinForStars()]).toEqual([0, true, false]);
    game.streakLanded();
    expect([game.getWallet().tries, game.tryComing(), game.nextSpin()]).toEqual([1, false, "try"]);
  });

  it("holds the page until its window, which comes once, after a reload too", async () => {
    const res = playBody(gift("stars", 10, { stars_balance: 85 }));
    await play(res);
    expect(game.unsettled()).toBe(true);
    server.answers["/api/plays/last"] = [{ body: res }];
    await start();
    expect(game.takeStreakGift(), "the page was closed before it").toMatchObject({ days: 3, kind: "stars", n: 10 });
    expect(game.unsettled()).toBe(false);
    server.answers["/api/plays/last"] = [{ body: res }];
    await start();
    expect(game.streakGift()).toBeNull();
  });

  it("its coupon is the player's discount once the window gives it", async () => {
    const offer = { percent: 30, left: 3600, scope: "video" };
    await play({ streak_days: 3, streak_gift: { kind: "coupon", amount: 10, left: 600 }, offer });
    expect([game.getOffer(), game.streakGift()?.bigger]).toEqual([null, 30]);
    game.streakCoupon();
    expect(game.getOffer()).toMatchObject({ pct: 30, scope: "video" });
  });

  it("ignores an expired or unavailable streak coupon (left === 0) on play and reload", async () => {
    const expired = playBody({ streak_days: 4, streak_gift: { kind: "coupon", amount: 25, left: 0 }, offer: null });
    await play(expired);
    expect([game.streakGift(), game.getOffer()]).toEqual([null, null]);
    server.answers["/api/plays/last"] = [{ body: expired }];
    await start();
    expect([game.streakGift(), game.getOffer()]).toEqual([null, null]);
  });
});

describe("a payment", () => {
  const ask = { topup: (place?: string) => game.topup(100, "stars", place), buyTries: (place?: string) => game.buyTries(100, "stars", 2500, place) };
  it.each([["topup", "/api/wallet/topup", { stars: 100, method: "stars" }], ["buyTries", "/api/tries/buy", { count: 100, method: "stars", price: 2500 }]] as const)(
    "%s refused says the server's words, changes no number and is not sent again", async (name, path, body) => {
      server.answers[path] = [{ status: 400, body: { error: "too_many", message: "Не сейчас" } }];
      await expect(ask[name]()).rejects.toMatchObject({ message: "Не сейчас", code: "too_many", said: true });
      expect(bodies(path)).toEqual([body]);
      expect([...accounts(), game.getWallet().tries]).toEqual([30, 70, 100, 0]);
      expect(game.unsettled()).toBe(false);
      server.answers[path] = [{ body: { url: "https://pay.example/1" } }];
      expect(await ask[name]()).toEqual({ url: "https://pay.example/1" });
      expect(accounts(), "the stars come with the payment, not with its link").toEqual([30, 70, 100]);
    });

  it.each([["topup", "/api/wallet/topup"], ["buyTries", "/api/tries/buy"]] as const)("%s tells the server the place it is asked for from", async (name, path) => {
    server.answers[path] = [{ body: { url: "https://pay.example/1" } }];
    await ask[name]("withdraw");
    expect(bodies(path)).toEqual([expect.objectContaining({ place: "withdraw" })]);
  });

  it.each([["topup", "/api/wallet/topup"], ["buyTries", "/api/tries/buy"]] as const)("%s without an answer is not sent again by itself: that would be a second invoice", async (name, path) => {
    vi.useFakeTimers();
    server.answers[path] = [{ status: 503 }];
    const lost = expect(ask[name]()).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(9000);
    await lost;
    expect(bodies(path)).toHaveLength(1);
  });

  it("a purchase refused for tries the page counted reads the wallet again, any other does not", async () => {
    await start(withTries(6));
    await game.recount(7);
    expect(server.sent).toEqual([]);
    server.state = withTries(2);
    await game.recount(6);
    expect(game.triesToPay()).toBe(2);
    expect(await game.triesCome(2)).toBe(true);
    expect(await game.triesCome(3)).toBe(false);
  });

  it("the day's free try pays for a play alone, not for a video", async () => {
    await start(withTries(2, true));
    expect([game.getWallet().tries, game.triesToPay()]).toEqual([3, 2]);
  });

  it("the top-up of stars is closed while the server sells none", async () => {
    expect(game.topupClosed()).toBe(false);
    await start({ topup: null });
    expect(game.topupClosed()).toBe(true);
  });

  it("the won stars pay for no play: they are only taken out", async () => {
    await start({ stars: 90, wallet: { play: 20, out: 70 } });
    expect([game.nextSpin(), game.spinForStars()]).toEqual(["none", false]);
    await start({ stars: 95, wallet: { play: 25, out: 70 } });
    expect([game.nextSpin(), game.spinForStars()]).toEqual(["stars", true]);
  });
});

describe("a read of the state asked before a change and answered after it", () => {
  const actions: Record<string, { path: string; body: Record<string, unknown>; ask: () => Promise<unknown>; won?: Record<string, unknown> }> = {
    "the room's spin": { path: "/api/room/spin", body: { spin_id: 1, prize_id: 1, index: 0, stars: 100, keys: 0, stars_balance: 200 }, ask: () => game.roomSpin() },
    "the chests' choice": { path: "/api/play/chest", body: { outcome: "one", chest: 0, keys: 0, tries: 2, rest: "taken", taken: [0, 1, 2] }, ask: () => game.chooseChests("some", { chests: [0, 1, 2], price: 6 }), won: { chests: { count: 3, price: 6, left: 900 } } },
    "the sale's choice": { path: "/api/play/sale", body: { percent: 20, price: 3, unit: 2, state: "done", chest: 1, bought: 1, tries: 1 }, ask: () => game.chooseSale("one", 1, 2), won: { discount: 20 } },
    "the deck's choice": { path: "/api/play/choose", body: { keys: 3 }, ask: () => game.choose([1, 2]), won: { held: true, cards: [{ id: 1, name: "a" }, { id: 2, name: "b" }] } },
    "the gift": { path: "/api/gift", body: { gifts: { ...GIFTS, spent: 1000 } }, ask: () => game.takeGift("super") },
    "the withdrawal": { path: "/api/withdraw", body: { amount: 70, stars_balance: 30, stars_out: 0, withdraw: WITHDRAW }, ask: () => game.withdraw() },
  };
  it.each(Object.keys(actions))("never comes back over %s", async (name) => {
    const a = actions[name];
    if (a.won) await play({ stars_balance: 75, ...a.won });
    let free!: () => void;
    server.answers["/api/state"] = [{ body: { ...(await stale()) }, wait: new Promise<void>((r) => (free = r)) }];
    const read = game.resync();
    server.answers[a.path] = [{ body: a.body }];
    await a.ask();
    const after = game.getWallet(), spent = game.giftsSpent();
    const said: number[] = [];
    game.onWallet((w) => said.push(w.stars));
    server.state = { stars: after.stars, wallet: { play: after.play, out: after.out }, keys: after.keys, gifts: { ...GIFTS, spent } };
    server.sent.length = 0;
    free();
    await read;
    expect(server.sent.filter((x) => x.path === "/api/state"), "the state is read once more").toHaveLength(1);
    expect(said, "the old numbers never show").toEqual([after.stars]);
    expect(game.getWallet()).toMatchObject({ stars: after.stars, keys: after.keys });
  });
  /** the state as it was before the change, unlike any after it */
  const stale = async (): Promise<Record<string, unknown>> => {
    server.state = { stars: 999, wallet: { play: 900, out: 99 }, keys: 9 };
    const r = (await (await fetch("/api/state")).json()) as Record<string, unknown>;
    server.state = {};
    return r;
  };
});

describe("the three chests", () => {
  const chests = { count: 3, price: 6, left: 900 };
  const answer = { outcome: "one", chest: 1, keys: 1, tries: 8, rest: "held", taken: [1] };
  it("are the play's own", async () => {
    const { play: p, prize } = await play({ videos: 1, held: true, chests });
    expect(game.chestsOf(p, prize!)).toEqual(chests);
    expect(game.chestsOf({ ...p!, chests: undefined }, prize!)).toBeNull();
  });

  it.each([
    ["one", { chests: [1] }, { chest: 1 }, answer, [8, 1]],
    ["some", { chests: [0, 1], price: 3 }, { chest: null, chests: [0, 1], price: 3 }, { ...answer, taken: [0, 1], tries: 5 }, [5, 1]],
    ["skip", {}, { chest: null }, { ...answer, rest: "gone" }, [8, 1]],
    ["sell", {}, { chest: null }, { ...answer, outcome: "sell", rest: null, taken: [], keys: 2 }, [8, 2]],
  ] as const)("«%s» is asked for the play and brings the server's numbers", async (action, ask, sent, body, [tries, keys]) => {
    await play({ videos: 1, held: true, chests, tries: 8 });
    server.answers["/api/play/chest"] = [{ body: { ...body, offer: { percent: 15, left: 60 } } }];
    expect(await game.chooseChests(action, ask)).toMatchObject({ outcome: body.outcome, rest: body.rest, taken: body.taken, keys, tries });
    expect(bodies("/api/play/chest"), "with the price the page shows, where it pays").toEqual([{ play_id: 7, action, ...sent }]);
    expect(game.getWallet()).toMatchObject({ play: 5, out: 70, keys, tries });
    expect(game.getOffer()?.pct, "the scenario's discount comes with it").toBe(15);
  });

  it("refused for want of tries nothing is spent", async () => {
    await play({ videos: 1, held: true, chests });
    server.answers["/api/play/chest"] = [{ status: 400, body: { error: "no_tries", message: "Не хватает" } }];
    await expect(game.chooseChests("some", { chests: [0, 1, 2], price: 6 })).rejects.toMatchObject({ code: "no_tries" });
    expect(accounts()).toEqual([5, 70, 75]);
  });
});

describe("the chests of a discount", () => {
  const sale = { percent: 20, price: 3, unit: 2, state: "held", chest: null, bought: 0, taken: [], count: 3 };
  it("are the play's own while they are offered; a coupon has none", async () => {
    const { play: p, prize } = await play({ discount: 20, sale });
    expect(game.saleOf(p, prize!)).toEqual(sale);
    expect(game.saleOf({ ...p!, sale: { ...p!.sale!, state: "done" } }, prize!)).toBeNull();
    expect(game.saleOf({ ...p!, sale: undefined }, prize!)).toBeNull();
    expect(game.saleOf(p, { ...prize!, coupon: true })).toBeNull();
  });

  it.each([["one", 2, 6], ["rest", null, 4], ["all", null, 2], ["skip", null, undefined]] as const)("«%s» is asked for the play and takes what the server says", async (action, chest, left) => {
    const { play: p, prize } = await play({ discount: 20, sale, tries: 8 });
    game.saleOf(p, prize!);
    const body = { ...sale, state: "rest", chest, bought: 1, ...(left === undefined ? {} : { tries: left }) };
    server.answers["/api/play/sale"] = [{ body }];
    expect(await game.chooseSale(action, chest, sale.unit)).toEqual(body);
    expect(bodies("/api/play/sale")).toEqual([{ play_id: 7, action, chest, price: 2 }]);
    expect([game.getWallet().tries, ...accounts()]).toEqual([left ?? 8, 5, 70, 75]);
  });

  it("«some» names its chests, and is asked for only while more are left than he buys", async () => {
    const { play: p, prize } = await play({ discount: 20, sale, tries: 8 });
    const all = game.saleOf(p, prize!)!;
    server.answers["/api/play/sale"] = [{ body: { ...sale, state: "rest", chest: 2, bought: 2, taken: [0, 2], tries: 4 } }, { body: { ...sale, state: "done", chest: 1, bought: 3, taken: [0, 1, 2], tries: 2 } }];
    const two = await game.buySale(all, [0, 2]);
    expect([two.taken, game.getWallet().tries]).toEqual([[0, 2], 4]);
    await game.buySale(two, [1]);
    const some = { play_id: 7, action: "some", chest: null, chests: [0, 2], price: 2 };
    expect(bodies("/api/play/sale")).toEqual([some, { play_id: 7, action: "one", chest: 1, price: 2 }]);
    expect(game.getWallet().tries).toBe(2);
    server.sent.length = 0;
    server.answers["/api/play/sale"] = [{ body: two }, { body: two }];
    await game.buySale(all, [0, 1, 2]);
    await game.buySale({ ...all, state: "rest", taken: [1] }, [0, 2]);
    expect(bodies("/api/play/sale").map((b) => b.action), "all that are left: no names").toEqual(["all", "rest"]);
  });

  it("refused for want of tries nothing is spent", async () => {
    await play({ discount: 20, sale });
    server.answers["/api/play/sale"] = [{ status: 400, body: { error: "no_tries", message: "Не хватает" } }];
    await expect(game.chooseSale("all", null, 2)).rejects.toMatchObject({ code: "no_tries" });
    expect(accounts()).toEqual([5, 70, 75]);
  });
});

describe("the withdrawal", () => {
  const ready = { ...WITHDRAW, available: 70 };
  it("reads eligibility fields from the server", async () => {
    expect(game.getWithdraw()).toEqual({ min: 50, available: 0, needDeposit: false, wagerLeft: 0, wagerTries: 0, pending: 0 });
    await start({ withdraw: { min: 100, available: 60, need_deposit: true, wager_left: 40, wager_tries: 3, pending: 25 } });
    expect(game.getWithdraw()).toEqual({ min: 100, available: 60, needDeposit: true, wagerLeft: 40, wagerTries: 3, pending: 25 });
  });

  it("takes out the won stars alone", async () => {
    await start({ withdraw: ready });
    server.answers["/api/withdraw"] = [{ body: { amount: 70, stars_balance: 30, stars_out: 0, withdraw: { ...WITHDRAW, pending: 70 } } }];
    expect(await game.withdraw()).toBe(70);
    expect(accounts()).toEqual([30, 0, 30]);
    expect(game.getWithdraw()).toMatchObject({ available: 0, pending: 70 });
  });

  it("partial withdrawal leaves the rest on the won balance", async () => {
    await start({ withdraw: { ...WITHDRAW, available: 50 } });
    server.answers["/api/withdraw"] = [{ body: { amount: 50, stars_balance: 50, stars_out: 20, withdraw: { ...WITHDRAW, available: 0, wager_left: 20, pending: 50 } } }];
    expect(await game.withdraw()).toBe(50);
    expect(accounts()).toEqual([30, 20, 50]);
    expect(game.getWithdraw()).toMatchObject({ available: 0, wagerLeft: 20, pending: 50 });
  });

  it("stars won or topped up elsewhere are synced from exact stars_out and stars_balance", async () => {
    await start({ withdraw: ready });
    server.answers["/api/withdraw"] = [{ body: { amount: 70, stars_balance: 65, stars_out: 15, withdraw: WITHDRAW } }];
    await game.withdraw();
    expect(accounts()).toEqual([50, 15, 65]);
  });

  it("without an answer is asked again as it was: one withdrawal", async () => {
    await start({ withdraw: ready });
    server.answers["/api/withdraw"] = [{ status: 500 }, { body: { amount: 70, stars_balance: 30, stars_out: 0, withdraw: WITHDRAW } }];
    await expect(game.withdraw()).rejects.toMatchObject({ status: 500 });
    expect([game.unsettled(), ...accounts()]).toEqual([true, 30, 70, 100]);
    await game.withdraw();
    const ids = bodies("/api/withdraw").map((b) => b.request_id);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
    expect(game.unsettled()).toBe(false);
  });

  it("lost answer recovery polls GET /api/withdraw?request_id=... and accepts new or sent regardless of pending delta", async () => {
    await start({ withdraw: { ...ready, pending: 100 } });
    server.answers["/api/withdraw"] = [{ status: 500 }];
    await expect(game.withdraw()).rejects.toMatchObject({ status: 500 });
    const [reqId] = bodies("/api/withdraw").map((b) => String(b.request_id));
    expect(game.unsettled()).toBe(true);
    // Another payout completed concurrently so total pending actually dropped from 100 to 70: request_id lookup still finds our request
    server.answers[`/api/withdraw?request_id=${encodeURIComponent(reqId)}`] = [
      { body: { status: "new", amount: 70, stars_balance: 30, stars_out: 0, withdraw: { ...WITHDRAW, pending: 70 } } },
    ];
    expect(await game.withdrawFound(() => false)).toBe(70);
    expect(game.unsettled()).toBe(false);
    expect(accounts()).toEqual([30, 0, 30]);
    expect(game.getWithdraw()).toMatchObject({ available: 0, pending: 70 });
  });

  it("lost answer recovery treats rejected and none as not accepted, syncs wallet, and clears pending request", async () => {
    await start({ withdraw: ready });
    server.answers["/api/withdraw"] = [{ status: 500 }];
    await expect(game.withdraw()).rejects.toMatchObject({ status: 500 });
    const firstId = String(bodies("/api/withdraw")[0].request_id);
    server.answers[`/api/withdraw?request_id=${encodeURIComponent(firstId)}`] = [
      { body: { status: "rejected", amount: 70, stars_balance: 100, stars_out: 70, withdraw: ready } },
    ];
    expect(await game.withdrawFound(() => false)).toBe(0);
    expect(game.unsettled()).toBe(false);
    expect(accounts()).toEqual([30, 70, 100]);

    // Next withdrawal uses a brand new request_id, and status "none" also clears it cleanly
    server.answers["/api/withdraw"] = [{ status: 500 }];
    await expect(game.withdraw()).rejects.toMatchObject({ status: 500 });
    const secondId = String(bodies("/api/withdraw").filter(Boolean)[1].request_id);
    expect(secondId).not.toBe(firstId);
    server.answers[`/api/withdraw?request_id=${encodeURIComponent(secondId)}`] = [
      { body: { status: "none", amount: 0, stars_balance: 100, stars_out: 70, withdraw: ready } },
    ];
    expect(await game.withdrawFound(() => false)).toBe(0);
    expect(game.unsettled()).toBe(false);
  });

  it("withdrawFound returns 0 cleanly in demo mode without hitting the network", async () => {
    const demoGame = await open("?demo");
    server.sent.length = 0;
    expect(await demoGame.withdrawFound(() => false)).toBe(0);
    expect(server.sent).toEqual([]);
  });

  it("refused changes nothing, and the next one is new", async () => {
    server.answers["/api/withdraw"] = [{ status: 400, body: { error: "wager_required", message: "Рано" } }, { status: 400, body: { error: "wager_required", message: "Рано" } }];
    await expect(game.withdraw()).rejects.toMatchObject({ code: "wager_required", message: "Рано" });
    await expect(game.withdraw()).rejects.toMatchObject({ code: "wager_required" });
    const ids = bodies("/api/withdraw").map((b) => b.request_id);
    expect(ids[1]).not.toBe(ids[0]);
    expect(accounts()).toEqual([30, 70, 100]);
  });
});

describe("the gifts for the stars spent", () => {
  it("a paid play moves the counter by what the server says, and a gift reached is ready", async () => {
    await play({ gifts_spent: 990 });
    expect([game.giftsSpent(), game.giftOf("super")?.state]).toEqual([990, "save"]);
    await play({ gifts_spent: 1015, stars_balance: 50 });
    expect([game.giftsSpent(), game.giftOf("super")?.state, game.giftOf("full")?.state]).toEqual([1015, "ready", "save"]);
  });

  it("is taken from the server; a lost answer is asked again", async () => {
    const taken = { spent: 1000, items: [{ ...GIFTS.items[0], state: "taken" }] };
    server.answers["/api/gift"] = [{ status: 500 }, { body: { gifts: taken } }];
    await expect(game.takeGift("super")).rejects.toMatchObject({ status: 500 });
    expect([game.unsettled(), game.giftOf("super")?.state]).toEqual([true, "save"]);
    expect(await game.takeGift("super")).toMatchObject({ kind: "super", state: "taken" });
    expect(bodies("/api/gift")).toEqual([{ kind: "super" }, { kind: "super" }]);
    expect(game.giftOf("full"), "not among the server's: not set up").toBeNull();
  });
});

describe("a deck", () => {
  const deck = { videos: 2, held: true, cards: [{ id: 1, name: "a" }, { id: 2, name: "b" }] };
  it("sold cards bring the server's keys; the choices kept on the device go", async () => {
    await play(deck);
    game.saveDeckChoice(7, 1, "s");
    game.saveDeckChoice(7, 2, "g");
    expect([...game.deckChoices(7)]).toEqual([[1, "s"], [2, "g"]]);
    server.answers["/api/play/choose"] = [{ body: { keys: 2 } }];
    expect(await game.choose([1])).toBe(2);
    expect(bodies("/api/play/choose")).toEqual([{ play_id: 7, sell: [1] }]);
    expect([game.getWallet().keys, store.has("lbDeck:7")]).toEqual([2, false]);
  });

  it("refused is over: its choices go and the state is read again; without an answer they stay", async () => {
    await play(deck);
    game.saveDeckChoice(7, 1, "s");
    server.answers["/api/play/choose"] = [{ status: 503 }, { status: 409, body: { error: "late", message: "Поздно" } }];
    await expect(game.choose([1])).rejects.toMatchObject({ status: 503 });
    expect(store.has("lbDeck:7")).toBe(true);
    server.sent.length = 0;
    await expect(game.choose([1])).rejects.toMatchObject({ code: "late" });
    expect([store.has("lbDeck:7"), server.sent.map((x) => x.path)]).toEqual([false, ["/api/play/choose", "/api/state"]]);
  });

  it("left undecided it waits for the next start and is taken once", async () => {
    server.answers["/api/plays/last"] = [{ body: playBody(deck) }];
    await start();
    expect(game.takeHeld()).toMatchObject({ play: { play_id: 7 }, prize: { kind: "video", n: 2 } });
    expect(game.last()?.play_id, "choose() answers for it").toBe(7);
    expect(game.takeHeld()).toBeNull();
  });
});

describe("a play", () => {
  it("is asked one at a time: a second one meanwhile is refused and not sent", async () => {
    let free!: () => void;
    server.answers["/api/play"] = [{ body: playBody(), wait: new Promise<void>((r) => (free = r)) }];
    const told: boolean[] = [];
    game.onWallet(() => told.push(game.unsettled()));
    const first = game.spin();
    expect(game.unsettled()).toBe(true);
    await expect(game.spin()).rejects.toMatchObject({ code: "busy" });
    free();
    const spun = await first;
    expect([bodies("/api/play").length, told, game.unsettled()], "not over while the screens are told, nor before its window").toEqual([1, [true], true]);
    game.applyWin(spun);
    expect(game.unsettled()).toBe(false);
  });
});

describe("a win", () => {
  it("shows its tries and its discount with the window, and the server learns it was shown", async () => {
    const r = playBody({ won_tries: 2, tries: 2, offer: { percent: 20, left: 60, scope: "video" }, order_id: 4 });
    server.answers["/api/play"] = [{ body: r }];
    const spun = await game.spin();
    expect([spun.index, spun.paid, game.getWallet().tries, game.getOffer()]).toEqual([0, true, 0, null]);
    game.applyWin(spun);
    expect([game.getWallet().tries, game.getOffer()?.pct]).toEqual([2, 20]);
    expect(bodies("/api/play/shown")).toEqual([{ order_id: 4, play_id: 7 }]);
  });

  it("of «Сапёр» tells the hats in the order they opened, held videos too, and never those of another play", async () => {
    server.answers["/api/play"] = [{ body: playBody({ order_id: 4, held: true }) }, { body: playBody({ play_id: 8, order_id: 5 }) }];
    const round = await game.spin();
    const [video] = game.getSectors().map((s) => s.prize);
    game.putRound({ reveal: [video, video, video], bomb: false, result: round });
    for (const hat of [4, 8, 4, 1]) game.hatOpened(hat);
    game.applyWin(round);
    const other = await game.spin();
    game.applyWin(other);
    expect(bodies("/api/play/shown")).toEqual([{ play_id: 7, hats: "481" }, { order_id: 5, play_id: 8 }]);
    game.dropRound();
  });

  it("leaves the tries of a state read since the play: those bought meanwhile are in it", async () => {
    server.answers["/api/play"] = [{ body: playBody({ won_tries: 2, tries: 2, order_id: 4 }) }];
    const spun = await game.spin();
    server.state.tries = { balance: 7, price_stars: 25, packs: [], methods: ["stars"] };
    await game.refresh();
    game.applyWin(spun);
    expect(game.getWallet().tries).toBe(7);
  });

  it("a held deck is not told as shown", async () => {
    server.answers["/api/play"] = [{ body: playBody({ videos: 2, held: true, sector: 1, cards: [] }) }];
    game.applyWin(await game.spin());
    expect(changing()).toEqual(["/api/play"]);
  });

  it("for a sector edited since the wheel was drawn lands where the prize is", async () => {
    server.answers["/api/play"] = [{ body: playBody({ videos: 1, sector: 0 }) }];
    expect(await game.spin()).toMatchObject({ index: 2, prize: { kind: "video", n: 1 } });
    expect(game.wheelChanged()).toBe(true);
  });
});
