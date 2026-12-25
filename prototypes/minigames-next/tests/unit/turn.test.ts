// The game stands upright only (src/boot/turn.js): a phone or a tablet on its side sees the screen that asks to turn it, and Telegram
// (lockOrientation, Bot API 8.0) is asked to hold the screen only while the device stands. The script is the page's own, as it is written.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const src = readFileSync(new URL("../../src/boot/turn.js", import.meta.url), "utf8");
type Way = "portrait" | "landscape" | null;
const cmp = (a: string, b: string): number => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  return x[0] - y[0] || (x[1] ?? 0) - (y[1] ?? 0);
};

/** A device with the page open in it. `way`: how it says it is (null: an old one that does not say). */
function open({ w = 390, h = 844, way = "portrait" as Way, finger = true, version = "8.0" as string | null, throws = false } = {}) {
  const calls: string[] = [], hears: (() => void)[] = [], line = { textContent: "" };
  const root = { hidden: true, querySelector: () => line };
  const ask = (name: string) => () => {
    calls.push(name);
    if (throws) throw new Error("WebAppMethodUnsupported");
  };
  const win: Record<string, unknown> = {};
  if (version) win.Telegram = { WebApp: { isVersionAtLeast: (v: string) => cmp(version, v) >= 0, lockOrientation: ask("lock"), unlockOrientation: ask("unlock") } };
  const orientation = way && { type: `${way}-primary`, addEventListener: (_: string, f: () => void) => void hears.push(f) };
  vi.stubGlobal("window", win);
  vi.stubGlobal("screen", { orientation: orientation ?? undefined });
  vi.stubGlobal("matchMedia", () => ({ matches: finger }));
  vi.stubGlobal("addEventListener", (_: string, f: () => void) => void hears.push(f));
  const size = (a: number, b: number): void => void (vi.stubGlobal("innerWidth", a), vi.stubGlobal("innerHeight", b));
  size(w, h);
  (new Function(`${src}; return standUp;`)() as (r: object, say: string) => void)(root, "Поверни экран вертикально");
  return {
    calls, line, asked: () => !root.hidden,
    turn(a: number, b: number, to: Way = a > b ? "landscape" : "portrait") {
      size(a, b);
      if (orientation) orientation.type = `${to}-primary`;
      hears.forEach((f) => f());
    },
  };
}
afterEach(() => void vi.unstubAllGlobals());

describe("a device on its side", () => {
  it("is asked to turn, and the game is back once it stands", () => {
    const d = open();
    expect(d.asked()).toBe(false);
    d.turn(844, 390);
    expect(d.asked()).toBe(true);
    expect(d.line.textContent).toBe("Поверни экран вертикально");
    d.turn(390, 844);
    expect(d.asked()).toBe(false);
  });
  it("is asked from the first moment when the game is opened so, on an old phone that does not say how it lies too", () => {
    expect(open({ w: 844, h: 390, way: "landscape", version: null }).asked()).toBe(true);
    expect(open({ w: 1180, h: 820, way: "landscape" }).asked(), "a tablet").toBe(true);
    expect(open({ w: 844, h: 390, way: null }).asked()).toBe(true);
  });
  it("a standing phone is not asked when the keyboard or a split screen makes its window wide, nor an upright window on a lying tablet", () => {
    const d = open();
    d.turn(390, 330, "portrait");
    expect(d.asked()).toBe(false);
    expect(open({ w: 420, h: 700, way: "landscape" }).asked()).toBe(false);
  });
  it("a wide window on a computer is not asked, and nothing is held there", () => {
    const d = open({ w: 1366, h: 700, way: "landscape", finger: false });
    expect(d.asked()).toBe(false);
    expect(d.calls).toEqual([]);
  });
});

describe("Telegram's hold", () => {
  it("is asked of 8.0 and newer, once while the phone stands", () => {
    for (const version of ["8.0", "9.1"]) {
      const d = open({ version });
      d.turn(390, 700);
      expect(d.calls, version).toEqual(["lock"]);
    }
  });
  it("is not asked of an older one: the screen does it alone", () => {
    const d = open({ version: "7.10" });
    d.turn(844, 390);
    expect(d.calls).toEqual([]);
    expect(d.asked()).toBe(true);
  });
  it("never holds a device on its side: it could not be turned back", () => {
    const d = open({ w: 844, h: 390, way: "landscape" });
    expect(d.calls).toEqual(["unlock"]);
    d.turn(390, 844);
    expect(d.calls).toEqual(["unlock", "lock"]);
    // a tablet lying, the game in an upright sheet: held now, it would lie for good
    expect(open({ w: 420, h: 700, way: "landscape" }).calls).toEqual(["unlock"]);
  });
  it("does not stop the page when the client throws on it", () => {
    const d = open({ throws: true });
    d.turn(844, 390);
    expect(d.asked()).toBe(true);
  });
});
