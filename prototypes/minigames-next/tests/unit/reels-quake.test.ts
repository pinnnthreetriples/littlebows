// The living eye may stand still over a win for as long as a board waits: a screen turned meanwhile must not leave the console where the old one had it.
import { Container } from "pixi.js";
import { expect, test } from "vitest";
import { Quake } from "../../src/games/reels/quake";

const MID = 585, NEAR = 0.02;
const over = (tall: number, turn?: number): number => {
  let moved = 0;
  const q = new Quake(new Container(), MID, () => void moved++);
  q.tall = tall;
  q.look(NEAR, 0, 0);
  if (turn) {
    const was = moved;
    q.tall = turn;
    expect(moved, "the console is seated again").toBeGreaterThan(was);
  }
  return q.dip;
};
test("the stage's new height counts at once, though the eye does not move", () => {
  expect(over(1760, 2532)).toBeCloseTo(over(2532), 6);
  expect(over(1760)).not.toBeCloseTo(over(2532), 1);
});
