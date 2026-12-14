// The passage of light into the secret room (old room/portal.css + portal.js): one picture for both ends of the way.
// Every value of its look lives here.
import { ease, time } from "../tokens";

export const passageLook = {
  /** the far point of the passage, as a share of the screen (old: at 50% 48%) */
  at: { x: 0.5, y: 0.48 },
  /** white rays of the picture (old repeating-conic-gradient: 4° of white .3 every 20°) */
  rays: { alpha: 0.3, on: 4, period: 20, reach: 1.6 },
  /** the glow at the far end: 70vmin; grows from .1 on the way in */
  core: { vmin: 70, from: 0.1 },
  /** hoops rush out of the far point: 112vmin, cyan 2.4vmin / gold 1.4vmin, one every third of a loop */
  hoops: { n: 3, vmin: 112, from: 0.03, wide: 2.4, thin: 1.4, period: time.loop1, fadeIn: 0.2, fadeOut: 0.8 },
  /** stars streak outwards and grow: 12 of 30 px along 30° steps (+11°), to 62vmax at ×2.2 */
  stars: { n: 12, size: 30, step: 30, offset: 11, spread: 5, to: 62, from: 0.15, end: 2.2, period: time.xlong4, fadeIn: 0.2, fadeOut: 0.8 },
  /** the door's side: the light takes its time to grow, then a breath inside before the room */
  enter: {
    /** it starts this long after the leaves begin to swing (old: portal.enter at "open+=0.3") */
    at: 0.3,
    bg: { duration: time.long1, ease: ease.in },
    core: { duration: time.xlong1, ease: ease.in },
    hold: time.xlong3 + time.long2,
  },
  /** the longest the door's passage waits for the room before it lets go by itself */
  handOver: 6,
  /** the room's side: the light lets go, its glow sinks into the heart of the wheel */
  leave: {
    delay: 0.3,
    bg: { duration: time.xlong1, ease: ease.inOut },
    core: { duration: time.xlong2, ease: ease.inOut },
    coreFade: { duration: time.medium3, ease: ease.in, delay: time.long3 },
    rest: { duration: time.long1, ease: ease.in },
  },
} as const;
