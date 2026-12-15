// Turbo's pictures: the tap meter, tap rings, hot streaks, speed lines, the burst and the word (design system;
// every value of its look lives here).
import { ease, time } from "../tokens";
import { spinLook } from "./spin";

export const turboLook = {
  /** the resting scale of the bar */
  rest: { x: 1, y: 1 },
  meter: {
    /** the bar's width (px) */
    w: 346,
    /** the word (ЖМИ! / ЕЩЁ! / ДАВАЙ!): old wheel/bar.js, size 34 in a 236 px fit */
    word: { fit: 236, tone: { size: 34, sw: 4.5, depth: 4 } },
    /** it comes up from this far below (px), once the camera has come in (owner 2026-12-15) */
    riseFrom: 150,
    in: { duration: time.long3, ease: ease.pop },
    out: { duration: time.medium3 },
  },
  stage: {
    /** the bar pops from base + perStage * stage down to 1 */
    pop: { base: 1.08, perStage: 0.02, duration: time.medium1, ease: ease.out },
  },
  tap: {
    ring: { k: 1.6, v: 2.6 },
    /** sparks: count base + perStage * stage, size base + perStage * stage */
    sparks: { count: 6, countPerStage: 2, size: 1, sizePerStage: 0.2 },
  },
  burst: {
    sparks: { count: 38, size: 2.2 },
    confetti: { above: 200, count: 26 },
  },
  fill: {
    /** the bar trembles at the last stage: amplitude (px), speed */
    tremble: { amp: 1.6, speed: 52 },
  },
  rings: {
    /** a ring's size: (base + a * grow) * k * half */
    base: 40,
    grow: 150,
    half: 0.5,
    alpha: 0.9,
  },
  /** hot light racing over the glass (wheel units) */
  streaks: {
    count: 16,
    r0: 120,
    rSpan: 280,
    rPrime: 97,
    speedBase: 1.3,
    speedStep: 0.18,
    drift: 1.2,
    golden: 2.399,
    len: 0.24,
    lenStep: 0.08,
    width: 3,
    widthStep: 1.8,
    alpha: 0.4,
    colors: ["gold1", "crimson1", "gold6", "teal1", "cream1", "lilac1"] as const,
  },
  /** THE NIGHT TURBO of the secret room (owner 2026-12-15: «для секретной комнаты сделать под её стиль турбо», «ночной
   *  вид не выгорает в белое»). The game and the timings are the main wheel's; only the look differs, in the room's
   *  tones: sapphire, amethyst, turquoise and the rim's star gold. */
  night: {
    /** the flash and the sun of rays in the night's lilac and weaker, the sweep and the screen's edges dimmer (`edge`
     *  multiplies their alpha) */
    flash: { tint: "night1", alpha: 0.4, screen: 0.06 },
    corona: { color: "night2", alpha: 0.22 },
    sweep: 0.22,
    edge: 0.4,
    streaks: { alpha: 0.26, colors: ["night1", "teal1", "lilac1", "cyan2"] as const },
    /** the red lacquer pictures (the button's glass, the plaque, the cannons) repainted: every red pixel (hue within
     *  `from`° of red, fading out over `soft`°) is turned by `turn`° to sapphire-amethyst, a little darker; their gold
     *  stays gold */
    repaint: { from: 20, soft: 14, turn: 262, saturate: 0.92, brightness: 0.82 },
    /** the gold glitter of the charge turned whole to turquoise (every hue, by `turn`°) */
    glitter: { from: 180, soft: 0, turn: 168, saturate: 0.95, brightness: 0.8 },
    /** the button: turquoise charge under sapphire glass (the charge keeps its repainted colours: `fill` white), the
     *  empty glass night-dark, the glow under it by stage; the medallion's red disc is repainted too */
    button: { kind: "turboNight", fill: "white", empty: "night4", front: "cyan1", glow: ["teal1", "lilac1", "night1"] as const },
    /** the plaque's ТУРБО! */
    word: "turboNight",
    /** the taps' orbs by stage, the screen's edges (in the turbo, by stage) */
    orb: ["teal1", "lilac1", "night1"] as const,
    edgeColors: ["night1", "teal1", "lilac1", "blue5"] as const, edgeStage: ["teal1", "lilac1", "night1"] as const,
    /** fireworks and the cannons' ribbons */
    fireworks: ["night1", "teal1", "lilac1", "cyan2", "gold4"] as const,
    ribbons: ["night1", "teal1", "lilac1", "cyan2", "blue5", "gold4"] as const,
  },
  /** THE TURBO BUTTON (carnival salute, the owner's pick 2026-12-14): the gold lamp frame, red lacquer glass, a glitter
   *  charge under the glass with a bright front, a gloss, a gold medallion with the lightning bolt on the left end, a
   *  star on the right end, a glow under it all. Sizes are shares of the button's width / height unless said. */
  button: {
    /** the red lacquer glass (the lamp button's `turbo` kind) */
    glass: "tb_glass",
    /** the charge picture is shown from its left edge up to the energy (cropped, not squeezed); it fills the glass end
     *  to end (`inset` of the glass's width in from each end, `h` of its height). While charging the empty glass goes
     *  dark (`empty`) so the bright charge reads at a glance. */
    fill: { art: "tb_glitter", inset: 0.035, h: 0.8, alphaRest: 1, color: "gold5", empty: "red10", frontW: 0.11, frontH: 1.5, frontAlpha: 0.85, frontPulse: 0.25, frontSpeed: 18, tint: "gold3" },
    /** the gloss over the top of the glass: its width and height as shares of the glass, its top as a share of the glass height */
    gloss: { art: "tb_gloss", w: 0.9, h: 0.34, top: 0.06, alpha: 0.85 },
    /** the medallion on the left end: centre x as a share of the width from the middle, size as a share of the height */
    medal: { art: "tb_medal", x: -0.385, y: 0.02, size: 0.98, bolt: "tb_bolt", boltK: 0.7, glowK: 1.7, glowAlpha: 0.55,
      /** at the first tap it pops away (shrinks, turns) and the word slides to the middle; it is back for the next spin */
      out: { duration: 0.24, ease: "back.in(2.2)" }, back: { duration: 0.3, ease: "back.out(2)" }, turn: -0.8 },
    star: { art: "fx_star", x: 0.4, y: 0.02, size: 0.42, spin: 0.5 },
    /** the word fits this share of the width, a little right of the middle (it leaves room for the medallion) */
    word: { fit: 0.58, x: 0.045 },
    /** the glow under the button: size (shares of w, h), alpha at rest and per unit of energy, its pulse */
    glow: { w: 1.45, h: 2.3, alpha: 0.16, gain: 0.6, pulse: 0.08, colors: ["crimson1", "orange5", "gold5"] as const },
    /** life at rest (seconds per cycle): breathing, the glow's pulse, the bolt's pulse; per stage the pulse gets faster */
    breathe: { amp: 0.018, period: 1.8 },
    pulse: { periods: [1.2, 0.75, 0.38] as const, boltAmp: 0.09 },
    /** sparkles drifting inside the charge: how many per stage, size (px), speed (px/s), twinkle speed */
    sparkles: { count: [3, 6, 10] as const, max: 10, band: 0.6, size: 13, sizeSpan: 10, speed: 22, twinkle: 7 },
    /** a tap: squash down (sx, sy, drop px), bounce over (k), the bolt jumps; times */
    tap: {
      squash: { sx: 1.025, sy: 0.92, y: 3, duration: 0.035, ease: ease.out },
      over: { k: 1.045, duration: 0.065, ease: ease.out },
      back: { duration: 0.09, ease: "sine.out" },
      bolt: { k: 1.16, duration: 0.07, ease: "back.out(1.8)", back: 0.18 },
      /** the glass lights up inside for a moment */
      flash: { alpha: 0.14, duration: 0.045, out: 0.16 },
    },
    /** the last tap before the turbo: the button swells, the bolt shrinks white-hot */
    almost: { at: 17 / 18, k: 1.055, boltK: 0.88, duration: time.short4 },
    /** the stage change: the word drops in with a bounce, a light runs over the frame */
    stage: { from: -14, duration: 0.18, ease: ease.pop },
    /** the turbo itself: anticipation (squash before the hit), the hit, then the button is the turbo's clock */
    fire: {
      squash: { sx: 1.06, sy: 0.83, y: 5, duration: 0.13, ease: ease.inStrong },
      hit: { k: 1.08, duration: 0.1, ease: "power4.out" },
      settle: { duration: 0.35, ease: "back.out(2.1)" },
      /** in turbo the lamps chase this much faster */
      lampsK: 2.6,
      /** the glow and the front at their brightest */
      glow: 1,
    },
    /** THE BURST (owner 2026-12-15: «кнопка должна эффектно взорваться, когда доходит до заполнения, текст пропадает, кнопка
     *  тоже»): the button squashes (the anticipation), swells in two or three frames, and is gone with its word; it does not
     *  come back till the next spin. The squash and the swell last `spinLook.fire.hitAt` s together: the blast is the hit. */
    burst: {
      squash: { sx: 1.08, sy: 0.8, y: 5, duration: 0.1, ease: ease.inStrong },
      swell: { sx: 1.34, sy: 1.2, y: -2, duration: 0.05, ease: ease.out, flash: 1 },
    },
    /** the turbo is over: the button pops (the last of the charge flashes out), then sinks away (the lab's button only) */
    cool: { pop: { k: 1.1, duration: 0.12, ease: "back.out(2.4)" }, drop: 46, duration: time.long2, ease: ease.in, flash: 0.25 },
    /** the last stage before the turbo: the button beats like a heart (lub-dub; centres and width as shares of the period) */
    heart: { period: 0.62, amp: 0.045, lub: 0.08, dub: 0.3, width: 0.07, dubK: 0.6 },
    /** the turbo's last share: the glass blinks, faster and faster */
    ending: { left: 0.28, alpha: 0.5, speed: 26, floor: 0.1 },
    /** an energy orb lands in the charge: the front flares, the button gulps */
    gulp: { k: 1.03, duration: 0.05, back: 0.14, flash: 0 },
  },
  /** THE PLAYER'S TAPS: each tap shoots an energy orb from the finger into the button's charge; the screen's edges glow with the stage; in the turbo a tap is a firework */
  taps: {
    orb: {
      pool: 12, size: 140, core: 44, duration: 0.3, ease: "power2.in",
      /** the path bows up (px, a share of the distance), the orb shrinks on the way to this share */
      bow: 0.2, endK: 0.5, trail: 3, trailGap: 0.035,
      colors: ["teal1", "lilac1", "crimson1"] as const,
    },
    edge: {
      /** glow at the screen's edges: thickness (px), alpha per stage, the turbo's alpha and colour cycle (per s) */
      thick: 210, inset: 0.42, over: 1.4, min: 0.01, alpha: [0, 0.7, 1] as const, turbo: 0.75, cycle: 1.6, pulse: 0.35,
      colors: ["crimson1", "gold5", "teal1", "lilac1"] as const, stageColors: ["teal1", "lilac1", "crimson1"] as const,
      /** a stage-up flares the edges this high for a moment */
      flare: 0.8, flareOut: { duration: 0.5, ease: ease.out },
    },
  },
  /** THE SALUTE: what happens around the wheel when the turbo fires and while it runs. Times in s from the 18th tap. */
  salute: {
    /** the hit (light, shock rings, the wheel's spring, shake) comes after the anticipation */
    hitAt: spinLook.fire.hitAt,
    /** the wheel's press spring at the hit (layered: hub, rim, lamps, disc) */
    press: 1.6,
    /** a gold bolt of energy flies from the button's medallion into the wheel's centre */
    bolt: { at: 0.065, duration: 0.085, ease: ease.inStrong, size: 120, tail: 160, streakH: 26 },
    /** the flash in the wheel's centre and the warm light over the screen */
    flash: { from: 40, to: 360, alpha: 0.95, duration: 0.3, ease: "expo.out", screen: 0.24, screenOut: 0.12, tint: "gold3" },
    /** two shock rings: [size k, speed v] each; the second a little later */
    rings: [[4.4, 3.3], [3.8, 2.7]] as const,
    ringLag: 0.055,
    /** confetti cannons in the bottom corners: where they sit (share of the screen, from the corner), size, tilt */
    cannon: {
      art: "tb_cannon",
      /** in the bottom corners, partly off the screen, under the button: they shoot over it */
      w: 96, inX: -0.03, inY: -0.02, from: 150,
      /** the left cannon shoots along this angle (rad, screen: up is −π/2); the right one mirrored */
      angle: -1.36, slideIn: { duration: 0.16, ease: ease.out },
      /** the muzzle as a share of the picture (from its centre) */
      muzzle: { x: 0.36, y: -0.36 },
      /** a shot: recoil along the barrel (px), the flash at the muzzle */
      recoil: 18, recoilBack: { duration: 0.28, ease: ease.pop },
      flashSize: 120, flashOut: 0.16,
      /** the first shot at the hit, then one side every `every` s while the turbo runs */
      first: { n: 40, power: 1 }, again: { n: 14, power: 0.85 }, every: 0.62,
      out: { duration: time.long2, ease: ease.windup },
    },
    /** fireworks behind the wheel at the top of the screen: [x share, y share, delay], then one every few tenths */
    fireworks: {
      first: [[0.2, 0.11, 0.035], [0.8, 0.09, 0.15], [0.5, 0.05, 0.27]] as const,
      every: [0.65, 0.9] as const, area: { x0: 0.12, x1: 0.88, y0: 0.04, y1: 0.16 },
      n: 26, colors: ["crimson1", "lilac1", "teal1", "gold5", "cream1"] as const,
      /** a glow at the burst's heart */
      core: { size: 150, alpha: 0.9, duration: 0.45 },
    },
    /** the big ТУРБО! on its plaque with wings: in big and tilted, a bounce, a shine, then it leaves (the button has
     *  burst: the word is on the screen once) */
    word: {
      at: 0.2,
      /** over the wheel's crown, this share of the screen's height down: never on the prize under the pointer (owner
       *  2026-12-15) (a scene that does not place the salute: its own spot) */
      y: 0.075,
      /** the plaque with both wings always fits the screen with `margin` at each side (owner 2026-12-15: the wings
       *  were cut by the screen's edges); the back arrow is hidden while it is up */
      margin: 16,
      plate: { art: "tb_plate", w: 208, y: 4 },
      wing: { art: "tb_wing", w: 70, x: 116, y: -6, flap: 0.22, flapSpeed: 9, flapFade: 1.4 },
      text: { fit: 168, size: 40, sw: 4.5, depth: 4.5 },
      pop: [{ k: 0.35, rot: -8, alpha: 0 }, { k: 1.16, rot: 0, alpha: 1, duration: 0.085, ease: ease.out }, { k: 0.95, rot: 1.5, duration: 0.08, ease: ease.inOut }, { k: 1, rot: 0, duration: 0.085, ease: ease.out }] as const,
      shineAt: 0.28,
      /** it leaves at this time (from its start): up a little, a touch bigger, fading */
      leaveAt: 1.05, leave: { duration: 0.3, ease: ease.in, rise: 28, k: 1.12 },
    },
    /** THE BUTTON'S BLAST at its face: a flash (width as a share of the button's, height px), two shock rings [size k, speed
     *  v], a spray of shards of its glass, stars and glints (counts at full quality; `pool` is the most there are on
     *  screen, quality scales them), thrown up and out: speed px/s, size px, life s, gravity. The day colours are the
     *  button's red glass and gold, the night's its sapphire glass, turquoise and lilac. */
    blast: {
      flash: { w: 1.7, h: 300, from: 0.35, alpha: 0.9, duration: 0.3, ease: "expo.out", tint: "gold3" },
      rings: [[5.6, 4.2], [3.8, 3.2]] as const, ringLag: 0.05,
      shards: { n: 14, v: [300, 760], lift: 220, g: 1100, drag: 1.2, size: [30, 52], life: [0.6, 1], spin: 14 },
      stars: { n: 9, v: [220, 620], lift: 200, g: 500, drag: 1.6, size: [22, 40], life: [0.5, 0.9], spin: 6, tint: "gold5" },
      glints: { n: 11, v: [160, 520], lift: 120, g: 160, drag: 2.2, size: [24, 46], life: [0.4, 0.8], spin: 3, tint: "cream1" },
      pool: 34,
      /** where a piece starts: this share of the button's width across, this many px up or down; its direction is turned by up to this many rad */
      spread: { w: 0.8, y: 30, angle: 0.9 },
      night: { flash: "night1", star: "teal1", glint: "lilac1" },
    },
    /** while the turbo runs: glints fly off the rim along its turn (the big stars over the middle of the screen are gone:
     *  owner 2026-12-15, the prizes and their numbers stay in sight) */
    tangent: { perSecond: 24, speed: 380, speedSpan: 260, spread: 0.35, radial: 60, size: 22, sizeSpan: 18, life: 0.55, g: 160 },
    /** the sun of rays behind the wheel */
    corona: { size: 980, alpha: 0.42, pulse: 0.12, pulseSpeed: 9.6, spin: 0.9, in: { duration: 0.25, ease: ease.out }, out: { duration: time.xlong1, ease: ease.out }, color: "gold3" },
    /** at the hit a band of light sweeps over the whole screen (left → right), tilted */
    sweep: { at: 0.02, h: 190, tilt: -0.38, duration: 0.42, ease: "power2.inOut", alpha: 0.75 },
    /** the turbo is over: one thin ring out of the wheel's centre, a small spring of the hub; this long after the
     *  button has gone (its last sparks and fireworks out too) the turbo's pictures leave the GPU */
    cool: { ring: [3.2, 2.4] as const, press: 0.5, freeAfter: 2 },
  },
  draw: {
    update: {
      k1: 0.01, // if (S.heat > 0.01) {
    },
  },
} as const;
