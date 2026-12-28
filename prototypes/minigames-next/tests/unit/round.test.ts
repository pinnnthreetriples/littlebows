// The round of «Сапёр» that waits for the player and the plays he has not seen (services/game.ts and services/sapper.ts against a
// made-up server): one play however often he comes, the tries it won kept back until its window, an outcome owed after a reload.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bodies, fresh, open, playBody, server, store, type Game } from "./game-server";

const started = vi.hoisted(() => [] as string[]);
vi.mock("../../src/services/events", async (real) => ({ ...(await real<object>()), gameStarted: (game: string) => void started.push(game) }));

let game: Game;
let sapper: typeof import("../../src/services/sapper");
const start = async (search = ""): Promise<void> => {
  game = await open(search);
  sapper = await import("../../src/services/sapper");
};
/** a new page on the same device */
const reload = async (): Promise<void> => {
  server.sent.length = 0;
  await start();
};
const sector = (index: number, prize: Record<string, unknown>) => ({ index, prize_ids: [index + 1], videos: 0, tries: 0, discount: 0, name: "", price_cents: 0, rarity: 0, ...prize });
const wheel = { id: 1, kind: "wheel", free_available: false, tiers: [{ id: 1, prizes: [], sectors: [sector(0, { tries: 1 }), sector(1, { videos: 2 }), sector(2, { videos: 1 }), sector(3, {})] }] };
const mines = { id: 2, kind: "mines", free_available: false, tiers: [{ id: 2, prizes: [], sectors: [sector(0, { tries: 3 }), sector(1, { videos: 1 }), sector(2, {})] }] };
const balance = (n: number) => ({ balance: n, price_stars: 25, packs: [], methods: ["stars"] });
/** a play of «Сапёр» that won three tries (`over`: what is different) */
const hats = (over: Record<string, unknown> = {}) => playBody({ game_id: 2, play_id: 20, won_tries: 3, tries: 3, sector: 0, params: { reveal: [0, 0, 0] }, ...over });
const bomb = hats({ won_tries: 0, tries: 0, sector: 2, params: { reveal: [2], bomb: true } });
const answer = (body: unknown, more: { status?: number; wait?: Promise<void> } = {}): void => void (server.answers["/api/play"] ??= []).push({ body, ...more });
const lastSays = (body: unknown, status?: number): void => void (server.answers["/api/plays/last"] ??= []).push({ body, status });
const byId = (id: number, body: unknown, status?: number): void => void (server.answers[`/api/plays/last?play=${id}`] ??= []).push({ body, status });
const asked = (): string[] => server.sent.filter((x) => x.path === "/api/plays/last").map((x) => x.url);
const unseen = (): unknown => JSON.parse(store.get("lbUnseen") ?? "{}");
const gate = (): { wait: Promise<void>; free: () => void } => {
  let free!: () => void;
  const wait = new Promise<void>((r) => (free = r));
  return { wait, free };
};

beforeAll(async () => void (await open()), 60_000);
beforeEach(async () => {
  fresh();
  started.length = 0;
  server.state = { games: [wheel, mines], tries: balance(1) };
  await start();
  server.sent.length = 0;
});

