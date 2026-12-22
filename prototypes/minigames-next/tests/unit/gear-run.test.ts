import { describe, expect, it } from "vitest";
import { reelsLook } from "../../src/design/parts/reels";
import { GAITS, run, runner, setOff } from "../../src/games/reels/gearRun";

const C = reelsLook.catch, W = reelsLook.stage.w, DT = 1 / 60;
// the field of a short phone and of a tall one
const FIELDS = [[330, 1500], [330, 2500]] as const;

describe("the loose gears", () => {
  for (const gait of GAITS)
    for (const side of [-1, 1])
      it(`${gait} from ${side < 0 ? "the left" : "the right"}: soon in, never out again, never still, slow enough for a finger`, () => {
        for (const [top, low] of FIELDS)
          for (let n = 0; n < 200; n++) {
            const o = runner();
            setOff(o, gait, side, top + Math.random() * (low - top), top, low);
            let way = 0, came = 0;
            for (let t = 0; t < C.time; t += DT) {
              const x = o.x, y = o.y;
              run(o, DT, top, low);
              way += Math.hypot(o.x - x, o.y - y);
              const inside = o.x >= 0 && o.x <= W;
              if (inside && !came) came = t + DT;
              if (came) expect(inside).toBe(true);
              expect(o.y).toBeGreaterThan(top);
              expect(o.y).toBeLessThan(low);
            }
            expect(came).toBeGreaterThan(0);
            expect(came).toBeLessThan(0.4);
            expect(way / C.time).toBeGreaterThan(350);
            expect(way / C.time).toBeLessThan(1400);
          }
      });
  it("a slow frame does not throw it out", () => {
    for (const gait of GAITS) {
      const o = runner();
      setOff(o, gait, 1, 900, 330, 1500);
      for (let i = 0; i < 60; i++) run(o, 0.05, 330, 1500);
      expect(o.x).toBeGreaterThanOrEqual(0);
      expect(o.x).toBeLessThanOrEqual(W);
    }
  });
});
