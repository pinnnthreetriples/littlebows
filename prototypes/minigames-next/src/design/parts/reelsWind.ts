// The look of «Тапай, заводи» (games/reels/windFx.ts, windDial.ts, windGale.ts): a great jewelled clockwork stands in the middle of the running reels, every tap
// takes it further apart and winds it (its parts: reelsWorks.ts), fire climbs round it as it is wound, the wind is drawn into it; wound to the top it draws breath, bursts and drives the
// reels in a storm. Units of the stage 1170 wide, times in s, turns in rad. When things happen and how fast the reels run: `wind` in reels.ts.
import { dyed, skinned } from "../reelsSkin";
import { home } from "./reelsHome";
type Pair = readonly [number, number];

export const windLook = /* @__PURE__ */ skinned({
  colors: { gold: 0xffb43c, warm: 0xffe2a0, white: 0xffffff, ember: 0xff7a24, honey: 0xffb84a, cream: 0xfff3d2 },
  /** where the clockwork stands: a share of the field's height; the field's height it was drawn for, how small it gets on a lower one */
  seat: { y: 0.42, tall: 1560, least: 0.62 },
  /** how lit the spin is before a tap, by the last one, in the storm, in a row that is wound already; how quickly it follows */
  heat: { rest: 0.12, top: 1, storm: 1.5, wound: 0.55, rate: 9 },

  dial: {
    /** the dial, across */
    ring: 700,
    /** it is thrown in from the glass and strikes; it dives into the stone */
    from: 2.3, inS: 0.17, turnIn: -3.4, slam: -2.6, outS: 0.33, /** a little up, nearer and turned back first */ liftS: 0.08, lift: 0.12, crouch: -0.26, away: 0.26, spinOut: 6.3, /** drawn out along its way */ long: 0.3,
    /** the whole of it is pushed in by a tap: the speed it takes, the spring; a stage */
    push: -2.6, /** and gives a turn against the gear */ twist: 2.2, stage: 3.4, spring: { stiff: 900, damp: 34 }, swell: 0.1, lean: 0.045,
    /** breath: drawn in */ breath: { k: 0.78 },
    /** the storm: how big, how it is thrown at the eye */ storm: { k: 1.06, pop: 9.5 },
    /** a light a pair of lamps, on the dial's rim */
    dots: { r: 0.428, k: 0.95, off: 0.1, pop: 1.5, popS: 0.3, rate: 14 },
    /** the light in the stone */ heart: { k: 2.4, a: 0.05, more: 0.06 },
  },
  /** the fire round the dial (its shader: below): where it stands, how far its shape goes, how far it reaches; a tap and a stage throw more on it */
  fire: { r: 338, inner: 0.78, outer: 760, sides: 28, reach: 150, power: [0.3, 0.8] as Pair, tap: 0.3, stage: 0.75, storm: 0.85, /** while the parts are out */ flung: 0.42, breath: 0.12, damp: 5, climb: [1.6, 4.4] as Pair, swirl: [0.5, 2.1] as Pair, stormK: 1.7, rate: 11 },
  /** the dark honey over the reels: before a tap, wound, while it draws breath, in the storm */
  veil: { color: 0x5e300a, a: [0.4, 0.56] as Pair, breath: 0.82, storm: 0.62, rate: 9, outS: 0.22 },

  /** the wind: lights drawn into the clockwork as it is wound; in the storm they burst out of it */
  gale: {
    n: 30, far: [620, 1080] as Pair, near: 350, s: [0.5, 0.3] as Pair, curl: 0.7, long: [0.55, 1.15] as Pair, wide: [0.32, 0.6] as Pair, a: [0.45, 0.9] as Pair,
    out: { from: 300, to: 1250, s: [0.26, 0.46] as Pair, long: [1.1, 2.3] as Pair, wide: [0.4, 0.95] as Pair }, /** they go out so near the arch and the console, the stage's sides */ edge: 130, side: 50, tints: [0xffd070, 0xffb84a, 0xfff3d2],
  },
  /** under the finger: a burst with its hoop; a comet goes from it into its stone */
  touch: { burst: 0.5, hoop: 1.15, calm: 0.36, calmHoop: 0.8, streaks: 5, comet: { n: 8, s: 0.17, k: 0.24, trail: 0.7, wide: 1.5 }, land: 0.16 },
  /** a tap: sparks off the teeth under the pawl; embers that rise off it all the time, more as it is wound */
  shed: { arts: ["rl_fm_streak"], n: 3, /** the place round the gear */ at: [-2.5, -2.1] as Pair, v: [700, 1500] as Pair, size: [90, 210] as Pair, life: [0.22, 0.42] as Pair, fade: 5, g: 900, drag: 1.8, r: 232 },
  ember: { every: [0.07, 0.018] as Pair, v: [90, 420] as Pair, up: 240, size: [22, 64] as Pair, life: 0.8, fade: 2.2, drag: 0.8, r: [300, 400] as Pair, sway: 60 },
  /** a star of light flies from the dial to each lamp it lights, the lamp bursts */
  fly: { n: 8, s: 0.24, arc: 220, k: 0.22, trail: 0.6, wide: 1.8 }, pop: { n: 8, s: 0.32, glow: 2.6, star: 0.4 },
  /** light up the bars between the reels: a stage, the storm */
  run: { x: [8, 291, 586, 876, 1162], s: 0.36, lag: 0.03, long: 1.5, wide: 1.5, a: [0.5, 0.85, 1] as readonly number[], grow: [0.7, 1.15, 1.4] as readonly number[], again: 0.27 },
  /** a stage: a double blow out of the dial */
  stage: { burst: 1.1, hoop: 3.4, streaks: 14, lamps: 0.7 },
  /** the eye: nearer as it is wound; thrown by a tap, a stage, the blow; it trembles in the storm */
  camera: { k: 0.028, tap: 0.16, stage: 0.4, blow: 1.35, breath: 0.075, storm: 0.03, tremble: 0.006, hz: 47, stiff: 300, damp: 15, outS: 0.2 },

  /** it bursts: the flash over the field, the hoops one after another, what flies; and once more in the storm, every `again` s */
  blast: { flash: 0.6, flashS: 0.1, flashK: 26, burst: 1.9, hoops: [4, 9] as readonly number[], gap: 0.05, streaks: 46, coins: 26, bits: 14, again: 0.42, beat: { burst: 1.1, hoop: 5, streaks: 12, coins: 5 }, jolt: 9 },
  rays: { k: 3.4, a: 0.17, turn: 0.9, inS: 0.16, tint: 0xffc04a, back: 0xfff0c8 },
  /** the stone it dives into */ dive: { burst: 2.2, hoop: 4.4, streaks: 18, bow: 75, turn: Math.PI * 2 / 3 },

  /** the words: under the clockwork (from its middle, in its own units), how wide, how big at most; the climax over it, line over line */
  words: { ink: { stroke: "orange8", under: "orange9" }, y: 545, w: 900, k: 2, line: 122, from: 1.25, inS: 0.16, turn: -0.07, hop: 0.13, hopS: 0.2, breath: 0.035, hz: 2.6, outS: 0.07, small: 0.85,
    /** it slams in the middle, stands there so long, then goes under the clockwork, smaller, and lets the parts be seen */
    peak: { w: 930, k: 3.1, line: 205, y: 0, from: 1.14, inS: 0.11, wait: 0.17, beat: 0.03, stands: 0.26, goS: 0.22, low: 600, lowK: 0.72 }, lasts: { y: 800, w: 760, k: 1.35, line: 88, at: 1.1 } },
  /** where the glove touches the gear, from its middle */ glove: { x: 60, y: 70 },
} as const, home.wind);

