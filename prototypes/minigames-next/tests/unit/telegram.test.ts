// The start inside Telegram (core/telegram.ts, boot): the game is laid out for an upright phone only, so it asks
// Telegram to hold the orientation (lockOrientation, Bot API 8.0), and only while the page is upright.
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = (version: string, size: { w: number; h: number } = { w: 390, h: 844 }) => {
  const calls: string[] = [];
  const fn = (name: string) => () => void calls.push(name);
  const cmp = (a: string, b: string) => {
    const x = a.split(".").map(Number), y = b.split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
    return 0;
  };
  const WebApp = {
    initData: "user=1", version, platform: "android", isVersionAtLeast: (v: string) => cmp(version, v) >= 0,
    expand: fn("expand"), disableVerticalSwipes: fn("disableVerticalSwipes"), lockOrientation: fn("lockOrientation"),
    setHeaderColor: fn("setHeaderColor"), setBackgroundColor: fn("setBackgroundColor"), setBottomBarColor: fn("setBottomBarColor"),
  };
  const listeners = new Set<() => void>();
  vi.stubGlobal("window", { Telegram: { WebApp } });
  vi.stubGlobal("innerWidth", size.w);
  vi.stubGlobal("innerHeight", size.h);
  vi.stubGlobal("addEventListener", (_e: string, f: () => void) => void listeners.add(f));
  vi.stubGlobal("removeEventListener", (_e: string, f: () => void) => void listeners.delete(f));
  /** the phone is turned: the page gets its new size */
  const turn = (w: number, h: number) => {
    vi.stubGlobal("innerWidth", w);
    vi.stubGlobal("innerHeight", h);
    [...listeners].forEach((f) => f());
  };
  return { calls, turn, locks: () => calls.filter((c) => c === "lockOrientation").length };
};
const boot = async () => (await import("../../src/core/telegram")).boot("#000000");

describe("the orientation lock at the start", () => {
  beforeEach(() => void (vi.resetModules(), vi.unstubAllGlobals()));

  it("is asked of a client of 8.0 and newer", async () => {
    for (const v of ["8.0", "9.1"]) {
      vi.resetModules();
      const c = client(v);
      await boot();
      expect(c.calls, v).toContain("expand");
      expect(c.locks(), v).toBe(1);
    }
  });
  it("is not asked of an older client", async () => {
    const c = client("7.10");
    await boot();
    expect(c.calls).toContain("disableVerticalSwipes");
    expect(c.locks()).toBe(0);
    c.turn(844, 390);
    c.turn(390, 844);
    expect(c.locks()).toBe(0);
  });
  it("waits for the phone to stand upright when the game is opened on its side, and is asked once", async () => {
    const c = client("8.0", { w: 844, h: 390 });
    await boot();
    expect(c.locks()).toBe(0);
    c.turn(390, 844);
    expect(c.locks()).toBe(1);
    c.turn(844, 390);
    c.turn(390, 844);
    expect(c.locks()).toBe(1);
  });
  it("does not stop the game when the client throws on it", async () => {
    const c = client("8.0");
    (window as unknown as { Telegram: { WebApp: { lockOrientation(): void } } }).Telegram.WebApp.lockOrientation = () => {
      throw new Error("WebAppMethodUnsupported");
    };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await boot();
    expect(c.calls).toContain("setBackgroundColor");
  });
});
