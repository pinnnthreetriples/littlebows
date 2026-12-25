// A paid action against a failing server (services/game.ts over a made-up fetch): the request of a play whose answer was
// a server failure is sent again as it was, the price the page showed goes with a play for stars, an older read of the
// state never comes back over a newer answer, the room's prize is the server's amount, and a storage that refuses does
// not break a sale.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Answer = { status?: number; body?: unknown; raw?: string; wait?: Promise<void> };
const sent: { path: string; body: Record<string, unknown> | null }[] = [];
let answers: Record<string, Answer[]> = {};
let stars = 100;
let roomPrizes = [100, 5];
const stateOf = () => ({
  games: [{ id: 1, kind: "wheel", free_available: false, tiers: [{ id: 1, prizes: [], sectors: [
    { index: 0, prize_ids: [1], videos: 0, tries: 1, discount: 0, name: "", price_cents: 0, rarity: 0 },
    { index: 1, prize_ids: [2], videos: 2, tries: 0, discount: 0, name: "", price_cents: 0, rarity: 0 },
    { index: 2, prize_ids: [3], videos: 0, tries: 0, discount: 0, name: "", price_cents: 0, rarity: 0 },
    { index: 3, prize_ids: [4], videos: 0, tries: 0, discount: 20, name: "", price_cents: 0, rarity: 0 },
  ] }] }],
  tries: { balance: 0, price_stars: 25, packs: [], methods: [] },
  keys: 1, stars, wallet: { play: stars, out: 0 }, won_total: 0, room: { prizes: roomPrizes.map((s, i) => ({ id: i + 1, stars: s })) }, topup: { packs: [] }, offer: null,
});
const playOf = (id: number, balance: number, held = false) => ({
  play_id: id, prize_id: held ? 2 : 1, game_id: 1, order_id: null, videos: held ? 2 : 0, won_tries: held ? 0 : 1, discount: 0, product_name: "", price_cents: 0,
  free: false, tries: held ? 0 : 1, rarity: 0, sector: held ? 1 : 0, stars_balance: balance, held, offer: null,
  ...(held ? { cards: [{ id: 1, name: "a" }, { id: 2, name: "b" }] } : {}),
});

async function fakeFetch(url: string, init?: { body?: string }): Promise<unknown> {
  const path = url.replace(/\?.*$/, "");
  sent.push({ path, body: init?.body ? JSON.parse(init.body) : null });
  const a: Answer = answers[path]?.shift() ?? (path === "/api/state" ? { body: stateOf() } : path === "/api/wallet/history" ? { body: { items: [], next: null } } : { body: null });
  if (a.wait) await a.wait;
  const status = a.status ?? 200;
  return { ok: status < 400, status, headers: new Headers(), json: async () => (a.raw !== undefined ? JSON.parse(a.raw) : a.body ?? null) };
}

const store = new Map<string, string>();
let game: typeof import("../../src/services/game");
beforeEach(async () => {
  sent.length = 0;
  answers = {};
  stars = 100;
  roomPrizes = [100, 5];
  store.clear();
  vi.resetModules();
  vi.useRealTimers();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  vi.stubGlobal("location", { hostname: "game.example", search: "", hash: "", href: "https://game.example/next/" });
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", { addEventListener: () => undefined, visibilityState: "visible" });
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("fetch", fakeFetch);
  game = await import("../../src/services/game");
  await game.load();
});
const plays = () => sent.filter((x) => x.path === "/api/play").map((x) => x.body!);

