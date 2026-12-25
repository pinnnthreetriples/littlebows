// The start inside Telegram (core/telegram.ts, boot): each thing is asked only of a client that knows it. The hold of the screen is the page's
// own (src/boot/turn.js, tests/unit/turn.test.ts).
import { beforeEach, expect, it, vi } from "vitest";

const boot = async (version: string): Promise<string[]> => {
  const calls: string[] = [], fn = (name: string) => () => void calls.push(name);
  const [a, b] = version.split(".").map(Number);
  const isVersionAtLeast = (v: string): boolean => {
    const [x, y] = v.split(".").map(Number);
    return a > x || (a === x && b >= (y ?? 0));
  };
  const names = ["expand", "disableVerticalSwipes", "lockOrientation", "setHeaderColor", "setBackgroundColor", "setBottomBarColor"];
  vi.stubGlobal("window", { Telegram: { WebApp: { initData: "user=1", version, platform: "android", isVersionAtLeast, ...Object.fromEntries(names.map((n) => [n, fn(n)])) } } });
  (await import("../../src/core/telegram")).boot("#000000");
  return calls;
};
beforeEach(() => void (vi.resetModules(), vi.unstubAllGlobals()));

it("a new client opens the game in full, keeps its swipes and gets the page's colours", async () => {
  expect(await boot("8.0")).toEqual(["expand", "disableVerticalSwipes", "setHeaderColor", "setBackgroundColor", "setBottomBarColor"]);
});
it("an old one is asked only for what it knows", async () => {
  expect(await boot("7.6")).toEqual(["expand", "setHeaderColor", "setBackgroundColor"]);
  vi.resetModules();
  expect(await boot("6.0")).toEqual(["expand"]);
});
