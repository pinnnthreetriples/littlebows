// Turbo's pictures: the tap meter, tap rings, hot streaks, speed lines, the burst and the word (design system;
// every value of its look lives here).
import { ease, time } from "../tokens";
import { homeLook } from "./home";
import { spinLook } from "./spin";

export const turboLook = {
  /** the resting scale of the bar */
  rest: { x: 1, y: 1 },
  meter: {
    /** the bar's width (px): the panel at the wheel's side keeps its place */
    w: homeLook.panel.meter.w,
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
    /** the button's long glass: no gold in it, so every hue turns (its pink top would stay pink) */
    pane: { from: 180, soft: 0, turn: 262, saturate: 0.92, brightness: 0.82 },
    /** the gold glitter of the charge turned whole to turquoise (every hue, by `turn`°) */
    glitter: { from: 180, soft: 0, turn: 186, saturate: 0.95, brightness: 0.8 },
    /** the button: turquoise charge under sapphire glass (the charge keeps its repainted colours: `fill` white), the
     *  empty glass night-dark, the glow under it by stage; the reactor's disc and the rubies are repainted too, the arcs are
     *  `arc`, the rubies' light `ruby` */
    button: { role: "nightBtn", fill: "white", empty: "night4", front: "cyan1", glow: ["teal1", "lilac1", "night1"] as const, arc: "cyan1", ruby: "night1" },
    /** the taps' orbs by stage, the screen's edges (in the turbo, by stage) */
    orb: ["teal1", "lilac1", "night1"] as const,
    edgeColors: ["night1", "teal1", "lilac1", "blue5"] as const, edgeStage: ["teal1", "lilac1", "night1"] as const,
    /** fireworks and the cannons' ribbons */
    fireworks: ["night1", "teal1", "lilac1", "cyan2", "gold4"] as const,
    ribbons: ["night1", "teal1", "lilac1", "cyan2", "blue5", "gold4"] as const,
  },
  /** THE TURBO BUTTON (owner 2026-12-17: «сделай её качественной и детализированной»): its own gold frame with a round
   *  reactor as the left end (nothing sticks out of the button's outline), 22 bulbs that run and fill up with the charge,
   *  ten rubies round the reactor, a ruby star on the right end, a crimson glass. The layers are cut by tools/make-turbo.py,
   *  which prints the places below: x and y from the button's middle as shares of its width and height. */
  button: {
    /** the button's proportions (the frame picture) */
    ratio: { w: 1508, h: 497 },
    frame: "tb_frame",
    /** the soft shadow under the frame */
    shadow: { color: "ink6", alpha: 0.55, blur: 6, dy: 4, pad: 12 },
    /** «УДАЧИ!»: the whole button a little darker, its lamps low */
    off: { tint: "dim7", lamp: 0.1 },
    /** the long glass: its picture's box (it goes a little under the frame) */
    glass: "tb_glass",
    shine: "tb_shine",
    pane: { x: -0.2003, y: -0.3068, w: 0.6433, h: 0.5895 },
    /** the part of the glass that fills up, its edge under the frame (a mask's edge is not smooth); it begins under the reactor's edge (`from`: where the player sees it begin) */
    well: { x: -0.245, y: -0.2968, w: 0.684, h: 0.5674, from: 0.101 },
    /** the charge picture is shown from its left edge up to the energy (cropped, not squeezed). While charging the empty
     *  glass goes darker (`empty`, by `emptyK`) so the bright charge reads at a glance. */
    fill: { art: "tb_glitter", color: "gold5", empty: "red10", emptyK: 0.62, darken: { duration: 0.3, ease: ease.out }, frontArt: "tb_front", frontW: 0.14, frontH: 1.12, frontAlpha: 1, frontPulse: 0.25, frontSpeed: 18, tint: "gold3" },
    /** a band of light passes over the glass: every `period` s, in `span` of it, its width (share of the button's), tilt */
    sheen: { period: 2.8, span: 0.34, w: 0.16, h: 2.4, tilt: 0.42, alpha: 0.5 },
    /** the reactor: the disc's middle and size (share of the width), the bolt's height and its glow as shares of the disc */
    core: { x: -0.3379, y: -0.0241, size: 0.2206, art: "tb_disc", bolt: "tb_bolt", boltK: 0.8, glowK: 1.5, glowAlpha: 0.75,
      /** the bolt rocks a little (rad, seconds) */
      rock: 0.045, rockPeriod: 2.3 },
    /** the word on the glass: its middle, the share of the width it fits */
    word: { x: 0.128, y: -0.012, fit: 0.56,
      /** a soft dark patch behind it, so the gold letters read on the gold charge: size (shares of the glass), alpha when full */
      back: { color: "red11", night: "night5", w: 1.02, h: 1.25, alpha: 0.85 } },
    /** THE BULBS, clockwise from the reactor along the top. Each shows its lit picture (size: share of the width) over the
     *  switched-off one of the frame, and a halo. `run`: lights that run round all the time (how many, seconds a round,
     *  the tail as a share of the gap between them, the dimmest). `lit`: a bulb the charge has reached, from the reactor to
     *  the star on both rails at once; its glimmer. `last`: at the last stage every other bulb in turn (times a second). */
    bulbs: {
      art: "tb_bulb", size: 0.0351, halo: 0.092, haloAlpha: 0.5, haloTint: "gold3",
      run: { n: 3, period: 2.2, tail: 0.75, low: 0.06, charging: 0.7 },
      lit: { base: 0.86, amp: 0.14, speed: 9 },
      last: { hz: 3.4, low: 0.3 },
      at: [[-0.1403, -0.3934], [-0.0759, -0.3934], [-0.0119, -0.3934], [0.0524, -0.3934], [0.116, -0.3934], [0.18, -0.3934],
        [0.244, -0.3934], [0.3077, -0.3934], [0.3704, -0.3934], [0.4287, -0.3149], [0.4619, -0.164], [0.4595, 0.16],
        [0.4281, 0.2867], [0.3704, 0.3612], [0.3077, 0.3612], [0.244, 0.3612], [0.18, 0.3612], [0.116, 0.3612],
        [0.0524, 0.3612], [-0.0119, 0.3612], [-0.0759, 0.3612], [-0.1406, 0.3612]] as const,
    },
    /** THE RUBIES round the reactor: a light goes round them (seconds a round, faster by stage; the tail's sharpness) */
    rubies: {
      art: "tb_ruby", size: 0.0272, halo: 0.07, haloAlpha: 0.75, tint: "crimson1", periods: [1.8, 1.1, 0.6] as const, sharp: 5, low: 0.04,
      at: [[-0.3389, -0.4266], [-0.2546, -0.33], [-0.2109, -0.1429], [-0.2109, 0.1066], [-0.2546, 0.2918], [-0.3389, 0.3863],
        [-0.4237, 0.2928], [-0.4668, 0.1066], [-0.4662, -0.1429], [-0.4234, -0.33]] as const,
    },
    /** the ruby of the star on the right end: it glows up and down, a four-ray glint opens on it */
    gem: { art: "tb_gem", x: 0.4612, y: 0.008, size: 0.0617, alpha: 0.55, period: 1.5, glint: { period: 2.8, at: 0.55, span: 0.2, size: 0.13, turn: 0.7, tint: "gold1" } },
    /** ELECTRIC ARCS (additive). In the reactor: from the bolt to the ring, a new one every `gap` s or so for `life` s.
     *  In the charge: from the reactor to its front, the more the higher the stage; `min`: no arc in a shorter charge. */
    arcs: {
      art: ["tb_arc1", "tb_arc2", "tb_arc3"] as const, tint: "gold1",
      core: { n: 2, len: 0.62, h: 0.42, gap: [[0.25, 0.9], [0.12, 0.45], [0.04, 0.16]] as const, life: [0.09, 0.2] as const, alpha: 1 },
      charge: { n: 3, h: 1.05, gap: [[0.5, 1.2], [0.2, 0.6], [0.05, 0.22]] as const, life: [0.06, 0.13] as const, alpha: 0.9, min: 0.14 },
    },
    /** the glow under the button: size (shares of w, h), alpha at rest and per unit of energy, its pulse */
    glow: { w: 1.4, h: 2.1, alpha: 0.2, gain: 0.6, pulse: 0.1, colors: ["crimson1", "orange5", "gold5"] as const },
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
      /** the glass lights up inside for a moment, every bulb and ruby with it (`lamps`) */
      lamps: 1, flash: { alpha: 0.3, duration: 0.045, out: 0.16 },
    },
    /** the last tap before the turbo: the button swells, the bolt shrinks white-hot */
    almost: { at: 17 / 18, k: 1.055, boltK: 0.88, duration: time.short4 },
    /** the stage change: the word drops in with a bounce, a light runs over the frame */
    stage: { from: -14, duration: 0.18, ease: ease.pop },
    /** THE BURST (owner 2026-12-15: «кнопка должна эффектно взорваться, когда доходит до заполнения, текст пропадает, кнопка
     *  тоже»): the button squashes (the anticipation), swells in two or three frames, and is gone with its word; it does not
     *  come back till the next spin. The squash and the swell last `spinLook.fire.hitAt` s together: the blast is the hit. */
    burst: {
      squash: { sx: 1.08, sy: 0.8, y: 5, duration: 0.1, ease: ease.inStrong },
      swell: { sx: 1.13, sy: 1.22, y: -2, duration: 0.05, ease: ease.out, flash: 1 },
    },
    /** the last stage before the turbo: the button beats like a heart (lub-dub; centres and width as shares of the period) */
    heart: { period: 0.62, amp: 0.045, lub: 0.08, dub: 0.3, width: 0.07, dubK: 0.6 },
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
      first: { n: 64, power: 1 }, again: { n: 24, power: 0.9 }, every: 0.5,
      out: { duration: time.long2, ease: ease.windup },
    },
    /** fireworks behind the wheel at the top of the screen: [x share, y share, delay], then one every few tenths */
    fireworks: {
      first: [[0.2, 0.11, 0.035], [0.8, 0.09, 0.15], [0.5, 0.05, 0.27]] as const,
      every: [0.65, 0.9] as const, area: { x0: 0.12, x1: 0.88, y0: 0.04, y1: 0.16 },
      n: 36, colors: ["crimson1", "lilac1", "teal1", "gold5", "cream1"] as const,
      /** a glow at the burst's heart */
      core: { size: 190, alpha: 0.95, duration: 0.5 },
    },
    /** the big ТУРБО! on its plaque with wings: in big and tilted, a bounce, a shine, then it leaves (the button has
     *  burst: the word is on the screen once) */
    word: {
      at: 0.2,
      /** over the wheel's crown, this share of the screen's height down: never on the prize under the pointer (owner
       *  2026-12-15) */
      y: 0.075,
      /** but always whole under the safe top (Telegram's «Назад» and menu in full screen): from the plaque's middle up to
       *  the tips of its wings at the top of the bounce and of their flap (px at its own size) */
      up: 52,
      /** the plaque with both wings always fits the screen with `margin` at each side (owner 2026-12-15: the wings
       *  were cut by the screen's edges); the back arrow is hidden while it is up */
      margin: 16,
      plate: { art: "tb_plate", w: 208, y: 4 },
      wing: { art: "tb_wing", w: 70, x: 116, y: -6, flap: 0.22, flapSpeed: 9, flapFade: 1.4 },
      text: { fit: 168 },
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
      shards: { art: "tb_shard", n: 22, v: [340, 900], lift: 260, g: 1100, drag: 1.1, size: [20, 46], life: [0.7, 1.15], spin: 14 },
      stars: { n: 16, v: [260, 760], lift: 240, g: 520, drag: 1.5, size: [26, 50], life: [0.6, 1.05], spin: 6, tint: "gold5" },
      glints: { n: 16, v: [180, 600], lift: 140, g: 160, drag: 2.1, size: [28, 54], life: [0.45, 0.9], spin: 3, tint: "cream1" },
      pool: 54,
      /** a popper of paper bursts out of the button with it (owner 2026-12-16: «когда кнопка пропадает конфети очень слабые
       *  … прокачай»): `n` big ribbons and gold stars thrown up in a wide fan from along the button's face */
      popper: { n: 56, spreadW: 0.7 },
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
