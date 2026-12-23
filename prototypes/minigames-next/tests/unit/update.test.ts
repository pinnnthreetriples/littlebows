// A new build of the game and a wheel the owner edited (scenes/homeUpdate.ts, services/reload.ts): each thing that keeps the page from
// starting over for them by itself, the once that keeps it from a loop, and what of the address and the tab it leaves alone. In a browser: tests/bot/update.spec.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

describe("when a new build is taken", () => {
  const now = { ms: 0 };
  const calm = { own: "main-A.js", served: "main-B.js", asleep: false, touching: false, still: 0, down: false, practice: false, unsettled: false, writes: false, wheel: false };
  const is = { ...calm };
  const reloadFor = vi.fn(), reloadOnce = vi.fn();
  let startOver: typeof import("../../src/scenes/homeUpdate").startOver;
  beforeEach(async () => {
    vi.resetModules();
    reloadFor.mockClear();
    reloadOnce.mockClear();
    Object.assign(is, calm, { still: 31_000 });
    now.ms = 61_000;
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("performance", { now: () => now.ms });
    vi.doMock("../../src/core/loop", () => ({ isSleeping: () => is.asleep, touching: () => is.touching, quietFor: (ms: number) => is.still > ms }));
    vi.doMock("../../src/ui/dom/down", () => ({ downShown: () => is.down }));
    vi.doMock("../../src/services/api", () => ({ servedBuild: () => is.served, writesOnWay: () => is.writes }));
    vi.doMock("../../src/services/game", () => ({ inPractice: () => is.practice, unsettled: () => is.unsettled, wheelChanged: () => is.wheel }));
    vi.doMock("../../src/services/reload", () => ({ ownBuild: () => is.own, reloadFor, reloadOnce }));
    ({ startOver } = await import("../../src/scenes/homeUpdate"));
  });
  const taken = (cameBack = -Infinity): boolean => {
    startOver(cameBack);
    return reloadFor.mock.calls.length > 0;
  };
  /** the same moment, for the edited wheel */
  const wheelTaken = (): boolean => {
    is.wheel = true;
    startOver(-Infinity);
    return reloadOnce.mock.calls.length > 0;
  };

  it("half a minute without a touch, nothing open and nothing on its way", () => {
    expect(taken()).toBe(true);
    expect(reloadFor).toHaveBeenCalledWith("main-B.js");
  });
  it.each<[string, Partial<typeof calm>]>([
    ["the same build", { served: "main-A.js" }],
    ["a server that names none", { served: "" }],
    ["a page that does not know its own (the demo, the lab)", { own: "" }],
    ["touched less than half a minute ago", { still: 29_000 }],
    ["the owner's practice", { practice: true }],
  ])("not: %s; the edited wheel does not ask for that", (_, x) => {
    Object.assign(is, x);
    expect(taken()).toBe(false);
    expect(wheelTaken()).toBe(true);
  });
  it.each<[string, Partial<typeof calm>]>([
    ["a finger that lies still", { touching: true }],
    ["the loop asleep (Telegram's «deactivated»)", { asleep: true }],
    ["the screen of a failure", { down: true }],
    ["a request without its answer, a payment on its way, a gift to show", { unsettled: true }],
    ["a change on its way to the server", { writes: true }],
  ])("not, and not for the edited wheel: %s", (_, x) => {
    Object.assign(is, x);
    expect(taken()).toBe(false);
    expect(wheelTaken()).toBe(false);
  });
  it("not while the page is hidden, nor a new build in its first minute", () => {
    vi.stubGlobal("document", { hidden: true });
    expect(taken()).toBe(false);
    expect(wheelTaken()).toBe(false);
    is.wheel = false;
    vi.stubGlobal("document", { hidden: false });
    now.ms = 59_000;
    expect(taken()).toBe(false);
    expect(wheelTaken()).toBe(true);
  });
  it("one start at a time: the edited wheel comes with the new build", () => {
    expect(wheelTaken()).toBe(true);
    expect(reloadFor).not.toHaveBeenCalled();
  });
  it("at once when the page has just come back and was not touched since", () => {
    // back 2 s ago, the last touch a second before that; then a touch a second after the return
    is.still = 3000;
    expect(taken(now.ms - 2000)).toBe(true);
    reloadFor.mockClear();
    is.still = 1000;
    expect(taken(now.ms - 2000)).toBe(false);
    // back 10 s ago is no longer «just»
    is.still = 11_000;
    expect(taken(now.ms - 10_000)).toBe(false);
  });
});

describe("the page starts over for a build", () => {
  const tab = new Map<string, string>();
  const at = { pathname: "/next/", search: "", hash: "#tgWebAppData=x", href: "", reloads: 0, reload: () => void at.reloads++, replace: () => void at.reloads++ };
  let on = true;
  const load = async () => {
    vi.resetModules();
    return import("../../src/services/reload");
  };
  beforeEach(() => {
    vi.doUnmock("../../src/services/reload");
    tab.clear();
    on = true;
    at.reloads = 0;
    const go = (path: string): void => {
      const u = new URL(path, "https://game.example");
      Object.assign(at, { search: u.search, hash: u.hash, href: u.href });
    };
    go("/next/?tgWebAppStartParam=a#tgWebAppData=x");
    const may = <T,>(f: () => T): T => {
      if (!on) throw new Error("storage off");
      return f();
    };
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => may(() => tab.get(k) ?? null), setItem: (k: string, v: string) => may(() => void tab.set(k, v)), removeItem: (k: string) => may(() => void tab.delete(k)) });
    vi.stubGlobal("location", at);
    vi.stubGlobal("history", { state: null, replaceState: (_s: unknown, _t: string, path: string) => go(path) });
  });

  it("once a build, and a lost piece keeps its own reload", async () => {
    const r = await load();
    r.reloadFor("main-B.js");
    expect(at.reloads).toBe(1);
    const again = await load();
    again.reloadFor("main-B.js");
    expect(at.reloads, "it came up old").toBe(1);
    expect(again.reloadOnce(), "a lost piece").toBe(true);
    again.reloadFor("main-C.js");
    expect(at.reloads, "the build after it").toBe(3);
  });
  it("never with the storage off: it could not know that it had", async () => {
    on = false;
    (await load()).reloadFor("main-B.js");
    expect(at.reloads).toBe(0);
  });
  it("tells that start alone that it is not the player's", async () => {
    const r = await load();
    expect(r.renewed).toBe(false);
    r.reloadFor("main-B.js");
    expect((await load()).renewed).toBe(true);
    expect((await load()).renewed, "a reload by hand after it").toBe(false);
  });
  it("keeps the address but for the window its link asked for", async () => {
    at.search = "?open=withdraw&tgWebAppStartParam=a&p=samples";
    (await load()).reloadFor("main-B.js");
    expect([at.search, at.hash]).toEqual(["?tgWebAppStartParam=a", "#tgWebAppData=x"]);
  });
});
