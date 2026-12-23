// The loose gears of «Лови шестерёнки» together: thrown one after another out of one place, they never lie in a heap.
import { describe, expect, it } from "vitest";
import { reelsLook } from "../../src/design/parts/reels";
import { gearsLook } from "../../src/design/parts/reelsGears";
import { type Oval, oval, run, runner, setOff } from "../../src/games/reels/gearRun";

const C = reelsLook.catch, DT = 1 / 60, TOP = 330, LOW = 2091, GAMES = 60;

describe("the loose gears together", () => {
  it("lie on one another only for a moment, and a finger finds each of them", () => {
    let heap = 0, pairs = 0, worst = 0, glass = 0;
    const at: Oval = { x: 0, y: 0, rx: 0, ry: 0 };
    oval(at, reelsLook.stage.w / 2, (TOP + LOW) / 2, TOP, LOW);
    for (let g = 0; g < GAMES; g++) {
      const all = Array.from({ length: C.n }, () => runner()), turn = Math.random() * 7;
      all.forEach((o, i) => setOff(o, i, C.n, turn, at));
      for (let t = 0; t < C.time; t += DT) {
        all.forEach((o, i) => t >= gearsLook.out[i] && run(o, DT, at));
        let near = 0;
        for (let i = 0; i < C.n; i++)
          for (let j = i + 1; j < C.n; j++) {
            const a = all[i], b = all[j];
            if (a.leg !== "glide" || b.leg !== "glide") continue;
            pairs++;
            if (Math.hypot(a.x - b.x, a.y - b.y) < 200) near++;
          }
        heap += near;
        worst = Math.max(worst, near);
        glass = Math.max(glass, all.filter((o) => o.leg === "pass").length);
      }
    }
    expect(heap / pairs).toBeLessThan(0.01);
    expect(worst).toBeLessThan(4);
    // those that go past the glass do not hide the rest
    expect(glass).toBeLessThan(4);
  });
});