// uRing: the radius it stands on, how far it reaches, how much of the ring is alight (0..1 from the top, clockwise), its power;
// uFlow: how far the flames have climbed, how far they have swirled, how hot they are (0 honey, 1 milky white at the tips), all of it (alpha)
export const windShader = /* @__PURE__ */ dyed(`
precision highp float;
in highp vec2 vAt;
out vec4 finalColor;
uniform vec4 uRing;
uniform vec4 uFlow;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// it closes on itself after n cells round the ring
float noise(vec2 p, float n) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  float a = mod(i.x, n), b = mod(i.x + 1.0, n);
  return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y);
}
void main() {
  float r = length(vAt), d = r - uRing.x, turn = atan(vAt.x, -vAt.y) / 6.2831853, round = turn < 0.0 ? turn + 1.0 : turn;
  float arc = 6.2831853 * uRing.x, fill = uRing.z;
  // the lit part of the ring, soft at its two ends; the rest smoulders
  float lit = fill >= 1.0 ? 1.0 : smoothstep(0.0, 60.0, (fill - round) * arc) * smoothstep(0.0, 170.0, round * arc);
  float power = uRing.w * mix(0.2, 1.0, lit), reach = uRing.y * power, heat = 0.0, tip = 0.0;
  if (d > -30.0 && d < reach * 2.6) {
    float s = d * 0.0008 - uFlow.y, up = d * 0.0062 - uFlow.x;
    float wide = noise(vec2((turn + s) * 13.0, up), 13.0), fine = noise(vec2((turn + s * 1.3) * 34.0, up * 2.1), 34.0);
    float n = wide * 0.66 + fine * 0.44, len = reach * (0.22 + 2.1 * n * n);
    heat = clamp(1.0 - max(d, 0.0) / max(len, 1.0), 0.0, 1.0);
    heat = heat * (0.45 + 0.85 * n) * smoothstep(-30.0, 0.0, d);
    tip = clamp(d / max(reach * 1.1, 1.0), 0.0, 1.0);
  }
  float thread = exp(-d * d / 90.0) * (0.25 + 1.1 * lit);
  float halo = exp(-abs(d) / (40.0 + reach * 0.75)) * (0.1 + 0.4 * power);
  // the bright head where the winding has come to
  float side = abs(round - fill);
  side = min(side, 1.0 - side) * arc;
  float head = fill > 0.005 && fill < 1.0 ? exp(-(side * side + d * d) / 900.0) * 1.6 : 0.0;
  // from dark honey to the white of the heart: the hotter, the lighter; the tips turn milky white as it is wound
  float h = heat * 1.15 + thread * 0.75 + head;
  vec3 ember = mix(vec3(0.88, 0.38, 0.05), mix(vec3(0.95, 0.45, 0.09), vec3(1.0, 0.84, 0.62), smoothstep(0.15, 0.8, tip)), uFlow.z);
  vec3 flame = mix(vec3(1.0, 0.6, 0.16), vec3(1.0, 0.8, 0.52), uFlow.z * tip);
  vec3 c = ember * (min(h, 0.5) * 1.7 + halo) + (flame - ember * 0.5) * smoothstep(0.3, 0.75, h) + vec3(0.08, 0.28, 0.5) * smoothstep(0.85, 1.5, h);
  c = max(c, 0.0);
  float fade = uFlow.w * smoothstep(OUTER, OUTER * 0.86, r);
  // it hides a part of what is behind it: on the light paper a light that is only added is not seen
  finalColor = vec4(c, clamp(heat * 1.1 + halo * 0.4, 0.0, 0.95)) * fade;
}`.replaceAll("OUTER", windLook.fire.outer.toFixed(1)), home.windFire);
