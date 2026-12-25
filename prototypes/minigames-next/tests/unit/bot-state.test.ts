import { expect, it } from "vitest";
import { playBody, stateBody } from "../bot/tg";

// Tests of the page run one after another in a worker and put prizes of their own into the answer of /api/state: with one wheel for
// all of them the next test met «Купон 20 %» of the one before it, and failed or not by the order they were dealt in.
it("the wheel and the hats a test changes in its state stay its own", () => {
  const first = stateBody({ sapper: true }), clean = structuredClone(first);
  for (const g of first.games) for (const t of g.tiers) for (const list of [t.sectors, t.prizes]) Object.assign(list[2], { videos: 0, discount: 30, coupon: true });
  expect(first).not.toEqual(clean);
  expect(stateBody({ sapper: true })).toEqual(clean);
});

// A play whose sector shows another prize reads as a wheel the owner has edited since: the home starts the page over for it 45 s after
// the start, and a test that took longer on a busy machine lost its page in the middle (chest-back, 2026-12-25).
it("a play of so many videos stands on the sector that shows them", () => {
  const { sectors } = stateBody().games[0].tiers[0];
  for (const { videos } of sectors) {
    const { sector, prize_id, params } = playBody({ videos });
    expect(sectors[sector]).toMatchObject({ videos, prize_ids: [prize_id] });
    expect(params.segment).toBe(sector);
  }
  expect(sectors[playBody().sector].videos).toBe(playBody().videos);
});
