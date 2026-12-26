// What the page makes up by itself (services/game.ts): the demo, the owner's practice and the made-up player he puts on. None of it
// may ask the server to change anything, and the owner's own numbers come back as they were.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bodies, changing, fresh, open, playBody, server, store, WITHDRAW, type Game } from "./game-server";

const VIDEO = { kind: "video", n: 1 } as never, SALE = { kind: "discount", n: 20 } as never;
let game: Game;
/** what the events were told: true, nothing of the owner's looking around is a player's */
const muted = vi.hoisted(() => [] as boolean[]);
vi.mock("../../src/services/events", async (real) => ({ ...(await real<object>()), muteEvents: (on: boolean) => void muted.push(on) }));
// the first page compiles the whole game: on a busy machine that took longer than one test may last
beforeAll(async () => void (await open()), 60_000);
beforeEach(() => {
  fresh();
  muted.length = 0;
});
const numbers = () => {
  const { tries, keys, play, out, stars, free } = game.getWallet();
  return { tries, keys, play, out, stars, free, spent: game.giftsSpent(), withdraw: game.getWithdraw().state };
};
const refused = (p: Promise<unknown>): Promise<unknown> => p.catch((e: { code?: string }) => e.code);

/** everything a player can press, one after another */
async function everything(): Promise<void> {
  for (let i = 0; i < 2; i++) game.applyWin(await game.spin());
  await game.askPlay(2, 5);
  game.applyWin({ index: 0, prize: SALE, play: null, paid: false, wallet: game.getWallet() });
  for (const a of ["one", "some", "skip", "sell"] as const) await refused(game.chooseChests(a, { chests: [1], price: 3 }));
  for (const a of ["one", "rest", "all", "skip"] as const) {
    game.saleOf(null, SALE);
    await refused(game.chooseSale(a, 1));
  }
  await game.choose([1, 2]);
  await refused(game.roomSpin());
  await game.enterRoom();
  await refused(game.withdraw());
  game.withdrawSeen();
  await game.takeGift("super");
  await game.buyTries(5, "stars", 125);
  await game.topup(100, "stars");
  game.streakLanded();
  await game.checkHeld();
  await game.resync();
  await game.onReturn(() => false);
}

