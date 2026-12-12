// Design tokens for scripts. The values live in ds/tokens.css; this file only reads them, so a colour or a time is
// changed in one place and canvas drawing, GSAP and CSS all follow.
const css = getComputedStyle(document.documentElement);
const raw = (name) => css.getPropertyValue(name).trim();
if (!raw("--ds")) console.error("ds/tokens.css is not linked on this page: colours and timings are missing");

const channels = new Map();
/** "r,g,b" of a colour token, for the rare place that builds its own rgba() string. */
export function rgb(name) {
  let v = channels.get(name);
  if (v === undefined) {
    v = raw(`--${name}`).split(/\s+/).join(",");
    if (!v) throw new Error(`unknown colour token: ${name}`);
    channels.set(name, v);
  }
  return v;
}
/** A colour token as a CSS / canvas colour, with an optional alpha. */
export const color = (name, alpha = 1) => (alpha >= 1 ? `rgb(${rgb(name)})` : `rgba(${rgb(name)},${alpha})`);

const seconds = (name) => {
  const v = raw(name);
  return v.endsWith("ms") ? parseFloat(v) / 1000 : parseFloat(v);
};
const scale = (prefix, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i + 1}`, seconds(`--t-${prefix}${i + 1}`)]));
/** Durations in seconds: D.short1…4, D.medium1…4, D.long1…4, D.xlong1…4 for actions, D.loop1…12 for ambient loops. */
export const D = Object.freeze({ ...scale("short", 4), ...scale("medium", 4), ...scale("long", 4), ...scale("xlong", 4), ...scale("loop", 12) });

/** Curves for GSAP. Six families: out (enter), in (leave), inOut / wave (move, loop), pop (overshoot), spring, and the specials. */
export const E = Object.freeze({
  out: "power2.out",
  outStrong: "power3.out",
  in: "power2.in",
  inStrong: "power3.in",
  inOut: "power2.inOut",
  wave: "sine.inOut",
  linear: "none",
  pop: "back.out(1.7)",
  popStrong: "back.out(2.4)",
  popMax: "back.out(3)",
  windup: "back.in(1.7)",
  spring: "elastic.out(1,.4)",
  springStrong: "elastic.out(1.3,.35)",
  springMax: "elastic.out(2.2,.2)",
  bounce: "bounce.out",
});
