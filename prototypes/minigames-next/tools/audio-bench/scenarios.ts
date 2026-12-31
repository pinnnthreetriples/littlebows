// What the bench plays: the calls the game's screens make, at fixed moments. The wheel and the reels move as in games/wheel/spin.ts and
// games/reels/wind.ts (their speeds are taken from the same design files), without the picture.
import { spinLook } from "game/design/parts/spin";
import { reelsLook } from "game/design/parts/reels";

type Sound = typeof import("game/core/sound");
type Reels = typeof import("game/games/reels/sound");
export interface Rig { sound: Sound; ReelSound: Reels["ReelSound"]; accent: Reels["accent"] }
/** called every frame with the scenario's time and the frame's length, s */
export type Play = (t: number, dt: number) => void;
/** `places`: when the player goes where (core/sound.ts `soundFor`; an engine of before it holds everything everywhere) */
interface Scenario { seconds: number; places?: [at: number, where: string, over?: boolean][]; play(r: Rig): Play }

/** calls each thing once, as the time comes to it */
function script(marks: [at: number, fn: () => void][]): Play {
  const left = [...marks].sort((a, b) => a[0] - b[0]);
  return (t) => {
    while (left.length && left[0][0] <= t) left.shift()![1]();
  };
}
const together = (...all: Play[]): Play => (t, dt) => all.forEach((p) => p(t, dt));
const from = (at: number, until: number, p: () => Play): Play => {
  let on: Play | null = null;
  return (t, dt) => {
    if (t >= at && t < until) (on ??= p())(t - at, dt);
  };
};
/** the same thing again and again, made anew each time */
const again = (n: number, every: number, p: (i: number) => Play, start = 0.5): Play => {
  let i = -1, now: Play = () => {};
  return (t, dt) => {
    const k = Math.min(n - 1, Math.floor((t - start) / every));
    if (k < 0) return;
    if (k !== i) now = p((i = k));
    now(t - start - k * every, dt);
  };
};

const N = 10, STEP = (Math.PI * 2) / N, P = spinLook;
interface Turn { taps?: number[]; cruise?: number; decay?: number; border?: boolean }
/** One spin of the wheel. Lasts: 0.38 + cruise + decay + the end. */
function wheel(r: Rig, { taps = [], cruise = P.cruise, decay = 6, border = false }: Turn = {}): Play {
  const S = { theta: 0, omega: 0, energy: 0 }, W = P.launch.windBack, LT = P.launch.windBackTime.duration;
  let ahead: (s: number) => number = () => S.theta;
  const sound = r.sound.spinSound(S, N, (s) => ahead(s));
  let phase = 0, vel = 0, boost = 0, stage = 0, turbo = false, was = 0, t0 = 0, start = 0, way = 0, roll = decay, stood = false;
  const queue = [...taps];
  sound.launch(0.7);
  return (t, dt) => {
    if (phase > 3) return;
    if (phase === 0) {
      const at = (s: number): number => (s < LT ? -W * (1 - (1 - s / LT) ** 3) : -W + P.base * 0.5 * (s - LT));
      S.theta = at(t);
      ahead = (s) => at(t + s);
      if (t >= LT) phase = 1;
    } else if (phase === 1) {
      vel = P.base * Math.min(1, 0.5 + (t - LT));
      while (queue.length && queue[0] <= t) {
        queue.shift();
        boost = Math.min(P.turbo.boostMax * (turbo ? P.tap.turboMax : 1), boost + P.turbo.boost * P.tap.boostShare);
        const had = stage, full = turbo;
        if (!turbo) {
          S.energy = Math.min(1, S.energy + 1 / P.turbo.taps);
          stage = S.energy >= P.turbo.stages[1] ? 2 : S.energy >= P.turbo.stages[0] ? 1 : 0;
          turbo = S.energy >= 0.999;
        }
        sound.tap(stage === had ? 0 : stage, turbo && !full ? P.fire.hitAt : undefined);
      }
      S.theta += (vel + boost) * dt;
      ahead = (s) => S.theta + (vel + boost) * s;
      if (t >= LT + cruise) {
        phase = 2;
        t0 = t;
        start = S.theta;
        const v = vel + boost, sector = Math.ceil((start + (v * decay) / 4) / STEP);
        way = (sector + (border ? 0.52 : 0.1)) * STEP - start;
        roll = (way * 4) / v;
        S.energy = 0;
        sound.slowing(roll + (border ? 1.6 : 0.3), border ? roll : 0);
      }
    } else if (phase === 2) {
      const at = (s: number): number => start + way * (1 - (1 - Math.min(1, s / roll)) ** 4);
      S.theta = at(t - t0);
      ahead = (s) => at(t - t0 + s);
      if (t - t0 >= roll) { phase = 3; t0 = t; }
    } else {
      const hold = border ? P.decay.nearHold : 0, move = border ? 0.5 : 0;
      const at = (s: number): number => start + way - (border ? 0.42 * STEP * Math.min(1, Math.max(0, s - hold) / move) : 0);
      S.theta = at(t - t0);
      ahead = (s) => at(t - t0 + s);
      if (t - t0 >= hold + move && !stood) { stood = true; sound.stands(0.3); }
      if (t - t0 >= hold + move + 0.3) { sound.land(); phase = 4; }
    }
    S.omega = dt > 0 ? (S.theta - was) / dt : 0;
    was = S.theta;
    sound.step(dt);
  };
}

