// Three candidate hubs for the night wheel of the secret room (the owner finds the gold star in its hub strange,
// 2026-12-14). Shown only with the demo flag ?hub=1|2|3 until he picks one. Sizes are wheel units before the hub scale.
import { time } from "../tokens";

export const hubsLook = {
  /** the night colour of the day hub's red parts (the ruby, the ring's centre), as a canvas filter when baked */
  night: { filter: "hue-rotate(280deg) saturate(1.1) brightness(1.05)" },
  /** the ring's red centre ends at this share of its radius (its gold frame and lamps stay gold) */
  ringInner: 0.74,
  /** shared: the gold sun turns slowly against the wheel, the ring turns with it, the jewel breathes */
  sun: 252, ring: 196, sunTurn: 0.5, sunDrift: 0.05, breath: { speed: 2.2, k: 0.03 },
  /** 1. the day hub in night colours: sun, ring, a sapphire-violet jewel under the four prongs */
  jewel: { gem: 136, prong: 156, turn: 0.3, glow: { speed: 1.6, base: 0.25, amp: 0.2 } },
  /** 2. a crescent moon in a night window: the dark sky inside the ring, the moon rocking, two stars twinkling */
  moon: {
    sky: { r: 74, stops: [[0, "night3", 1], [0.7, "night4", 1], [1, "night5", 1]] as const },
    moon: 92, x: -6, y: -4, rock: { deg: 6, speed: 0.9 },
    stars: [{ x: 30, y: -30, size: 26, phase: 0 }, { x: 22, y: 26, size: 18, phase: 1.7 }],
    twinkle: { speed: 2.4, min: 0.35, grow0: 0.8 },
  },
  /** 3. the violet star gem of the key, crowned */
  crown: {
    /** the gem is the left part of nt_key_gem_xl (the right part is empty) */
    gem: { w: 178, frameW: 0.47, y: 10, turn: { deg: 4, speed: 0.7 } },
    crown: { w: 70, y: -66, bob: { px: 2.5, speed: 1.3 } },
  },
  fade: time.medium3,
} as const;