describe("the round on the table", () => {
  it("is asked once: a second visit joins the request on its way, a later one is given the round", async () => {
    const { wait, free } = gate();
    answer(hats(), { wait });
    const first = sapper.askRound(), second = sapper.askRound();
    expect(second).toBe(first);
    expect(game.roundHere()).toBeNull();
    free();
    const play = await first;
    expect([play.reveal.length, play.bomb, play.result.prize.kind]).toEqual([3, false, "ticket"]);
    expect(await sapper.askRound()).toBe(play);
    expect(sapper.sapperWaits()).toMatchObject({ play, opened: [], over: false });
    expect([bodies("/api/play").length, started]).toEqual([1, ["sapper"]]);
    game.hatOpened(4);
    game.hatOpened(1);
    game.hatOpened(4);
    expect(game.roundHere()).toMatchObject({ opened: [4, 1], over: false });
    game.hatOpened(7);
    expect(game.roundHere()).toMatchObject({ opened: [4, 1, 7], over: true });
    game.applyWin(play.result);
    sapper.sapperSeen();
    expect(sapper.sapperWaits()).toBeNull();
  });

  it("a failed request leaves none, tells whoever asked, and the next one is the same paid request again", async () => {
    vi.useFakeTimers();
    answer(null, { status: 500 });
    const first = sapper.askRound(), second = sapper.askRound();
    const failed = Promise.all([expect(first).rejects.toMatchObject({ status: 500 }), expect(second).rejects.toMatchObject({ status: 500 })]);
    await vi.advanceTimersByTimeAsync(9000);
    await failed;
    expect([game.roundHere(), started]).toEqual([null, []]);
    answer(hats());
    await sapper.askRound();
    const ids = bodies("/api/play").map((b) => b.request_id);
    expect([ids.length, new Set(ids).size]).toEqual([2, 1]);
  });

  it("is refused while another game's play is on its way", async () => {
    const { wait, free } = gate();
    answer(playBody(), { wait });
    const spin = game.spin();
    await expect(sapper.askRound()).rejects.toMatchObject({ code: "busy" });
    free();
    await spin;
    expect(game.roundHere()).toBeNull();
  });

  it("says it is coming while it is asked and while it lies there", async () => {
    const { wait, free } = gate();
    answer(hats(), { wait });
    expect(sapper.roundComing()).toBe(false);
    const asked = sapper.askRound();
    expect(sapper.roundComing()).toBe(true);
    free();
    await asked;
    expect(sapper.roundComing()).toBe(true);
    sapper.sapperSeen();
    expect(sapper.roundComing()).toBe(false);
  });

  it("dropped with its window never up, it is owed at the next look", async () => {
    answer(hats());
    await sapper.askRound();
    byId(20, hats());
    await game.checkHeld();
    expect(game.owedPlay(), "this page still plays it").toBeNull();
    game.dropRound();
    await game.checkHeld();
    expect([game.owedPlay()?.play_id, unseen()]).toEqual([20, { 2: 20 }]);
  });

  it("the practice drops it, and the real play stays unseen", async () => {
    server.state.admin = true;
    await reload();
    answer(hats());
    await sapper.askRound();
    await game.setPractice(true);
    expect([game.roundHere(), unseen()]).toEqual([null, { 2: 20 }]);
    await game.setPretend({ tries: 5 });
    await sapper.askRound();
    expect(game.getWallet().tries, "a made-up round keeps nothing back").toBe(4);
    await game.setPretend({ tries: 7 });
    expect([game.roundHere(), game.getWallet().tries, unseen()]).toEqual([null, 7, { 2: 20 }]);
  });
});

describe("the tries won", () => {
  it("show each with their own window, a state read and other games in between", async () => {
    const tries = () => game.getWallet().tries;
    server.state.tries = balance(2);
    await game.refresh();
    // a round of «Сапёр» takes one of two, wins three and is left
    answer(hats({ tries: 4 }));
    const round = await sapper.askRound();
    expect(tries()).toBe(1);
    // the wheel takes the other and wins two, its gift of a day one more
    answer(playBody({ won_tries: 2, tries: 6, streak_days: 3, streak_gift: { kind: "try", amount: 1 } }));
    const spun = await game.spin();
    expect([tries(), game.tryComing()]).toEqual([0, true]);
    server.state.tries = balance(6);
    await game.refresh();
    expect(tries(), "a read of the state says nothing of them").toBe(0);
    game.applyWin(spun);
    expect(tries(), "the wheel's two").toBe(2);
    game.applyWin(round.result);
    sapper.sapperSeen();
    expect(tries(), "the round's three").toBe(5);
    game.streakLanded();
    expect([tries(), game.tryComing()]).toEqual([6, false]);
    expect(game.last()?.play_id, "the chests and the sale answer for the round").toBe(20);
  });

  it("show when the round leaves the table", async () => {
    answer(hats());
    await sapper.askRound();
    game.dropRound();
    expect(game.getWallet().tries).toBe(3);
  });
});