const RW = reelsLook.wind;
interface Row { quick?: boolean; next?: boolean; taps?: number; first?: number; gap?: number; together?: boolean; stars?: number }
/** One spin of the reels: the start, the taps that wind it up, the four stops, what it gave. */
function reels(r: Rig, bed: InstanceType<Reels["ReelSound"]>, { quick = false, next = false, taps = 0, first = 2.2, gap = RW.gap, together: slam = false, stars = 0 }: Row = {}): Play {
  let v = 0, hits = 0, tapped = 0;
  bed.start(quick, next);
  return (t, dt) => {
    if (tapped < taps && t > 0.4 + tapped * 0.14) bed.tap(++tapped);
    const goal = taps && tapped ? RW.base + (RW.peak - RW.base) * (tapped / taps) : quick ? RW.wound : RW.base;
    v += (goal - v) * (1 - Math.exp(-RW.follow * dt));
    if (hits < 4) bed.turn(v, (4 - hits) / 4, false, false);
    while (hits < 4 && t >= first + hits * (slam ? 0.03 : gap)) {
      const common = slam ? hits === 3 : null;
      if (slam && hits < 3) bed.strike(hits, false);
      else bed.strike(hits, common);
      hits++;
      if (hits === 4) {
        r.sound.musicUnder("rest");
        if (stars) { r.sound.award(stars, 0, 0, quick); r.accent("coins"); }
      }
    }
  };
}

/** The wheel's win window as its sounds have it: the rise, the burst with its phrase, the number's count, the last blow. */
function win(r: Rig, tier: 0 | 1 | 2 | 3, stars: number, videos = 0): Play {
  const { sound } = r, L = [0.4, 0.6, 1, 1.6][tier], marks: [number, () => void][] = [];
  const prize = (videos ? { kind: "video", n: videos, rarity: tier } : { kind: "stars", n: stars, rarity: tier }) as Parameters<Sound["winSound"]>[0];
  marks.push([0, () => sound.winSound(prize)], [L, () => sound.award(stars, tier, videos)]);
  for (let i = 0; i < 12 + tier * 6; i++) marks.push([L + 0.25 + i * 0.065, () => sound.sfx("count", 0, 1.18, 1 + i * 0.02)]);
  marks.push([L + 0.25 + (12 + tier * 6) * 0.065 + 0.1, () => sound.sfx(tier === 3 ? "crown" : "slam", 0, 1)]);
  if (tier === 3) for (let i = 1; i < 4; i++) marks.push([L + i * 0.5, () => sound.sfx("salvo", 0.1, 1, 1 + i * 0.05)]);
  return script(marks);
}

const TURBO = Array.from({ length: 24 }, (_, i) => 0.6 + i * 0.13);
/** other screens: a sheet, the chest, the room's door, the hats */
const screens = (r: Rig): Play => script([
  [0, () => r.sound.sfx("tap")], [0.4, () => r.sound.accent("draw")], [1, () => r.sound.accent("back")],
  [1.6, () => r.sound.sfx("chestLand")], [2.1, () => r.sound.sfx("hinge")], [2.5, () => r.sound.sfx("chest", 0.1)], [3.5, () => r.sound.accent("debit")],
  [4.4, () => { r.sound.musicAt("room"); r.sound.sfx("lock"); }], [5, () => r.sound.sfx("leaves", 0.65)], [6, () => r.sound.sfx("tunnel", 0.85)], [7.5, () => r.sound.sfx("arrive")],
  [9, () => r.sound.sfx("wand", 0.3)], [9.5, () => r.sound.sfx("hat")], [10, () => r.sound.sfx("reveal", 0.32)], [12, () => r.sound.sfx("blast")],
  [14, () => { r.sound.endShow(); r.sound.musicAt("rest"); }],
]);