describe("the demo", () => {
  it("asks the server for nothing, whatever is pressed", async () => {
    game = await open("?demo&owner&keys=1&play=500&out=700&wd=ready&held=2&wdnew=1&gift=1000");
    await everything();
    await game.setPractice(true);
    await everything();
    await game.setPretend({ tries: 1, play: 500, out: 700, keys: 1, withdraw: { state: "ready" }, gifts: "ready" });
    await everything();
    await game.setPractice(false);
    await Promise.all([game.history(), game.playerPhoto(), game.refresh()]);
    expect(server.sent).toEqual([]);
  });

  it("its player is the address's", async () => {
    game = await open("?demo&play=40&out=60&keys=2&tr=0&free=0&freeIn=30&disc=25&disct=90&wd=run&wdleft=3&gift=1200&gifttaken=full&gifthide=super&room=7,8&n=5");
    expect(numbers()).toEqual({ tries: 0, keys: 2, play: 40, out: 60, stars: 100, free: false, spent: 1200, withdraw: "run" });
    expect([game.freeLeft(), game.getOffer()?.pct, game.offerLeft(game.getOffer()!), game.videoUnit()]).toEqual([30, 25, 90, 80]);
    expect([game.giftOf("super"), game.giftOf("full")?.state, game.getRoom().map((p) => p.n), game.getSectors().length]).toEqual([null, "taken", [7, 8], 5]);
    expect(game.getWithdraw()).toMatchObject({ days: 21, min: 500, left: 3 * game.DAY });
  });

  it("takes and gives its numbers on the page: a play, the room, the chests, the sale, the payments, the withdrawal", async () => {
    game = await open("?demo&play=30&out=600&keys=1&tr=0&free=0&to=1&wd=ready&gift=990");
    const spun = await game.spin();
    expect(spun).toMatchObject({ index: 1, paid: true, play: null, prize: { kind: "ticket", n: 3 } });
    game.applyWin(spun);
    expect(numbers()).toMatchObject({ tries: 3, play: 5, out: 600, spent: 1015 });
    expect(game.giftOf("super")?.state).toBe("ready");
    expect(await game.roomSpin()).toMatchObject({ index: 1, res: null });
    expect(await refused(game.roomSpin())).toBe("no_keys");
    expect([game.chestsOf(null, VIDEO), game.chestsOf(null, SALE)]).toMatchObject([{ count: 3, price: 6 }, null]);
    await game.buyTries(10, "stars", 220);
    expect(await game.chooseChests("one", { chests: [2] })).toMatchObject({ outcome: "one", rest: "held", taken: [2], tries: 13 });
    expect(await game.chooseChests("some", { chests: [0, 1], price: 6 }), "the free one is his already").toMatchObject({ rest: "taken", taken: [0, 1, 2], tries: 7 });
    expect(await game.chooseChests("sell")).toMatchObject({ outcome: "sell", taken: [], keys: 1 });
    expect(game.saleOf(null, SALE)).toMatchObject({ percent: 20, price: 3, unit: 2, state: "held" });
    expect(await game.chooseSale("one", 1)).toMatchObject({ state: "rest", taken: [1], bought: 1, tries: 5 });
    expect(await game.chooseSale("rest", null)).toMatchObject({ state: "done", taken: [0, 1, 2], tries: 1 });
    await game.topup(100, "stars");
    await game.buyTries(5, "stars", 115);
    expect(numbers(), "the won stars were not touched").toMatchObject({ tries: 6, play: 105, out: 600 });
    game.moveOut(-107);
    expect(await refused(game.withdraw())).toBe("below_min");
    game.moveOut(107);
    expect(await game.withdraw()).toBe(600);
    expect(numbers()).toMatchObject({ play: 105, out: 0, stars: 105, withdraw: "none" });
    expect((await game.history()).items[0]).toMatchObject({ kind: "withdraw", amount: -600 });
    let told = 0;
    game.onWallet(() => told++);
    expect(await game.takeGift("super")).toMatchObject({ state: "taken" });
    expect(told, "the screens hear of the gift").toBe(1);
  });

  it("refuses for want of tries and as the address says", async () => {
    game = await open("?demo&play=10&tr=0&free=0&fail=Нет&gifterr=1");
    expect(game.nextSpin()).toBe("none");
    expect(await refused(game.spin())).toBe("no_tries");
    expect(await refused(game.chooseChests("some", { chests: [0, 1], price: 3 }))).toBe("no_tries");
    game.saleOf(null, SALE);
    expect(await refused(game.chooseSale("one", 0))).toBe("no_tries");
    for (const p of [game.topup(5, "stars"), game.buyTries(1, "stars", 25), game.withdraw()]) await expect(p).rejects.toMatchObject({ code: "refused", message: "Нет" });
    expect(await refused(game.takeGift("super"))).toBe("net");
    expect(numbers()).toMatchObject({ tries: 0, play: 10, out: 0 });
  });

  it("holds a deck over a reload until it is decided, then the chests", async () => {
    game = await open("?demo&held=2");
    expect(game.takeHeld()).toMatchObject({ play: { cards: [{ id: 1 }, { id: 2 }] }, prize: { n: 2 } });
    expect(await game.onReturn(() => false), "a return to the page looks for none").toBe(false);
    await game.choose([1]);
    game = await open("?demo&held=2");
    expect(game.takeHeld()).toBeNull();
    game = await open("?demo&trio=1");
    expect(game.takeHeld()).toMatchObject({ play: { chests: { count: 3 } }, prize: { n: 1 } });
    await game.chooseChests("one", { chests: [0] });
    game = await open("?demo&trio=1");
    expect(game.takeHeld()).toBeNull();
  });
});