describe("a play not seen", () => {
  it("broken off before its window shows the tries it won and is owed at the next look", async () => {
    answer(hats({ game_id: 1, won_tries: 2, tries: 3, sector: 0, params: undefined }));
    await game.spin();
    expect(game.getWallet().tries).toBe(1);
    let told = 0;
    game.onWallet((w) => (told = w.tries));
    game.breakOff(20);
    expect([game.getWallet().tries, told, unseen()]).toEqual([3, 3, { 1: 20 }]);
    byId(20, hats({ game_id: 1, won_tries: 2, tries: 3, params: undefined }));
    await game.checkHeld();
    expect(game.owedPlay()?.play_id).toBe(20);
  });

  it("is stored until its window, and holds the page for half an hour", async () => {
    vi.useFakeTimers();
    answer(hats());
    const play = await sapper.askRound();
    expect([unseen(), game.unsettled()]).toEqual([{ 2: 20 }, true]);
    vi.advanceTimersByTime(31 * 60_000);
    expect(game.unsettled()).toBe(false);
    game.applyWin(play.result);
    expect([unseen(), game.unsettled()]).toEqual([{}, false]);
  });

  it("is no deck left behind while this page plays it", async () => {
    const won = playBody({ videos: 2, held: true, sector: 1, cards: [{ id: 1, name: "a" }] });
    answer(won);
    const spun = await game.spin();
    lastSays(won);
    expect(await game.checkHeld()).toBe(false);
    game.applyWin(spun);
    lastSays(won);
    expect([await game.checkHeld(), game.heldGame()]).toEqual([true, "wheel"]);
  });

  it("is left out of the history, its daily gift is not", async () => {
    answer(hats());
    await sapper.askRound();
    const items = [{ id: "p20:tries" }, { id: "p20:gift", gift: true }, { id: "p2:tries" }, { id: 5 }];
    server.answers["/api/wallet/history"] = [{ body: { items, next: null } }, { body: { items, next: null } }];
    expect((await game.history()).items.map((x) => x.id)).toEqual(["p20:gift", "p2:tries", 5]);
    game.applyWin((await sapper.askRound()).result);
    expect((await game.history()).items).toHaveLength(4);
  });

  it.each(["not json", "7", "null", '{"2":"x"}'])("stored as %s breaks nothing", async (junk) => {
    store.set("lbUnseen", junk);
    await reload();
    expect([asked(), game.owedPlay()]).toEqual([["/api/plays/last"], null]);
    answer(hats());
    await sapper.askRound();
    expect(unseen()).toEqual({ 2: 20 });
  });

  it("a storage that refuses breaks nothing", async () => {
    const full = () => {
      throw new Error("quota");
    };
    vi.stubGlobal("localStorage", { getItem: full, setItem: full, removeItem: full });
    answer(hats());
    const play = await sapper.askRound();
    expect(game.unsettled()).toBe(true);
    game.applyWin(play.result);
    expect([game.unsettled(), game.getWallet().tries]).toEqual([false, 3]);
  });
});

describe("an outcome owed after a reload", () => {
  const left = async (play: unknown, stored: Record<number, number> = { 2: 20 }): Promise<void> => {
    store.set("lbUnseen", JSON.stringify(stored));
    byId(20, play);
    await reload();
  };

  it("of «Сапёр» is a round that is over, until its window", async () => {
    await left(hats());
    expect(asked()).toEqual(["/api/plays/last", "/api/plays/last?play=20"]);
    const round = sapper.sapperWaits()!;
    expect(round).toMatchObject({ over: true, opened: [], play: { bomb: false, result: { play: { play_id: 20 } } } });
    expect(round.play.reveal.map((p) => p.n)).toEqual([3, 3, 3]);
    expect([game.deckLeft(), game.roundHere(), unseen()]).toEqual([false, null, { 2: 20 }]);
    game.applyWin(round.play.result);
    sapper.sapperSeen();
    expect([sapper.sapperWaits(), game.owedPlay(), unseen(), game.last()?.play_id]).toEqual([null, null, {}, 20]);
  });

  it("a bomb is told too, after the wins", async () => {
    store.set("lbUnseen", JSON.stringify({ 2: 20, 1: 7 }));
    byId(7, playBody({ won_tries: 1, tries: 1 }));
    await left(bomb, { 2: 20, 1: 7 });
    expect(game.owedPlay()?.play_id).toBe(7);
    expect(sapper.sapperWaits()?.play.bomb).toBe(true);
    expect(game.takeOwed()).toMatchObject({ play: { play_id: 7 }, prize: { kind: "ticket" } });
    expect([game.last()?.play_id, game.owedPlay()?.play_id]).toEqual([7, 20]);
  });

  const video = { videos: 2, won_tries: 0, sector: 1 }, off = { discount: 20, won_tries: 0 };
  it.each([
    ["videos still held", { ...video, held: true, cards: [{ id: 1, name: "a" }] }, true],
    ["an open sale", { ...off, sale: { percent: 20, state: "held" } }, true],
    ["a coupon", { ...off, coupon: true }, true],
    ["videos sent to the chat", video, false],
    ["a sale that is over", { ...off, sale: { percent: 20, state: "done" } }, false],
    ["a discount without a sale", off, false],
    ["the wheel's miss", { won_tries: 0 }, false],
  ])("%s: owed %s", async (_, over, owedToo) => {
    await left(playBody({ play_id: 20, ...over }), { 1: 20 });
    expect([!!game.owedPlay(), unseen(), game.deckLeft()]).toEqual([owedToo, owedToo ? { 1: 20 } : {}, false]);
    expect(sapper.sapperWaits()).toBeNull();
  });

  it("the server no longer tells of is forgotten", async () => {
    await left(null);
    expect([game.owedPlay(), unseen()]).toEqual([null, {}]);
  });

  it("given by the plain question too is owed, not a deck left behind", async () => {
    const won = hats({ videos: 1, won_tries: 0, held: true, cards: [{ id: 1, name: "a" }] });
    lastSays(won);
    await left(won);
    expect([game.deckLeft(), game.owedPlay()?.play_id]).toEqual([false, 20]);
    // even while the question by its id has no answer
    lastSays(won);
    server.answers["/api/plays/last?play=20"] = [{ status: 503 }];
    await reload();
    expect([game.deckLeft(), game.owedPlay()?.play_id]).toEqual([false, 20]);
  });

  it("given to be shown is not told again by itself on this page, and stays stored for the next start", async () => {
    const won = playBody({ play_id: 20, won_tries: 1, tries: 1 });
    await left(won, { 1: 20 });
    expect(game.takeOwed()?.play.play_id).toBe(20);
    // its window never came: neither question brings it back
    lastSays(won);
    await game.checkHeld();
    expect([game.owedPlay(), game.deckLeft(), unseen()]).toEqual([null, false, { 1: 20 }]);
    byId(20, won);
    await reload();
    expect(game.owedPlay()?.play_id).toBe(20);
  });

  it("without an answer is asked again at the next look, and only until then", async () => {
    store.set("lbUnseen", JSON.stringify({ 2: 20 }));
    byId(20, null, 503);
    await reload();
    expect([game.owedPlay(), unseen()]).toEqual([null, { 2: 20 }]);
    byId(20, hats());
    server.sent.length = 0;
    await game.checkHeld();
    await game.checkHeld();
    expect(game.owedPlay()?.play_id).toBe(20);
    expect(asked().filter((x) => x.endsWith("=20"))).toHaveLength(1);
  });
});