const cycles = (n: number, every: number): Scenario => ({
  seconds: n * every + 6,
  places: [[0, "wheel"], [0, "reels", true]],
  play: (r) => {
    const bed = new r.ReelSound();
    return again(n, every, (i) => (i % 2 ? reels(r, bed, { quick: true, next: true, first: 0.52, gap: RW.quickGap, stars: i % 6 === 1 ? 20 : 0 }) : wheel(r, { cruise: 0.3, decay: 0.5 })));
  },
});

/** the scenario with its ways from place to place */
export function played(name: string, r: Rig): Play {
  const { play, places = [] } = scenarios[name], go = (r.sound as { soundFor?: (where: string, over?: boolean) => void }).soundFor;
  const p = play(r);
  return go ? together(script(places.map(([at, where, over]) => [at - 1e-9, () => go(where, over)])), p) : p;
}

export const scenarios: Record<string, Scenario> = {
  idle: { seconds: 60, play: () => () => {} },
  // 500 presses: steady ones, then drummed ones
  taps: { seconds: 75, play: ({ sound }) => {
    const kinds = ["soft0", "velvet0", "tap", "gem0", "card0"] as const;
    return script(Array.from({ length: 500 }, (_, i) => [i < 250 ? i * 0.2 : 50 + (i - 250) * 0.07, () => sound.sfx(kinds[i % 5])]));
  } },
  wheel: { seconds: 15, places: [[0, "wheel"]], play: (r) => from(0.5, 99, () => wheel(r)) },
  wheelTurbo: { seconds: 16, places: [[0, "wheel"]], play: (r) => from(0.5, 99, () => wheel(r, { taps: TURBO, cruise: 6 })) },
  wheelBorder: { seconds: 16, places: [[0, "wheel"]], play: (r) => from(0.5, 99, () => wheel(r, { border: true })) },
  // long enough to weigh: the processor's own time is told in steps of 16 ms
  wheels10: { seconds: 101, places: [[0, "wheel"]], play: (r) => again(10, 10, (i) => wheel(r, { taps: i % 2 ? TURBO : [], cruise: 3.5, decay: 5 })) },
  reels20: { seconds: 101, places: [[0, "reels"]], play: (r) => {
    const bed = new r.ReelSound();
    return again(20, 5, (i) => reels(r, bed, { next: i > 0, taps: i % 2 ? 11 : 0, first: 3.4 }));
  } },
  wheels100: { seconds: 756, places: [[0, "wheel"]], play: (r) => again(100, 7.5, (i) => wheel(r, { cruise: 1.6, decay: 3, border: i % 4 === 3, taps: i % 3 ? [] : TURBO.slice(0, 10) })) },
  reels: { seconds: 7, places: [[0, "reels"]], play: (r) => from(0.5, 99, () => reels(r, new r.ReelSound(), { taps: 0, first: 3.2 })) },
  reelsPeak: { seconds: 8, places: [[0, "reels"]], play: (r) => from(0.5, 99, () => reels(r, new r.ReelSound(), { taps: 11, first: 4, gap: RW.fullGap })) },
  reelsQuick: { seconds: 8, places: [[0, "reels"]], play: (r) => {
    const bed = new r.ReelSound();
    return again(5, 1.4, (i) => reels(r, bed, { quick: true, next: i > 0, first: 0.52, gap: RW.quickGap }));
  } },
  reelsStops: { seconds: 7, places: [[0, "reels"]], play: (r) => from(0.5, 99, () => reels(r, new r.ReelSound(), { first: 1.6, gap: 0.9 })) },
  reelsSlam: { seconds: 5, places: [[0, "reels"]], play: (r) => from(0.5, 99, () => reels(r, new r.ReelSound(), { first: 2, together: true })) },
  reels100: { seconds: 305, places: [[0, "reels"]], play: (r) => {
    const bed = new r.ReelSound();
    return again(100, 3, (i) => reels(r, bed, { quick: i % 2 === 1, next: i > 0, taps: i % 5 ? 0 : 8, first: i % 2 ? 0.52 : 1.4, gap: i % 2 ? RW.quickGap : 0.3, stars: i % 7 === 3 ? 60 : 0 }));
  } },
  winSmall: { seconds: 5, places: [[0, "wheel"]], play: (r) => from(0.5, 99, () => win(r, 0, 5)) },
  winMiddle: { seconds: 6, places: [[0, "wheel"]], play: (r) => from(0.5, 99, () => win(r, 1, 50)) },
  winBig: { seconds: 8, places: [[0, "wheel"]], play: (r) => from(0.5, 99, () => win(r, 2, 100)) },
  winMost: { seconds: 12, places: [[0, "wheel"]], play: (r) => from(0.5, 99, () => win(r, 3, 500)) },
  winVideo: { seconds: 7, places: [[0, "wheel"]], play: (r) => from(0.5, 99, () => win(r, 1, 0, 2)) },
  // one after another, hurried, closed early, with the next game begun under the last one's sound
  winsRow: { seconds: 24, places: [[0, "wheel"]], play: (r) => together(
    again(3, 2.6, (i) => together(win(r, i as 0 | 1 | 2, [5, 50, 100][i]), script([[0.9, () => r.sound.hurryShow(2)], [2.2, () => r.sound.endShow(true)]]))),
    from(9, 24, () => win(r, 3, 500)), from(12, 24, () => together(wheel(r, { cruise: 1.5, decay: 3 }), script([[0, () => r.sound.endShow(true)]]))),
  ) },
  screens: { seconds: 17, places: [[0, "sapper"], [0.5, "chest", true]], play: (r) => from(0.5, 99, () => screens(r)) },
  mixed: { seconds: 62, places: [[0, "wheel"], [20.5, "sapper"], [20.5, "chest", true], [36, "", true], [36, "reels"]], play: (r) => together(
    from(0.5, 14, () => wheel(r, { taps: TURBO.slice(0, 12), cruise: 4 })), from(12.5, 20, () => win(r, 1, 50)), from(20, 21, () => script([[0, () => r.sound.endShow()]])),
    from(21, 36, () => screens(r)), from(37, 43, () => reels(r, new r.ReelSound(), { taps: 11, first: 3.4, gap: RW.fullGap, stars: 120 })),
    from(44, 60, () => { const bed = new r.ReelSound(); return again(8, 1.5, (i) => reels(r, bed, { quick: true, next: i > 0, first: 0.52, gap: RW.quickGap, stars: i % 3 ? 0 : 15 }), 0); }),
  ) },
  // the profile's switches in the middle of what plays
  switches: { seconds: 20, places: [[0, "wheel"]], play: (r) => together(from(0.5, 99, () => wheel(r)), script([
    [2, () => r.sound.turnSound("effects", false)], [3, () => r.sound.turnSound("effects", true)], [4, () => r.sound.turnSound("music", false)], [6, () => r.sound.turnSound("music", true)],
    ...Array.from({ length: 20 }, (_, i): [number, () => void] => [14 + i * 0.1, () => r.sound.turnSound(i % 4 < 2 ? "music" : "effects", i % 2 === 1)]),
  ])) },
  // every tune and every join between them
  tunes: { seconds: 420, play: () => () => {} },
  // (a spin of the wheel needs up to 2.3 s to land: one cut short never lets its beds go, which the game cannot do)
  cycles1000: cycles(1000, 2.4),
  // Twenty real minutes, including a rest at home every minute and changes of both switches.
  session: { seconds: 1200, play: (r) => again(20, 60, (i) => together(
    played("wheel", r),
    from(17, 30, () => played("reels", r)),
    from(30, 46, () => played("screens", r)),
    script([
      [19, () => r.sound.turnSound("effects", false)], [20, () => r.sound.turnSound("effects", true)],
      [46, () => { r.sound.soundFor?.("", true); r.sound.soundFor?.("home"); }],
      ...(i % 4 === 2 ? [[48, () => r.sound.turnSound("music", false)], [51, () => r.sound.turnSound("music", true)]] as [number, () => void][] : []),
    ]),
  ), 0) },
};
