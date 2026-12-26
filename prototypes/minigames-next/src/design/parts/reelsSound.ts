// Gain, playback rate and minimum spacing in ms. A skipped scene can cross many marks at once.
export const reelMix = {
  quick: 0.7, repeat: 0.82, stage: 0.65, turbo: 0.63,
  roll: { change: 0.012, level: 0.76, held: 0.19, left: 0.48, low: 0.56, high: 1.76, dark: 1200, bright: 3600 },
  stop: { side: [-0.48, -0.16, 0.16, 0.48], rate: [0.9, 1, 1.12, 0.94], gain: [0.72, 0.8, 0.88, 1] },
  tap: { low: 0.86, lift: 0.37, side: 0.22 },
  cues: {
    contact: ["tooth", 0.42, 1.12, 75],
    switch: ["tooth", 0.75, 1.15, 40], off: ["tooth", 0.75, 0.86, 40],
    pulse: ["frame", 0.32, 0.61, 165], snap: ["brake", 0.48, 1.26, 90],
    wait: ["tongue1", 0.52, 0.94, 48], breath: ["swing", 0.49, 0.85, 150],
    miss: ["miss", 0.46, 0.92, 250], flash: ["facet", 0.58, 1.18, 65],
    line: ["line", 0.62, 1, 150], heavy: ["line", 0.79, 0.91, 150],
    gleam: ["facet", 0.75, 1, 80], tick: ["count", 0.92, 1, 50],
    coins: ["money", 0.68, 1, 115], land: ["slam", 0.59, 1, 110],
    crown: ["crown", 0.85, 1, 550], boom: ["frame", 0.95, 0.8, 115],
    gear: ["clutch", 0.71, 0.8, 90], catch: ["take", 0.91, 1.14, 85],
    lock: ["brake", 0.76, 0.82, 75], throw: ["tap1", 0.67, 1.15, 90],
    paper: ["card0", 0.86, 1.08, 130], seal: ["stamp", 1, 0.94, 100],
    film: ["clutch", 0.63, 1.3, 95], reveal: ["win1", 0.72, 1.07, 300],
    scatter: ["salvo", 0.72, 1, 120], vanish: ["gone", 0.77, 1, 180],
  },
} as const;
