// The loose gears of «Лови шестерёнки» together: thrown one after another out of one place, they bounce off each other and never lie in a heap.
import { describe, expect, it } from "vitest";
import { reelsLook } from "../../src/design/parts/reels";
import { gearsLook } from "../../src/design/parts/reelsGears";
import { type Field, meet, run, runner, setOff } from "../../src/games/reels/gearRun";

const C = reelsLook.catch, G = gearsLook.gear, DT = 1 / 60, TOP = 330, LOW = 2091, GAMES = 60;

describe("the loose gears together", () => {
  it("lie on one another only for a moment, and a finger finds each of them", () => {
    let heap = 0, pairs = 0, worst = 0, clicks = 0;
    const at: Field = { x0: 0, x1: reelsLook.stage.w, y0: TOP, y1: LOW, x: reelsLook.stage.w / 2, y: (TOP + LOW) / 2 };
    for (let g = 0; g < GAMES; g++) {
      const all = Array.from({ length: C.n }, () => runner()), turn = Math.random() * 7;
      all.forEach((o, i) => setOff(o, i, (G.k * G.sizes[i] * G.d) / 2, turn, at));
      for (let t = 0; t < C.time; t += DT) {
        all.forEach((o, i) => t >= gearsLook.out[i] && run(o, DT, at));
        let near = 0;
        for (let i = 0; i < C.n; i++)
          for (let j = i + 1; j < C.n; j++) {
            const a = all[i], b = all[j];
            if (meet(a, b)) clicks++;
            if (a.age < 0.3 || b.age < 0.3) continue;
            pairs++;
            if (Math.hypot(a.x - b.x, a.y - b.y) < 200 && Math.hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) * 0.8) near++;
          }
        heap += near;
        worst = Math.max(worst, near);
      }
    }
    expect(heap / pairs).toBeLessThan(0.01);
    expect(worst).toBeLessThan(4);
    // they do click, but the stage is not a rattle
    expect(clicks / GAMES).toBeGreaterThan(2);
    expect(clicks / GAMES).toBeLessThan(40);
  });
  it("a click takes no speed out of the two together and turns them against each other", () => {
    const at: Field = { x0: 0, x1: 1170, y0: TOP, y1: LOW, x: 585, y: 1200 }, a = runner(), b = runner();
    setOff(a, 0, 100, 0, at);
    setOff(b, 1, 100, 0, at);
    a.age = b.age = 1;
    [a.x, a.y, a.vx, a.vy] = [500, 1000, 800, 0];
    [b.x, b.y, b.vx, b.vy] = [650, 1000, -800, 0];
    expect(meet(a, b)).toBe(true);
    expect(a.vx).toBeLessThan(-600);
    expect(b.vx).toBeGreaterThan(600);
    expect(Math.sign(a.spin)).toBe(-Math.sign(b.spin));
    // they go apart: no second click
    expect(meet(a, b)).toBe(false);
  });
});