describe("the chests that wait", () => {
  const deck = playBody({ videos: 2, held: true, sector: 1, cards: [{ id: 1, name: "a" }] });

  it("stay when the server does not answer", async () => {
    lastSays(deck);
    await reload();
    lastSays(null, 503);
    expect([await game.deckWaits(), game.deckLeft()]).toEqual([true, true]);
    lastSays(null);
    expect(await game.deckWaits()).toBe(false);
  });

  it.each([
    ["the deck", "/api/play/choose", { keys: 2 }, () => game.choose([1])],
    ["the chests", "/api/play/chest", { outcome: "one", chest: 0, keys: 1, tries: 3 }, () => game.chooseChests("one", { chests: [0] })],
  ] as const)("are gone once the choice of %s is answered", async (_, path, body, choose) => {
    lastSays(deck);
    await reload();
    game.takeHeld();
    // a look made while they were open
    lastSays(deck);
    expect(await game.checkHeld()).toBe(true);
    server.answers[path] = [{ body }];
    await choose();
    expect([game.deckLeft(), game.heldGame()]).toEqual([false, null]);
  });

  const off = playBody({ play_id: 33, videos: 0, held: false, cards: [], discount: 20, sale: { percent: 20, state: "held" } });
  /** the chests of a discount left before they stood on the screen */
  const leftSale = async (): Promise<void> => {
    answer(off);
    game.applyWin(await game.spin());
    game.leaveDeck();
    server.sent.length = 0;
  };

  it("of a discount left unseen stay while its sale is open, though the server holds no video", async () => {
    await leftSale();
    lastSays(off);
    byId(33, off);
    expect([await game.deckWaits(), game.deckLeft(), game.heldGame()]).toEqual([true, true, "wheel"]);
    expect(asked()).toContain("/api/plays/last?play=33");
    // no answer changes nothing
    lastSays(off);
    byId(33, null, 503);
    expect(await game.deckWaits()).toBe(true);
    lastSays(null, 503);
    byId(33, { ...off, sale: { percent: 20, state: "rest" } });
    expect(await game.deckWaits()).toBe(true);
  });

  it.each([
    ["is over", { ...off, sale: { percent: 20, state: "done" } }],
    ["the server no longer tells of", null],
  ])("of a discount go once it %s", async (_, now) => {
    await leftSale();
    lastSays(now);
    byId(33, now);
    expect([await game.deckWaits(), game.deckLeft()]).toEqual([false, false]);
  });

  it("of «Сапёр» say so", async () => {
    lastSays({ ...deck, game_id: 2, params: { reveal: [1, 1, 1] } });
    server.state.games = [wheel];
    await reload();
    expect(game.heldGame()).toBe("mines");
  });
});

