import { describe, expect, it } from "vitest";
import { reelsLook } from "../../src/design/parts/reels";
import { gearsLook } from "../../src/design/parts/reelsGears";
import { away, type Field, floorAt, leave, press, type Runner, run, runner, setOff, shut, shove, within } from "../../src/games/reels/gearRun";

const C = reelsLook.catch, W = reelsLook.stage.w, F = gearsLook.flight, G = gearsLook.gear, DT = 1 / 60, TAU = Math.PI * 2;
// the field of a short phone and of a tall one
const FIELDS = [[330, 1500], [330, 2500]] as const;
const ground = (top: number, low: number): Field => ({ x0: 0, x1: W, y0: top, y1: low, x: W / 2, y: (top + low) / 2 });
const radius = (i: number, size = 1): number => (G.k * G.sizes[i] * size * G.d) / 2;
const inside = (o: Runner, at: Field): void => {
  const few = 0.01;
  expect(o.x - o.r).toBeGreaterThanOrEqual(at.x0 - few);
  expect(o.x + o.r).toBeLessThanOrEqual(at.x1 + few);
  expect(o.y - o.r).toBeGreaterThanOrEqual(at.y0 - few);
  expect(o.y + o.r).toBeLessThanOrEqual(floorAt(at, o.x) + few);
};

describe("the loose gears", () => {
  for (let i = 0; i < C.n; i++)
    it(`the gear ${i}: runs over the stage, never nearer to the player, off its edges, slow enough for a finger`, () => {
      for (const [top, low] of FIELDS)
        for (let n = 0; n < 50; n++) {
          const o = runner(), at = ground(top, low);
          setOff(o, i, radius(i), Math.random() * TAU, at);
          let walls = 0, far = 0;
          for (let t = gearsLook.out[i]; t < C.time; t += DT) {
            const x = o.x, y = o.y, met = run(o, DT, at);
            // it swells out of the dial a little past its size and stays as big as it is
            expect(o.k).toBeLessThan(1.2);
            if (o.age > F.out.s) expect(o.k).toBe(1);
            inside(o, at);
            far += Math.hypot(o.x - x, o.y - y);
            if (met) walls++;
            // the throw is over: a finger follows it, 500 css px a second at the most, right off an edge
            if (o.age > 0.6) expect(Math.hypot(o.vx, o.vy)).toBeLessThan(1500);
          }
          expect(walls).toBeGreaterThan(0);
          // it crosses the stage, it does not hang about
          expect(far).toBeGreaterThan(W);
        }
    });
  it("are to be caught no shorter than when they sprang about the field: 19.6 s of all eight together, a finger finds them 100 css px wide", () => {
    let s = 0;
    for (let i = 0; i < C.n; i++) {
      const o = runner(), at = ground(330, 2091);
      setOff(o, i, radius(i), 0, at);
      for (let t = gearsLook.out[i]; t < C.time; t += DT) {
        run(o, DT, at);
        if (within(o)) s += DT;
      }
    }
    expect(s).toBeGreaterThan(19.6);
    // three units a css px on a phone 390 wide
    expect((G.touch * 2) / 3).toBeGreaterThan(100);
  });
  it("scatter: thrown to every side, they meet all four edges", () => {
    for (const [top, low] of FIELDS)
      for (let turn = 0; turn < TAU; turn += 0.5) {
        const at = ground(top, low), met = new Set<string>();
        for (let i = 0; i < C.n; i++) {
          const o = runner();
          setOff(o, i, radius(i), turn, at);
          for (let t = gearsLook.out[i]; t < C.time; t += DT) if (run(o, DT, at)) met.add(`${o.nx},${o.ny}`);
        }
        expect([...met].sort()).toEqual(["-1,0", "0,-1", "0,1", "1,0"]);
      }
  });
  it("an edge throws it back: the way turns, it goes on slanted, is pressed for a few frames, its spin is what the edge rubbed", () => {
    const at = ground(330, 2091), o = runner();
    setOff(o, 0, radius(0), 0.3, at);
    let met = 0;
    for (let t = 0; t < 6; t += DT) {
      if (!run(o, DT, at)) continue;
      met++;
      expect(o.vx * o.nx + o.vy * o.ny).toBeGreaterThan(0);
      expect(Math.min(Math.abs(o.vx), Math.abs(o.vy)) / Math.hypot(o.vx, o.vy)).toBeGreaterThan(0.3);
      expect(press(o)).toBeGreaterThan(0.1);
      expect(Math.sign(o.spin)).toBe(Math.sign(o.vy * o.nx - o.vx * o.ny));
    }
    expect(met).toBeGreaterThan(4);
    o.since = 0.35;
    expect(Math.abs(press(o))).toBeLessThan(0.02);
  });
  it("goes the same way whatever the frames are, a slow one does not lose it, a blow does not throw it out", () => {
    const at = ground(330, 1500), a = runner(), b = runner();
    setOff(a, 2, radius(2), 1, at);
    setOff(b, 2, radius(2), 1, at);
    for (let i = 0; i < 60; i++) run(a, 1 / 120, at);
    for (let i = 0; i < 15; i++) run(b, 1 / 30, at);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(90);
    for (let i = 0; i < 80; i++) {
      if (i % 4 === 0) shove(a, at.x, at.y, 0.9);
      run(a, i % 9 ? 0.05 : 0.4, at);
      expect(Number.isFinite(a.x + a.y + a.k + a.spin)).toBe(true);
      inside(a, at);
    }
  });
  it("a field that grows smaller takes it along", () => {
    const at = ground(330, 2500), o = runner();
    setOff(o, 3, radius(3), 1.4, at);
    for (let i = 0; i < 40; i++) run(o, DT, at);
    at.y1 = 1300;
    run(o, DT, at);
    inside(o, at);
  });
  it("comes out loose and snaps shut within a few frames, once", () => {
    const o = runner(), at = ground(330, 2091);
    setOff(o, 0, radius(0), 0, at);
    let snaps = 0;
    for (let t = 0; t < 0.5; t += DT) {
      const was = o.open;
      run(o, DT, at);
      if (shut(o, was)) snaps++;
    }
    expect(snaps).toBe(1);
    expect(o.open).toBeLessThan(0.25);
  });
  it("when the time is over they all go: off the screen, no bigger than they are, or down in pieces", () => {
    for (const past of [true, false])
      for (let i = 0; i < C.n; i++) {
        const o = runner(), at = ground(330, 2091);
        setOff(o, i, radius(i), i, at);
        for (let t = 0; t < 1; t += DT) run(o, DT, at);
        leave(o, past, 0.1, at);
        const x = o.x, y = o.y;
        for (let t = 0; t < 0.1 + F.hold - 2 * DT; t += DT) run(o, DT, at);
        // it stands still till the shutter has slammed
        expect(Math.hypot(o.x - x, o.y - y)).toBeLessThan(1);
        for (let t = 0; t < Math.max(F.fleeS, F.dropS) + 4 * DT; t += DT) run(o, DT, at);
        expect(away(o)).toBe(true);
        expect(o.alpha).toBe(0);
        expect(o.k).toBe(1);
        if (past) expect(o.x < -o.r || o.x > W + o.r || o.y < -o.r || o.y > at.y1 + 500).toBe(true);
        else expect(o.open).toBeGreaterThan(0.5);
      }
  });
});
