// A spin of the wheel that broke between the server's answer and its window (scenes/homePlay.ts): the play not shown is looked for
// before a next spin may write its own mark over it.
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ resync: vi.fn(), owedWheel: vi.fn(), breakOff: vi.fn(), spin: vi.fn(), notice: vi.fn(), closed: false, after: [] as (() => void)[] }));
const nothing = vi.hoisted(() => () => undefined);
vi.mock("gsap", () => ({ default: { to: nothing, delayedCall: (_: number, fn: () => void) => void m.after.push(fn) } }));
vi.mock("pixi.js", () => ({ Container: class {}, Rectangle: class {} }));
vi.mock("../../src/core/assets", () => ({ acquire: nothing }));
vi.mock("../../src/core/nav", () => ({ navBusy: () => false, popOverlay: nothing, pushOverlay: nothing }));
vi.mock("../../src/core/telegram", () => ({ haptic: nothing }));
vi.mock("../../src/core/telemetry", () => ({ setScene: nothing }));
vi.mock("../../src/games/wheel/play", () => ({ overlayOpen: () => false }));
vi.mock("../../src/games/wheel/round", () => ({ giveBack: nothing, land: nothing, take: nothing, startSpin: () => {
  throw new TypeError("a broken wheel");
} }));
vi.mock("../../src/games/wheel/spin", () => ({ settleBack: nothing }));
vi.mock("../../src/games/wheel/win", () => ({ winDuring: nothing }));
vi.mock("../../src/screens/sheets", () => ({ giftAhead: nothing, openAlmost: nothing, openTelegramOnly: nothing }));
vi.mock("../../src/services/api", () => ({ ApiError: class extends Error {}, DEMO: false, dev: () => null }));
vi.mock("../../src/services/events", () => ({ gameEnded: nothing, gameLeft: nothing, gameStarted: nothing }));
vi.mock("../../src/services/game", () => ({
  breakOff: m.breakOff, owedWheel: m.owedWheel, resync: m.resync, spin: m.spin, deckLeft: () => false, heldGame: () => null,
  getWallet: () => ({ stars: 0, tries: 0, price: 25 }), spinForStars: () => false, streakGift: () => null, telegramOnly: () => null,
  owedOfSapper: () => null, wheelClosed: () => m.closed,
}));
vi.mock("../../src/services/intro", () => ({ markIntroDone: nothing }));
vi.mock("../../src/services/session", () => ({ toChat: nothing }));
vi.mock("../../src/ui/notice", () => ({ notice: m.notice, noticeError: nothing }));

const { HomePlay } = await import("../../src/scenes/homePlay");

const host = () => ({
  now: { busy: false, win: null, resuming: false, chestOpen: false, mode: "game", intro: false, here: () => true },
  wheel: { S: { spinning: false }, root: {} },
  late: { turboReady: async () => undefined, turbo: null, tapHint: null, turboMade: null },
  grab: () => ({ release: () => 0, settle: nothing }),
  fit: () => ({ x: 0, y: 0, s: 1 }),
  layout: () => ({ width: 390, height: 844 }),
  root: {}, page: {}, gameUI: {}, hud: {}, gameBack: {}, days: {},
});

describe("a spin whose window never came", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.after.length = 0;
    m.resync.mockReset();
    m.spin.mockReset().mockResolvedValue({ index: 0, prize: { kind: "ticket", n: 1 }, play: { play_id: 20 }, paid: false });
    m.owedWheel.mockReset().mockReturnValue(null);
  });

  it("looks for the play before a next spin, and brings it", async () => {
    let answer!: () => void;
    m.resync.mockReturnValue(new Promise((r) => (answer = () => (m.owedWheel.mockReturnValue({ play_id: 20 }), r(false)))));
    const h = host(), play = new HomePlay(h as never), done = play.spin();
    await vi.waitFor(() => expect(m.resync).toHaveBeenCalled());
    expect(m.breakOff).toHaveBeenCalledWith(20);
    await play.spin();
    expect([h.now.busy, m.spin.mock.calls.length], "the next spin waits").toEqual([true, 1]);
    expect(h.now.resuming).toBe(false);
    answer();
    await done;
    expect([h.now.busy, h.now.resuming], "its window is on the way").toEqual([false, true]);
  });
});

describe("a closed wheel", () => {
  it("asks for no spin from its own game either (a deck won before had led him in): he is told why", async () => {
    m.closed = true;
    m.spin.mockReset();
    const h = host();
    await new HomePlay(h as never).spin().finally(() => void (m.closed = false));
    expect(m.spin).not.toHaveBeenCalled();
    expect(m.notice).toHaveBeenCalledTimes(1);
    expect(h.now.busy).toBe(false);
  });
});
