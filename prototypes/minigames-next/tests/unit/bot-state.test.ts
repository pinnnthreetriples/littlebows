import { expect, it } from "vitest";
import { stateBody } from "../bot/tg";

// Tests of the page run one after another in a worker and put prizes of their own into the answer of /api/state: with one wheel for
// all of them the next test met «Купон 20 %» of the one before it, and failed or not by the order they were dealt in.
it("the wheel and the hats a test changes in its state stay its own", () => {
  const first = stateBody({ sapper: true }), clean = structuredClone(first);
  for (const g of first.games) for (const t of g.tiers) for (const list of [t.sectors, t.prizes]) Object.assign(list[2], { videos: 0, discount: 30, coupon: true });
  expect(first).not.toEqual(clean);
  expect(stateBody({ sapper: true })).toEqual(clean);
});
