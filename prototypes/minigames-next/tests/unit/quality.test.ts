// The quality level a phone starts at (core/quality.ts): Lite (1x art for the 32 MiB texture budget, sharp 2x stage
// and text) only for a phone that cannot do better; a 4 GB Android of Telegram's LOW class (Realme C51) starts at Low,
// whose stage and art stay sharp. And the adaptive step's rules: a steady 30 fps phone is not janky, a hot one (slow
// but even frames) is, and adaptive degradation never drops a sharp phone into Lite.
import { afterEach, describe, expect, it, vi } from "vitest";
import { quality as Q } from "../../src/design/tokens";

// the frame loop (and with it pixi.js and gsap, seconds to load in a unit test) is not what these rules are about
let frameCb: ((dt: number) => void) | null = null;
vi.mock("../../src/core/loop", () => ({
  fullPace: () => true,
  onFrame: (fn: (dt: number) => void) => {
    frameCb = fn;
    return () => {
      if (frameCb === fn) frameCb = null;
    };
  },
}));

const ANDROID = "Mozilla/5.0 (Linux; Android 13; RMX3830) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";
const tg = (cls: string) => `${ANDROID} Telegram-Android/11.5.3 (Realme RMX3830; Android 13; SDK 33; ${cls})`;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

async function startAt(ua: string, mem: number | undefined, gl2 = true, search = ""): Promise<string> {
  vi.resetModules();
  frameCb = null;
  vi.stubGlobal("location", { search });
  vi.stubGlobal("navigator", { userAgent: ua, deviceMemory: mem });
  vi.stubGlobal("document", { hidden: false, createElement: () => ({ getContext: (k: string) => (k === "webgl2" && gl2 ? {} : null) }) });
  const q = await import("../../src/core/quality");
  return q.initialQuality();
}

function feedJankWindows(windows: number): void {
  // prime the first full-pace frame (was = false -> true)
  frameCb!(16.7);
  for (let w = 0; w < windows; w++) {
    let acc = 0;
    for (let i = 0; acc < 3000; i++) {
      // 20 % of frames are 40 ms (> 1.5 * 16.7 ms = 25 ms), well over the 10 % jank threshold
      const dt = i % 5 === 0 ? 40 : 16.7;
      frameCb!(dt);
      acc += dt;
    }
  }
}

afterEach(() => vi.unstubAllGlobals());

describe("the start level", () => {
  it("a 4 GB Android of Telegram's LOW class starts at Low, not Lite", async () => {
    expect(await startAt(tg("LOW"), 4)).toBe("low");
  });
  it("Telegram's AVERAGE class starts at Low", async () => {
    expect(await startAt(tg("AVERAGE"), 8)).toBe("low");
  });
  it("Lite only without WebGL2 or with 2 GB and less", async () => {
    expect(await startAt(tg("LOW"), 2)).toBe("lite");
    expect(await startAt(tg("HIGH"), 8, false)).toBe("lite");
  });
  it("an iPhone and Telegram's HIGH class start at High", async () => {
    expect(await startAt(IPHONE, undefined)).toBe("high");
    expect(await startAt(tg("HIGH"), 8)).toBe("high");
  });
  it("?q= wins over the phone", async () => {
    expect(await startAt(tg("LOW"), 2, true, "?q=ultra")).toBe("ultra");
  });
  it("every quality tier keeps stage resolution at 2 so text and vectors never blur", () => {
    for (const tier of Object.values(Q)) expect(tier.resolution).toBe(2);
  });
});

describe("the adaptive step's rules", () => {
  it("a phone drawing an even 30 fps is not janky; one slow frame in ten is", async () => {
    const q = await import("../../src/core/quality");
    expect(q.jankShare(Array(90).fill(33.3))).toBe(0);
    const some = Array(90).fill(16.7).map((v, i) => (i % 10 === 0 ? 40 : v));
    expect(q.jankShare(some)).toBeGreaterThan(0.09);
  });
  it("the usual frame of a hot phone is its median", async () => {
    const q = await import("../../src/core/quality");
    expect(q.medianMs([16.7, 16.7, 33, 33, 33])).toBe(33);
    expect(q.medianMs([])).toBe(0);
  });
  it("jank steps High down to Low, and never drops Low into Lite", async () => {
    await startAt(tg("HIGH"), 8);
    const q = await import("../../src/core/quality");
    q.startAdaptive("high");
    feedJankWindows(2);
    expect(q.current()).toBe("low");
    feedJankWindows(4);
    expect(q.current()).toBe("low");
  });
  it("a phone starting at Low never drops into Lite under jank", async () => {
    await startAt(tg("LOW"), 4);
    const q = await import("../../src/core/quality");
    q.startAdaptive("low");
    feedJankWindows(4);
    expect(q.current()).toBe("low");
  });
});
