import { describe, expect, it } from "vitest";
import { reelsLook } from "../../src/design/parts/reels";
import { gearsLook } from "../../src/design/parts/reelsGears";
import { away, leave, type Oval, oval, run, runner, setOff, shut, shove, within } from "../../src/games/reels/gearRun";

const C = reelsLook.catch, W = reelsLook.stage.w, F = gearsLook.flight, DT = 1 / 60;
// the field of a short phone and of a tall one
const FIELDS = [[330, 1500], [330, 2500]] as const;
const way = (top: number, low: number): Oval => {
  const o = { x: 0, y: 0, rx: 0, ry: 0 };
  oval(o, W / 2, (top + low) / 2, top, low);
  return o;
};

describe("the loose gears", () => {
  for (let i = 0; i < C.n; i++)
    it(`the gear ${i}: comes at the glass, hangs in the field, never still, slow enough for a finger`, () => {
      for (const [top, low] of FIELDS)
        for (let n = 0; n < 50; n++) {
          const o = runner(), at = way(top, low);
          setOff(o, i, Math.random() * 7, at);
          let most = 0, slow = Infinity;
          for (let t = gearsLook.out[i]; t < C.time; t += DT) {
            const x = o.x, y = o.y, k = o.k;
            run(o, DT, at);
            if (!o.lap) most = Math.max(most, o.k);
            if (o.leg !== "glide" || o.t < DT) continue;
            const v = Math.hypot(o.x - x, o.y - y) / DT;
            expect(v).toBeLessThan(650);
            slow = Math.min(slow, v);
            expect(o.k).toBeGreaterThan(k);
            // its middle is where a finger reaches it, all of it on the screen
            expect(o.x).toBeGreaterThan(95);
            expect(o.x).toBeLessThan(W - 95);
            expect(o.y).toBeGreaterThan(top);
            expect(o.y).toBeLessThan(low);
          }
          expect(most).toBeGreaterThan(2);
          expect(slow).toBeGreaterThan(60);
        }
    });
  it("are to be caught no shorter than when they sprang about the field: 19.6 s of all eight together", () => {
    let s = 0;
    for (let i = 0; i < C.n; i++) {
      const o = runner(), at = way(330, 2091);
      setOff(o, i, 0, at);
      for (let t = gearsLook.out[i]; t < C.time; t += DT) {
        run(o, DT, at);
        if (within(o)) s += DT;
      }
    }
    expect(s).toBeGreaterThan(19.6);
  });
  it("hang all over the field: in each quarter of it and near each of its edges", () => {
    for (const [top, low] of FIELDS)
      for (let turn = 0.5; turn < 7; turn++) {
        const at = way(top, low), all = Array.from({ length: C.n }, () => runner()), tall = low - top;
        all.forEach((o, i) => setOff(o, i, turn, at));
        const xs = all.map((o) => o.hx), ys = all.map((o) => o.hy);
        expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(W / 2);
        expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(tall / 2);
        for (const x of [-1, 1]) for (const y of [-1, 1]) expect(all.some((o) => o.hx * x > 0 && o.hy * y > 0)).toBe(true);
      }
  });
  it("a slow frame does not lose one, a blow does not throw it out", () => {
    const o = runner(), at = way(330, 1500);
    setOff(o, 0, 0, at);
    for (let i = 0; i < 60; i++) {
      if (i % 4 === 0) shove(o, at.x, at.y, 0.9);
      run(o, 0.05, at);
      expect(Number.isFinite(o.x + o.y + o.k)).toBe(true);
      if (o.leg !== "glide") continue;
      expect(o.x).toBeGreaterThan(0);
      expect(o.x).toBeLessThan(W);
    }
  });
  it("comes out in pieces and snaps shut at the glass within a few frames, once", () => {
    const o = runner(), at = way(330, 2091);
    setOff(o, 0, 0, at);
    let snaps = 0, closing = 0, held = 0;
    for (let t = 0; t < 0.5; t += 1 / 60) {
      const was = o.open;
      run(o, 1 / 60, at);
      if (o.leg !== "rush") break;
      if (o.open > 0.5) held++;
      else if (o.open < was && was > 0.2) closing++;
      if (shut(o, was)) snaps++;
    }
    expect(snaps).toBe(1);
    expect(held).toBeGreaterThan(8);
    expect(closing).toBeLessThan(6);
  });
  it("when the time is over they all go, past the player or down in pieces", () => {
    for (const past of [true, false]) {
      const o = runner(), at = way(330, 2091);
      setOff(o, 0, 0, at);
      for (let t = 0; t < 1; t += DT) run(o, DT, at);
      leave(o, past, 0.1);
      for (let t = 0; t < 0.1 + F.hold + Math.max(F.fleeS, F.dropS) + 2 * DT; t += DT) run(o, DT, at);
      expect(away(o)).toBe(true);
      expect(o.alpha).toBe(0);
      expect(o.k > 3).toBe(past);
      expect(o.open).toBeGreaterThan(0.5);
    }
  });
});