describe("a paid play", () => {
  it("says the price the page showed", async () => {
    answers["/api/play"] = [{ body: playOf(7, 75) }];
    await game.askPlay(1, 1);
    expect(plays()[0]).toMatchObject({ pay: "stars", price: 25 });
    expect(game.getWallet().stars).toBe(75);
  });

  it("is sent again as it was after a server failure, and a new one after its answer", async () => {
    answers["/api/play"] = [{ status: 500 }, { body: playOf(7, 75) }, { body: playOf(8, 50) }];
    await expect(game.askPlay(1, 1)).rejects.toMatchObject({ status: 500 });
    await game.askPlay(1, 1);
    await game.askPlay(1, 1);
    const ids = plays().map((b) => b.request_id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("is sent again by itself when 200 came with a broken body", async () => {
    vi.useFakeTimers();
    answers["/api/play"] = [{ raw: "{\"play_id\":" }, { body: playOf(7, 75) }];
    const asked = game.askPlay(1, 1);
    await vi.advanceTimersByTimeAsync(2000);
    await asked;
    const ids = plays().map((b) => b.request_id);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  it("a refusal ends the request: the next tap is a new one", async () => {
    answers["/api/play"] = [{ status: 409, body: { error: "price_changed", message: "x" } }, { body: playOf(7, 50) }];
    await expect(game.askPlay(1, 1)).rejects.toMatchObject({ code: "price_changed" });
    await game.askPlay(1, 1);
    const ids = plays().map((b) => b.request_id);
    expect(ids[1]).not.toBe(ids[0]);
  });

  it("whose deck was opened after a lost answer is not brought back by the next play", async () => {
    // the proxy said the bot was away three times over (the play was written all the same)
    vi.useFakeTimers();
    answers["/api/play"] = [{ status: 503 }, { status: 503 }, { status: 503 }, { body: playOf(8, 50) }];
    answers["/api/plays/last"] = [{ body: playOf(7, 75, true) }];
    const lost = expect(game.askPlay(1, 1)).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(6000);
    await lost;
    vi.useRealTimers();
    expect(await game.resync()).toBe(true);
    await game.askPlay(1, 1);
    const ids = plays().map((b) => b.request_id);
    expect(ids[3]).not.toBe(ids[0]);
  });
});

describe("the gift of the day that waits for its window", () => {
  it("is the player's already: its try is spent before any stars", async () => {
    answers["/api/play"] = [{ body: { ...playOf(7, 100), won_tries: 0, streak_days: 3, streak_gift: { kind: "try", amount: 1 } } }, { body: playOf(8, 100) }];
    await game.askPlay(1, 1); // the wheel's own play: its window comes right after it, and the numbers wait for it …
    expect(game.nextSpin()).toBe("stars");
    game.streakLanded(); // … but not when the player goes on into the room
    expect(game.streakGift(), "the window is still to come").toMatchObject({ kind: "try", n: 1 });
    await game.askPlay(1, 1);
    expect(plays()[1]).not.toHaveProperty("pay");
  });
});

describe("what only this page knows of (a new build waits for it)", () => {
  it("a play without its answer, until the answer", async () => {
    expect(game.unsettled()).toBe(false);
    answers["/api/play"] = [{ status: 500 }, { body: playOf(7, 75) }];
    await expect(game.askPlay(1, 1)).rejects.toMatchObject({ status: 500 });
    expect(game.unsettled(), "the next tap must send the same request").toBe(true);
    const { play, prize } = await game.askPlay(1, 1);
    expect(game.unsettled(), "nor before its window").toBe(true);
    game.applyWin({ index: 0, prize: prize!, play, paid: true, wallet: game.getWallet() });
    expect(game.unsettled()).toBe(false);
  });

  it("a payment, from its invoice to its stars", async () => {
    const ends = [game.payBegun(), game.payBegun()];
    ends[0]();
    ends[0]();
    expect(game.unsettled(), "an end told twice is one end").toBe(true);
    ends[1]();
    expect(game.unsettled()).toBe(false);
    vi.useFakeTimers();
    const seen = game.watchWallet(() => game.getWallet().stars > 100);
    expect(game.unsettled(), "the wallet is watched for it").toBe(true);
    stars = 150;
    await vi.advanceTimersByTimeAsync(1000);
    expect(await seen).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(game.unsettled()).toBe(false);
  });
});

describe("the wallet", () => {
  it("keeps a play's answer over a read of the state asked before it", async () => {
    let free!: () => void;
    answers["/api/state"] = [{ body: stateOf(), wait: new Promise<void>((r) => (free = r)) }];
    const read = game.refresh();
    answers["/api/play"] = [{ body: playOf(7, 75) }];
    await game.askPlay(1, 1);
    stars = 75; // what the server says from now on
    free();
    await read;
    expect(game.getWallet().stars).toBe(75);
  });

  it("takes the later of two reads", async () => {
    let free!: () => void;
    answers["/api/state"] = [{ body: stateOf(), wait: new Promise<void>((r) => (free = r)) }, { body: { ...stateOf(), stars: 60, wallet: { play: 60, out: 0 } } }];
    const old = game.refresh();
    await game.refresh();
    free();
    await old;
    expect(game.getWallet().stars).toBe(60);
  });
});

describe("the room", () => {
  it("shows the server's amount when its wheel was edited since it was drawn", async () => {
    answers["/api/room/spin"] = [{ body: { spin_id: 1, prize_id: 1, index: 0, stars: 5, keys: 0, stars_balance: 105 } }];
    const r = await game.roomSpin();
    expect(r.prize.n).toBe(5);
    expect(r.index).toBe(1); // the sector that shows 5
    expect(game.wheelChanged()).toBe(true);
  });

  it("shows an amount no sector has", async () => {
    answers["/api/room/spin"] = [{ body: { spin_id: 1, prize_id: 9, index: 0, stars: 7, keys: 0, stars_balance: 107 } }];
    expect((await game.roomSpin()).prize).toMatchObject({ kind: "stars", n: 7 });
  });
});

describe("a deck's sale", () => {
  it("gives its keys when the storage refuses", async () => {
    answers["/api/play"] = [{ body: playOf(7, 75, true) }];
    await game.askPlay(1, 1);
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => { throw new Error("denied"); } });
    answers["/api/play/choose"] = [{ body: { keys: 2 } }];
    expect(await game.choose([1])).toBe(2);
    expect(game.getWallet().keys).toBe(2);
  });
});

describe("the owner's mode switched on in the middle of a paid play", () => {
  const owner = async (): Promise<void> => {
    answers["/api/state"] = [{ body: { ...stateOf(), admin: true } }];
    await game.load();
  };

  it("waits for its answer through the repeats, sends the play no more often, and takes the answer first", async () => {
    await owner();
    vi.useFakeTimers();
    answers["/api/play"] = [{ status: 503 }, { status: 503 }, { body: playOf(7, 75) }];
    const played = game.askPlay(1, 1);
    const on = game.setPractice(true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(game.inPractice(), "the play is not answered yet").toBe(false);
    await vi.advanceTimersByTimeAsync(4000);
    expect((await played).play?.play_id).toBe(7);
    await on;
    expect(game.inPractice()).toBe(true);
    expect(game.getWallet().stars).toBe(75);
    const ids = plays().map((b) => b.request_id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
  });

  it("does not hang on a server that never answers, and the lost play is asked again as it was", async () => {
    await owner();
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (url: string, init: { body?: string; signal: AbortSignal }) => (url.endsWith("/api/play")
      ? (void fakeFetch(url, init), new Promise((_, no) => init.signal.addEventListener("abort", () => no(new Error("aborted")))))
      : fakeFetch(url, init)));
    const lost = expect(game.askPlay(1, 1)).rejects.toMatchObject({ code: "network" });
    const on = game.setPractice(true);
    await vi.advanceTimersByTimeAsync(36_000);
    await lost;
    await on;
    expect(game.inPractice()).toBe(true);
    const sentTimes = plays().length;
    await game.askPlay(1, 1);
    expect(plays(), "a made-up play is not sent").toHaveLength(sentTimes);
    await game.setPractice(false);
    vi.stubGlobal("fetch", fakeFetch);
    answers["/api/play"] = [{ body: playOf(7, 75) }];
    await game.askPlay(1, 1);
    expect(new Set(plays().map((b) => b.request_id)).size, "one play however often it was sent").toBe(1);
  });

  it("is refused to a player", async () => {
    await game.setPractice(true);
    await game.setPretend({ stars: 999 } as never);
    expect(game.inPractice()).toBe(false);
    expect(game.getWallet().stars).toBe(100);
    expect(sent.some((x) => x.path.startsWith("/api/admin/"))).toBe(false);
  });
});