describe("the owner's practice", () => {
  const info = { peeks: ["a", "b", "c"], chest_price: 8, video_stars: 60 };
  const owner = async (over: Record<string, unknown> = {}): Promise<void> => {
    server.state = { admin: true, withdraw: { ...WITHDRAW, state: "ready" }, ...over };
    server.answers["/api/admin/practice"] = Array.from({ length: 60 }, () => ({ body: info }));
    game = await open();
    await game.setPractice(true);
  };

  it("sends nothing that changes his real game, and leaves his numbers alone", async () => {
    await owner();
    const before = numbers();
    expect(before).toMatchObject({ play: 30, out: 70, keys: 1 });
    for (let i = 0; i < 2; i++) game.applyWin(await game.spin());
    await game.askPlay(2, 5);
    expect(await game.roomSpin()).toMatchObject({ res: null });
    expect(await game.enterRoom()).toBe(false);
    for (const a of ["one", "some", "skip", "sell"] as const) await game.chooseChests(a, { chests: [1], price: 3 });
    game.saleOf(null, SALE);
    await game.chooseSale("all", null);
    await game.choose([1, 2]);
    game.withdrawSeen();
    expect(numbers()).toEqual(before);
    await everything();
    expect(changing()).toEqual([]);
    expect(server.sent.filter((x) => x.path.startsWith("/api/admin/")).every((x) => x.method === "GET" && x.path === "/api/admin/practice")).toBe(true);
    await game.setPractice(false);
    expect(numbers()).toEqual(before);
    expect(changing()).toEqual([]);
  });

  it("leaves no made-up sale behind: his own next one is asked of the server", async () => {
    await owner();
    game.saleOf(null, SALE);
    await game.setPractice(false);
    const sale = { percent: 20, price: 3, unit: 2, state: "held", chest: null, bought: 0 };
    server.answers["/api/play"] = [{ body: playBody({ discount: 20, sector: 3, sale }) }];
    const won = await game.spin();
    expect(game.saleOf(won.play, won.prize)).toEqual(sale);
    server.answers["/api/play/sale"] = [{ body: { ...sale, state: "rest", chest: 1, bought: 1, tries: 11 } }];
    await game.chooseSale("one", 1);
    expect([bodies("/api/play/sale").length, numbers().tries]).toEqual([1, 11]);
  });

  it("a made-up sale is answered on the page even after a real play", async () => {
    await owner();
    await game.setPractice(false);
    server.answers["/api/play"] = [{ body: playBody() }];
    await game.spin();
    await game.setPractice(true);
    server.sent.length = 0;
    game.saleOf(null, SALE);
    expect(await game.chooseSale("one", 1)).toMatchObject({ state: "rest", taken: [1] });
    expect(await game.chooseSale("some", null, 3, [0, 1]), "one of them is his already").toMatchObject({ state: "rest", taken: [1] });
    expect(await game.chooseSale("some", null, 3, [2, 0])).toMatchObject({ state: "done", taken: [0, 1, 2] });
    expect(changing()).toEqual([]);
  });

  it("a deck waiting and the last play go when it is switched off", async () => {
    await owner();
    await game.setPractice(false);
    server.answers["/api/play"] = [{ body: playBody({ videos: 1, held: true, cards: [{ id: 1, name: "a" }] }) }];
    await game.spin();
    game.leaveDeck();
    expect(game.takeHeld()).toMatchObject({ prize: { n: 1 } });
    expect(game.last()).not.toBeNull();
    game.leaveDeck();
    await game.setPractice(true);
    await game.setPractice(false);
    expect([game.last(), game.takeHeld()]).toEqual([null, null]);
  });

  it("none of it is told as a player's, until it is over", async () => {
    await owner();
    expect(muted.at(-1)).toBe(true);
    await game.setPractice(false);
    expect(muted.at(-1)).toBe(false);
    await game.setPractice(true);
    expect(muted.at(-1)).toBe(true);
    server.state = {};
    await game.refresh();
    expect(muted.at(-1), "the server no longer calls him the owner").toBe(false);
  });

  it("shows real pieces and prices, and the sector he picked", async () => {
    await owner();
    expect(game.chestsOf(null, VIDEO)).toMatchObject({ count: 3, price: 8 });
    expect([...(game.chestsOf(null, VIDEO)?.peeks ?? [])].sort()).toEqual(info.peeks);
    expect(game.practiceCards(4)?.map((c) => c.id)).toEqual([1, 2, 3, 4]);
    expect(game.saleOf(null, SALE)).toMatchObject({ price: 4, unit: 3 });
    expect([game.videoUnit(), game.keysShown(1), game.nextSpin()]).toEqual([60, Infinity, "try"]);
    game.pickSector("wheel", 3);
    game.pickSector("room", 1);
    expect([(await game.spin()).index, (await game.roomSpin()).index]).toEqual([3, 1]);
    expect(game.pickSector("wheel", 3)).toBeNull();
    await game.setPractice(false);
    expect([game.pickOf("room"), game.practiceCards(1), game.keysShown(1)]).toEqual([null, null, 1]);
  });

  it("goes on after a reload, and ends when the server no longer calls him the owner", async () => {
    await owner();
    game = await open();
    expect(game.inPractice()).toBe(true);
    await game.setPretend({ play: 500 });
    server.state = {};
    await game.refresh();
    expect([game.inPractice(), game.pretending(), await game.isOwner(), game.wasOwner()]).toEqual([false, false, false, false]);
    expect(numbers()).toMatchObject({ play: 30, out: 70 });
    game = await open();
    expect(game.inPractice(), "the device's word alone does not switch it on").toBe(false);
  });

  it("does not open or answer his real deck", async () => {
    await owner();
    server.sent.length = 0;
    expect(await game.resync()).toBe(false);
    expect(server.sent.map((x) => x.path), "it is not even asked for").toEqual(["/api/state"]);
    // … nor when the practice was switched on while it was on its way
    await game.setPractice(false);
    let free!: () => void;
    server.answers["/api/plays/last"] = [{ body: playBody({ videos: 2, held: true, cards: [{ id: 1, name: "a" }] }), wait: new Promise<void>((r) => (free = r)) }];
    const asked = game.checkHeld();
    await game.setPractice(true);
    free();
    expect(await asked).toBe(false);
    expect(game.takeHeld()).toBeNull();
  });
});

