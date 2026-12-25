// The window's size and safe insets reach every screen when they change (core/viewport.ts): each of the four sides, Telegram's own insets
// (contentSafeAreaInset) over the phone's on every side of them, and nothing when nothing has changed.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Side = "top" | "right" | "bottom" | "left";
type Sides = Record<Side, number>;
const sides = (o: Partial<Sides> = {}): Sides => ({ top: 0, right: 0, bottom: 0, left: 0, ...o });

/** a page in Telegram: `css` is what env(safe-area-inset-*) gives */
async function page(size = { w: 844, h: 390 }) {
  const css = sides(), vars = new Map<string, string>(), events = new Map<string, () => void>();
  const WebApp = { platform: "ios", version: "8.0", initData: "user=1", safeAreaInset: sides(), contentSafeAreaInset: sides(), onEvent: (e: string, f: () => void) => void events.set(e, f) };
  vi.stubGlobal("window", { Telegram: { WebApp } });
  vi.stubGlobal("innerWidth", size.w);
  vi.stubGlobal("innerHeight", size.h);
  vi.stubGlobal("addEventListener", (e: string, f: () => void) => void events.set(e, f));
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => (f(), 1));
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  vi.stubGlobal("getComputedStyle", () => ({ paddingTop: `${css.top}px`, paddingRight: `${css.right}px`, paddingBottom: `${css.bottom}px`, paddingLeft: `${css.left}px` }));
  vi.stubGlobal("document", {
    createElement: () => ({ style: {} }), body: { appendChild: () => undefined },
    documentElement: { style: { setProperty: (k: string, v: string) => void vars.set(k, v) } },
  });
  const m = await import("../../src/core/viewport");
  m.initViewport();
  const told: Sides[] = [];
  m.onLayout((l) => void told.push(l.safe));
  return { css, WebApp, vars, told, layout: m.layout, say: (e: string) => events.get(e)!() };
}

describe("the safe zone", () => {
  beforeEach(() => void (vi.resetModules(), vi.unstubAllGlobals()));

  it("a phone turned from one side to the other: the same size, the notch across, every screen hears of it", async () => {
    const p = await page();
    p.css.left = 47;
    p.say("resize");
    expect(p.told).toEqual([sides({ left: 47 })]);
    Object.assign(p.css, { left: 0, right: 47 });
    p.say("resize");
    expect(p.told).toEqual([sides({ left: 47 }), sides({ right: 47 })]);
    expect(p.layout().zone).toEqual({ x: 0, y: 0, w: 797, h: 390 });
    expect([p.vars.get("--safe-left"), p.vars.get("--safe-right")]).toEqual(["0px", "47px"]);
  });

  it("Telegram's own insets are added to the phone's on every side", async () => {
    const p = await page();
    for (const side of ["top", "right", "bottom", "left"] as const) {
      Object.assign(p.css, sides({ [side]: 30 }));
      p.WebApp.safeAreaInset = sides({ [side]: 30 });
      p.WebApp.contentSafeAreaInset = sides({ [side]: 16 });
      p.told.length = 0;
      p.say("contentSafeAreaChanged");
      expect(p.told, side).toEqual([sides({ [side]: 46 })]);
    }
  });

  it("nothing has changed: nobody is asked to lay out again", async () => {
    const p = await page();
    p.css.top = 47;
    p.say("resize");
    p.say("resize");
    p.say("safeAreaChanged");
    expect(p.told).toHaveLength(1);
  });
});
