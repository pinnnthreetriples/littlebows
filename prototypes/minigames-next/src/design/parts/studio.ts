// Channels before the shared limiter. The soundtrack retains its own scene gain.
export const studio = {
  fatigue: { rest: 24, spins: 50, ease: 0.27, rapid: 0.16, pressure: 0.32, tick: 0.046 },
  priority: 4,
  critical: ["deny", "stop", "frame", "blast", "crown", "money", "award3", "award4"],
  chest: { hinge: 0.78, speed: 0.82, next: 0.54 },
  room: { gain: 0.46, side: 0.25, interval: 14 },
  board: { side: 0.38 },
  bus: { ui: 0.95, mechanics: 0.91, ambience: 0.94, rewards: 0.81, cinema: 0.93, stingers: 1 },
  // A win clears a little room for the attack, then lets the scene back under the sustain.
  duck: { music: 0.76, mechanics: 0.48, ambience: 0.54, rewards: 0.78, down: 0.045, up: 0.24, hold: 0.64 },
  award: {
    stars: [10, 50, 100, 500], videos: 10, quick: 0.64, repeat: 1.35,
    lead: [0.075, 0.08, 0.105, 0.11, 0.115],
  },
  // Gears lag behind the ribbon. The case and bearing carry through the low end of the stop.
  reels: {
    air: 0.28, ribbon: 0.43, axle: 0.82, gear: 0.48, motor: 0.96,
    follow: { roll: 0.092, ribbon: 0.026, gear: 0.044, axle: 0.071, motor: 0.125, wind: 0.05 },
    coast: { roll: 0.21, ribbon: 0.085, gear: 0.13, axle: 0.24, motor: 0.34, wind: 0.3 },
    drag: 0.38, shift: 0.34, soften: 0.27,
    relief: 0.24, return: 0.046, finish: 0.058,
    paperRate: 1.06, metalRate: 0.81, bearingRate: 0.7, caseRate: 0.88,
    low: 1400, edge: 3200, wide: 6100, side: 0.34, spinUp: 0.14,
    gems: ["gem0", "gem2", "gem1", "gem3"], catches: ["latch1", "latch0", "latch2", "latch0"],
    impact: 0.72, weight: 0.69, click: 0.84,
  },
  wheel: { release: 0.037, inertia: 0.28, axle: 0.81, low: 0.56, lift: 0.62, dark: 950, open: 2150, return: 0.43, final: 0.76 },
  surfaces: {
    green: ["soft0", 1, 1.04], violet: ["velvet0", 0.96, 0.85], blue: ["gem0", 0.74, 1.12],
    gold: ["gem1", 0.76, 0.91], paper: ["card0", 0.9, 1], close: ["tooth", 0.59, 1.3],
  },
} as const;
