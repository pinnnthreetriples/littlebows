// The loose gears of «Лови шестерёнки» together: thrown one after another out of one place, they never lie in a heap.
import { describe, expect, it } from "vitest";
import { reelsLook } from "../../src/design/parts/reels";
import { gearsLook } from "../../src/design/parts/reelsGears";
import { GAITS, keepApart, run, runner, setOff } from "../../src/games/reels/gearRun";

const C = reelsLook.catch, DT = 1 / 60, TOP = 330, LOW = 2091, GAMES = 60;

describe("the loose gears together", () => {
  it("lie on one another only for a moment, and a finger finds each of them", () => {
    let heap = 0, pairs = 0, worst = 0;
    for (let g = 0; g < GAMES; g++) {
      const all = Array.from({ length: C.n }, () => runner()), loose = all.map(() => false);
      all.forEach((o, i) => {
        const [x, high, gait] = gearsLook.lanes[i];
        setOff(o, GAITS[gait], x * (g % 2 ? 1 : -1), LOW - high * (LOW - TOP), TOP, LOW);
      });
      for (let t = 0; t < C.time; t += DT) {
        all.forEach((o, i) => {
          loose[i] ||= t >= gearsLook.out[i];
          if (loose[i]) run(o, DT, TOP, LOW);
        });
        keepApart(all, loose, DT);
        let near = 0;
        for (let i = 0; i < C.n; i++)
          for (let j = i + 1; j < C.n; j++) {
            const a = all[i], b = all[j];
            if (!loose[i] || !loose[j] || a.age < 0.5 || b.age < 0.5) continue;
            pairs++;
            if (Math.hypot(a.x - b.x, a.y - b.y) < 200) near++;
          }
        heap += near;
        worst = Math.max(worst, near);
      }
    }
    expect(heap / pairs).toBeLessThan(0.01);
    expect(worst).toBeLessThan(4);
  });
});
