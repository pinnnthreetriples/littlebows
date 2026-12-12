// The standard movements of the games. A screen does not describe how a thing appears — it names the effect:
//   motion.riseIn(rows)                         on its own
//   tl.riseIn(rows, { stagger: .07 }, 0.4)      inside a GSAP timeline
// Change an effect here and it changes everywhere. Choreography that happens once (the win show, the chest opening)
// stays a timeline in its own file, but takes its times and curves from the tokens.
//
// The rules every effect follows:
//   · things enter with a curve that slows down (out, pop) and leave with one that speeds up (in), and leave faster
//   · an answer to a finger is shorter than 160 ms
//   · a big event has three beats: wind-up, hit, settle
import { D, E } from "./tokens.js";
import { gsap, REDUCED, STILL } from "./env.js";

const effects = {
  /** Appear in place. */
  fadeIn: { defaults: { duration: D.medium2, ease: E.out, stagger: 0 }, make: (t, c) => gsap.fromTo(t, { opacity: 0 }, { opacity: 1, ...c }) },
  /** Disappear in place: faster than appearing. */
  fadeOut: { defaults: { duration: D.medium1, ease: E.in, stagger: 0 }, make: (t, c) => gsap.to(t, { opacity: 0, ...c }) },
  /** Rows, buttons, captions: come up from below with a small overshoot, one after another. */
  riseIn: {
    defaults: { duration: D.medium3, ease: E.pop, stagger: 0.07, y: 18 },
    make: (t, { y, ...c }) => gsap.from(t, { y, opacity: 0, ...c }),
  },
  /** Leave downwards and fade. */
  dropOut: {
    defaults: { duration: D.medium3, ease: E.in, stagger: 0, y: 26 },
    make: (t, { y, ...c }) => gsap.to(t, { y: `+=${y}`, opacity: 0, ...c }),
  },
  /** A thing pops out of nothing: prizes, badges, the close button. */
  popIn: {
    defaults: { duration: D.long3, ease: E.popStrong, stagger: 0, from: 0.4 },
    make: (t, { from, ...c }) => gsap.fromTo(t, { scale: from, opacity: 0 }, { scale: 1, opacity: 1, ...c }),
  },
  /** A word or a number is thrown at the screen: starts large, lands hard. */
  slamIn: {
    defaults: { duration: D.medium1, ease: E.inStrong, from: 2.6 },
    make: (t, { from, ...c }) => gsap.fromTo(t, { scale: from, opacity: 0 }, { scale: 1, opacity: 1, ...c }),
  },
  /** A thing that is already there takes a hit and rings: swell, then a springy return. */
  bump: {
    defaults: { duration: D.xlong2, ease: E.springStrong, from: 1.3 },
    make: (t, { from, ...c }) => gsap.fromTo(t, { scale: from }, { scale: 1, ...c }),
  },
  /** A heavy thing lands: flattens, then springs back to its shape. */
  squash: {
    defaults: { duration: D.xlong2, ease: E.springStrong, x: 1.22, y: 0.74 },
    make: (t, { x, y, ...c }) => gsap.fromTo(t, { scaleX: x, scaleY: y }, { scaleX: 1, scaleY: 1, ...c }),
  },
  /** A ring of light runs off a point and fades. */
  ringOut: {
    defaults: { duration: D.long3, ease: E.out, from: 0.4, to: 1.4, opacity: 0.8 },
    make: (t, { from, to, opacity, ...c }) => gsap.fromTo(t, { scale: from, opacity }, { scale: to, opacity: 0, ...c }),
  },
  /** A flash of light that is at full strength at once and dies away. */
  flashOut: {
    defaults: { duration: D.xlong1, ease: E.out, from: 0.95 },
    make: (t, { from, ...c }) => gsap.fromTo(t, { opacity: from }, { opacity: 0, ...c }),
  },
};

for (const [name, { defaults, make }] of Object.entries(effects)) gsap.registerEffect({ name, defaults, effect: make, extendTimeline: true });

/** The effects, callable on their own: motion.riseIn(targets, options). The same names work on any timeline. */
export const motion = gsap.effects;
/** What each effect is for — shown on the styleguide page. */
export const EFFECTS = Object.keys(effects);

/** The token curve as a plain 0…1 function, for canvas maths: curve("pop")(0.5). */
export const curve = (name) => gsap.parseEase(E[name]);

/** An entrance timeline: plays normally, or stands at its end when motion is reduced or the page is a still. */
export const intro = (tl) => {
  if (STILL || REDUCED) tl.progress(1);
  return tl;
};