describe("a discount whose chests have not stood", () => {
  const sale = { percent: 20, state: "held" };
  const won = playBody({ play_id: 20, discount: 20, sale });
  const hatsWon = hats({ won_tries: 0, discount: 20, sale });

  it.each(["the wheel", "«Сапёр»"])("of %s: its window keeps it stored and under way, so a page gone here tells it again", async (of) => {
    const mines2 = of === "«Сапёр»", play = mines2 ? hatsWon : won, stored = { [mines2 ? 2 : 1]: 20 };
    answer(play);
    if (mines2) {
      const round = await sapper.askRound();
      game.applyWin(round.result);
      sapper.sapperSeen();
    } else game.applyWin(await game.spin());
    lastSays(play);
    byId(20, play);
    await game.checkHeld();
    expect([unseen(), game.owedPlay(), game.deckLeft(), game.unsettled()], "not owed on this page").toEqual([stored, null, false, true]);
    // left before the chests came (a slow network): they wait here, and only here
    game.leaveDeck();
    lastSays(play);
    byId(20, play);
    expect([await game.checkHeld(), game.owedPlay()]).toEqual([true, null]);
    byId(20, play);
    await reload();
    expect(game.owedPlay()?.play_id).toBe(20);
  });

  it.each([
    ["they stand", () => Promise.resolve(game.saleSeen())],
    ["its choice is answered", () => {
      server.answers["/api/play/sale"] = [{ body: { ...sale, state: "done" } }];
      return game.chooseSale("skip", null);
    }],
  ] as const)("is told no more once %s", async (_, stand) => {
    answer(won);
    game.applyWin(await game.spin());
    await stand();
    expect([unseen(), game.unsettled()]).toEqual([{}, false]);
  });
});

describe("an owed win whose window never came", () => {
  it.each([
    ["videos", { videos: 2, held: true, sector: 1, cards: [{ id: 1, name: "a" }] }],
    ["an open discount", { discount: 20, sale: { percent: 20, state: "held" } }],
  ])("of %s waits as chests left behind, before a new spin", async (_, over) => {
    const won = playBody({ play_id: 20, ...over });
    store.set("lbUnseen", JSON.stringify({ 1: 20 }));
    byId(20, won);
    await reload();
    expect(game.takeOwed()?.play.play_id).toBe(20);
    lastSays(won);
    expect([await game.checkHeld(), game.owedPlay()]).toEqual([true, null]);
    expect(game.takeHeld()?.play.play_id).toBe(20);
  });

  it("of a discount whose chests stood since does not come back", async () => {
    const won = playBody({ play_id: 20, discount: 20, sale: { percent: 20, state: "held" } });
    store.set("lbUnseen", JSON.stringify({ 1: 20 }));
    byId(20, won);
    await reload();
    game.applyWin({ ...game.takeOwed()!, index: 0, paid: false, wallet: game.getWallet() });
    game.saleSeen();
    lastSays({ ...won, sale: { percent: 20, state: "rest" } });
    expect(await game.checkHeld()).toBe(false);
  });
});

describe("the home's discount", () => {
  const off = (percent: number, left: number) => ({ percent, left, scope: "video" });
  const coupon = (percent: number) => hats({ won_tries: 0, discount: percent, coupon: true, offer: off(percent, 86_400) });
  const stateSays = (percent: number, left: number) => void (server.state.offer = off(percent, left));
  const pct = () => game.getOffer()?.pct;

  it("does not tell the coupon of the round on the table before its window", async () => {
    stateSays(10, 600);
    await game.refresh();
    answer(coupon(20));
    const round = await sapper.askRound();
    stateSays(20, 86_300);
    await game.refresh();
    expect(pct()).toBe(10);
    game.applyWin(round.result);
    sapper.sapperSeen();
    expect(pct()).toBe(20);
  });

  it("is not made smaller by a round that waited, and its clock is the server's", async () => {
    answer(coupon(20));
    const round = await sapper.askRound();
    answer(playBody({ play_id: 21, discount: 30, coupon: true, offer: off(30, 86_400) }));
    game.applyWin(await game.spin());
    stateSays(30, 500);
    game.applyWin(round.result);
    sapper.sapperSeen();
    expect(pct()).toBe(30);
    await vi.waitFor(() => expect(game.offerLeft(game.getOffer()!)).toBeLessThanOrEqual(500));
  });
});
