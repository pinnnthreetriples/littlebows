// Materials shared with screens before the audio engine loads.
export const studio = {
  chest: { hinge: 0.78, speed: 0.82, next: 0.54 },
  room: { gain: 0.46, side: 0.25, interval: 14 },
  board: { side: 0.38 },
  reels: {
    return: 0.046, finish: 0.058,
    gems: ["gem0", "gem2", "gem1", "gem3"], catches: ["latch1", "latch0", "latch2", "latch0"],
    impact: 0.72, weight: 0.69, click: 0.84,
  },
  surfaces: {
    green: ["soft0", 1, 1.04], violet: ["velvet0", 0.96, 0.85], blue: ["gem0", 0.74, 1.12],
    gold: ["gem1", 0.76, 0.91], paper: ["card0", 0.9, 1], close: ["tooth", 0.59, 1.3],
  },
} as const;