describe("a made-up player", () => {
  const owner = async (): Promise<void> => {
    server.state = { admin: true };
    game = await open();
  };

  it("plays with his own numbers, sends nothing, and the owner's come back", async () => {
    await owner();
    const own = numbers();
    const told: boolean[] = [];
    game.onPractice((on) => told.push(on));
    await game.setPretend({ tries: 1, free: true, play: 30, out: 700, keys: 1, offer: 40, withdraw: { state: "ready" }, gifts: "save" });
    expect([game.inPractice(), game.pretending(), game.spinsForNothing(), told]).toEqual([true, true, false, [true, true]]);
    expect(numbers()).toEqual({ tries: 1, keys: 1, play: 30, out: 700, stars: 730, free: true, spent: 400, withdraw: "ready" });
    expect(game.getOffer()?.pct).toBe(40);
    game.pickSector("wheel", 2);
    game.applyWin(await game.spin());
    expect(numbers()).toMatchObject({ tries: 0, free: false, stars: 730 });
    expect((await game.spin()).paid).toBe(true);
    expect(numbers()).toMatchObject({ play: 5, out: 700, spent: 425 });
    await game.refresh();
    expect(numbers(), "the server's numbers wait").toMatchObject({ play: 5, out: 700 });
    await game.buyTries(10, "stars", 220); // the won stars pay for no play
    await everything();
    expect(changing()).toEqual([]);
    await game.setPretend(null);
    expect([game.pretending(), numbers()]).toEqual([false, own]);
    await game.setPractice(false);
    expect([numbers(), told.at(-1), changing()]).toEqual([own, false, []]);
  });

  it("has nothing of the owner's real game: his gift, his deck, his last play", async () => {
    await owner();
    const held = playBody({ videos: 2, held: true, cards: [{ id: 1, name: "a" }], streak_days: 3, streak_gift: { kind: "stars", amount: 5 } });
    server.answers["/api/play"] = [{ body: held }];
    await game.spin();
    game.leaveDeck();
    expect([game.streakGift()?.n, game.last()?.play_id]).toEqual([5, 7]);
    await game.setPretend({ play: 500 });
    expect([game.streakGift(), game.last(), game.takeHeld()]).toEqual([null, null, null]);
  });

  it("opens the room's window as the server would: with a key, once", async () => {
    await owner();
    await game.setPretend({ keys: 0 });
    expect(await game.enterRoom()).toBe(false);
    await game.setPretend({ keys: 1 });
    expect([await game.enterRoom(), await game.enterRoom(), game.getWithdraw().state, changing()]).toEqual([true, false, "run", []]);
  });

  it("a newcomer stays on the device until switched off", async () => {
    await owner();
    await game.setAlwaysNewcomer(true);
    expect([game.asNewcomer(), game.isNewcomer(), game.alwaysNewcomer(), await game.history()]).toEqual([true, true, true, { items: [], next: null }]);
    expect(numbers()).toMatchObject({ tries: 1, free: true, stars: 0, keys: 0, spent: 0 });
    game = await open();
    expect([game.asNewcomer(), game.alwaysNewcomer()]).toEqual([true, true]);
    await game.setPractice(false);
    expect([game.asNewcomer(), game.alwaysNewcomer(), store.get("lbNewbie")]).toEqual([false, false, "0"]);
  });
});

describe("the start", () => {
  it("a newcomer is a player with no past at all", async () => {
    server.state = { keys: 0, won_total: 0 };
    game = await open();
    expect(game.isNewcomer()).toBe(true);
    server.answers["/api/play"] = [{ body: playBody({ stars_balance: 75, keys: 0 }) }];
    await game.spin();
    expect(game.isNewcomer(), "after his first play").toBe(false);
    server.answers["/api/wallet/history"] = [{ body: { items: [{ id: 1 }], next: null } }];
    expect((await open()).isNewcomer()).toBe(false);
    server.answers["/api/plays/last"] = [{ body: playBody() }];
    expect((await open()).isNewcomer()).toBe(false);
    game = await open("?demo");
    expect([game.isNewcomer(), game.isNewcomer(true)]).toEqual([false, true]);
  });

  it("the link's window is asked for once", async () => {
    const wants = async (search: string): Promise<boolean[]> => {
      game = await open(search);
      return [game.wantsWithdraw(), game.wantsFreeVideo()];
    };
    expect(await wants("")).toEqual([false, false]);
    expect(await wants("?open=withdraw")).toEqual([true, false]);
    game.withdrawOpened();
    expect(game.wantsWithdraw()).toBe(false);
    expect(await wants("?p=samples&edit=1"), "the owner's old links too").toEqual([false, true]);
    expect(await wants("?p=samples")).toEqual([false, true]);
    expect(await wants("?open=video")).toEqual([false, true]);
    game.freeVideoOpened();
    expect(game.wantsFreeVideo()).toBe(false);
  });
});
