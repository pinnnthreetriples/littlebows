import { afterEach, expect, it, vi } from "vitest";
import { Visit } from "../../src/games/reels/visit";
import { track } from "../../src/services/events";

vi.mock("../../src/services/events", () => ({
  track: vi.fn(),
  took: (since: number) => performance.now() - since,
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("counts from the first neutral spin, and hiding the page ends the demo for buying", () => {
  const page = new EventTarget();
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  vi.stubGlobal("removeEventListener", page.removeEventListener.bind(page));
  let now = 0;
  vi.stubGlobal("performance", { now: () => now });
  const visit = new Visit();
  visit.demoBuy();
  now = 3000;
  visit.demoSpin();
  now = 5000;
  visit.demoSpin();
  expect(track).not.toHaveBeenCalled();
  now = 6500;
  visit.demoBuy();
  expect(track).toHaveBeenCalledWith("reels_demo_buy", { demo_spins: 2, ms: 3500 });
  page.dispatchEvent(new Event("pagehide"));
  expect(track).toHaveBeenCalledWith("reels_visit", expect.objectContaining({ ms: 6500, spins: 0, demo_spins: 2 }), 3000);
  visit.demoBuy();
  visit.end();
  expect(track).toHaveBeenCalledTimes(2);
});
