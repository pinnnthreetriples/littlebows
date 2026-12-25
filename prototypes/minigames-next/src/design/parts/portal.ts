// The way into the secret room and back (the owner's storyboard of 2026-12-14): the key flies into the door's lock and
// turns it, the leaves swing open onto a star tunnel, the camera dives through and flies to the room's wheel; the way
// back rises as an arch of light out of the wheel's heart and lands the door on the home again.
// Every value of its look lives here: the door's parts (in the frame picture's own pixels), the tunnel, both timelines.
import { ease } from "../tokens";

/** the door picture (dr2_frame) and where its parts sit on it, in its own pixels */
const frame = { w: 1122, h: 1500 };
/** the arched opening: straight sides from x0 to x1, a half-circle top of radius r around (cx, top + r) */
const opening = { x0: 160, x1: 948, cx: 554, top: 227, bottom: 1351, r: 394 };

/** natural size (a scale of one) */
const whole = { x: 1, y: 1 };
const none = { x: 0, y: 0 };

export const portalLook = {
  whole,
  /** a thing not yet there (grown from nothing) */
  none,
  door: {
    frame,
    opening,
    /** the leaves reach this far under the frame on every side */
    leafOver: 14,
    /** the lock on the seam: the dial ring behind, the star in front, the key's bow in the keyhole */
    lock: { x: 554, y: 790, ring: 400, star: 290, bow: 170, /** `back`: the dark behind the keyhole (px across), so the tunnel's light behind the door never shines through it */
      keyhole: { y: 8, shade: 150, back: 120, backColor: "night5" },
      /** the light behind the lock as it charges: a fan of rays (px wide at rest and at its peak), turning this many degrees */
      aura: { from: 420, to: 760, alpha: 0.85, turnDeg: 70, color: "gold3", rays: 0.9 } },
    /** the side of a leaf seen as it turns: its thickness at 90° */
    side: { w: 34 },
    /** the rubies on the frame, bottom-left round the arch to bottom-right (lit one by one) */
    rubies: [
      [77, 1074], [77, 835], [76, 595], [131, 400], [226, 268], [334, 192],
      [557, 116],
      [781, 192], [888, 268], [982, 397], [1040, 593], [1040, 835], [1041, 1074],
    ],
    /** A LIT RUBY: the stone lit from inside is a picture laid over it (the round ones `rubyOn` px wide; the crown's,
     *  the middle of the list, is faceted: its own picture and size), a soft red light round it (`rubyGlow` px), and a
     *  glint that flashes as it lights. Lit, the light round it breathes (it swells ×`k` and back, every `beat` s, each
     *  stone a little out of step) */
    rubyOn: 70, crownOn: { w: 142, h: 158 },
    rubyGlow: 250, rubyTint: "red6", rubyAlpha: 0.8, rubyPulse: { k: 1.28, beat: 0.55, lag: 0.07, ease: "sine.inOut" },
    /** the four rubies on the lock's ring, from its centre, in shares of the ring's width (they turn with it): the lit
     *  stone's width in the door's px, and their light `lockRuby` of the frame rubies' */
    lockRubies: [[0, -0.39], [0.388, 0.001], [0, 0.383], [-0.393, 0.001]], lockRuby: 0.72, lockRubyOn: 48,
    /** AT REST on the home (a door with a key): every ruby glows softly and breathes, a slow wave round the arch: the
     *  light round it (`lo`…`hi`) and the fire inside it (`on`: the lit picture's alpha) */
    rubyRest: { size: 150, tint: "red6", lo: 0.15, hi: 0.5, period: 2.6, step: 0.09, on: [0.1, 0.8] }, rubyGlint: { size: [26, 40], life: 0.55 },
    /** the seam of light between the leaves */
    seam: { w: 26, glowW: 120 },
    /** the leaf turning on its hinge: the free edge goes back (shorter) as it opens */
    perspective: { far: 0.17, grid: 16, maxDeg: 84, brightTo: 0.52 },
  },

  /** the star tunnel between the two scenes (fx/tunnel.ts) */
  tunnel: {
    cold: { base: "night5", halo: "night2", core: "cyan1", nebula: ["violet7", "blue2", "night2"], streak: ["cyan1", "white", "violet2"] },
    warm: { base: "ink4", halo: "orange5", core: "gold1", nebula: ["red6", "orange5", "violet7"], streak: ["gold2", "white", "orange2"] },
    /** the whirlpool (the owner's pick): clouds of glowing fog spiral out of the black heart, stars and streaks fly
     *  past along the spiral. How many of each, on a full phone and on a weak one */
    full: { nebula: 2, streaks: 60, stars: 130, arms: 30 },
    lite: { nebula: 1, streaks: 24, stars: 44, arms: 12 },
    /** the quality levels that draw the `lite` counts */
    lighterOn: ["low", "lite"],
    /** the spiral: how far round a streak or a star (`twist`) and a cloud (`armTwist`) turns on its way out */
    twist: 3.2,
    armTwist: 4.2,
    /** fog arms of the whirlpool (pt_mist): this many to an arm, how big near us, how bright */
    arms: { perArm: 6, period: 3, size: 1.3, alpha: 0.7, near: 0.05, far: 1.1, fadeIn: 0.2, fadeOut: 0.75 },
    /** the rush breathes: the speed swells a little and eases, slowly, the heart glows up with each swell */
    surge: { amp: 0.06, rate: 0.4, flash: 0.15 },
    speed: { idle: 0.3, dive: 1.5, cruise: 0.95, land: 0.12 },
    nebula: { period: 3.2, from: 0.5, to: 2.6, alpha: 0.55, turn: 0.12, step: 120, fadeIn: 0.25, fadeOut: 0.7 },
    streaks: { period: 1.3, vary: 0.25, spread: 0.618, golden: 137.5, near: 0.06, far: 1.15, len: 300, lenBase: 0.15, minStretch: 0.25, thick: 3, alpha: 0.9, fadeIn: 0.1, fadeOut: 0.85 },
    core: { size: 140, pulse: 0.08, rate: 1.7 },
    /** the black hole at the heart while we are pulled in: a dark disc in the glow */
    hole: { size: 170, alpha: 1, color: "black" },
    /** the stars flying out of the heart past us (big enough to see), each with a soft light round it */
    stars: {
      period: 1.8, vary: 0.35, size: [7, 17], near: 0.02, far: 1.25, grow: 3.5, fadeIn: 0.12, fadeOut: 0.9, glow: 2.6, glowAlpha: 0.45,
      art: ["fx_star", "fx_star", "fx_glint"], cold: ["white", "gold3", "cyan1"], warm: ["white", "gold3", "orange2"],
    },
    halo: { size: 520, alpha: 0.6 },
  },

  /** THE WAY IN (seconds from the tap). Beats: tap · to the centre + the key flies · in · press · turn + CLICK · RELEASE
   *  (the leaves open: the blue begins, 1.4 s from the tap) · dive · fly · arrive */
  enter: {
    /** the ceremony door fits the screen whole: its frame no wider than `maxW`, inside the grid margin and the safe
     *  zones (`layout()`), its centre at this share of the free band; it keeps coming closer (×push.k, already counted
     *  in the fit) until the dive; `slack` px of room for the tap's rebound and the shake of the release */
    stage: { y: 0.5, maxW: 460, slack: 4, push: { at: 1.2, k: 1.04, duration: 2.2, ease: "sine.inOut" } },
    /** the home under the door goes dark plum */
    dim: { color: "ink6", alpha: 0.74, duration: 0.45, ease: ease.out },
    /** tap: the whole door gives a touch and springs back, evenly (never squeezed: it is no button) */
    tap: { squash: [0.975, 0.975], rebound: [1.012, 1.012], down: 0.07, up: 0.13, settle: 0.1, downEase: "power2.out", upEase: "back.out(1.2)" },
    /** to the centre */
    travel: { at: 0.03, duration: 0.7, ease: "power3.inOut" },
    /** the key leaves its counter and flies an arc to the keyhole, turning lightly; the counter's own key goes to an outline */
    key: {
      at: 0.25, duration: 0.9, ease: "power2.inOut", bend: { x: -140, y: -150 }, turnFrom: -110, turnTo: 0,
      /** the key picture (nt_key_xl, and its parts on the same canvas): its bow's middle (share of the picture), the
       *  bow's share of its width, the ruby's middle (tools/make-key.py prints them) */
      bow: { x: 0.2594, y: 0.4952, share: 0.5157 },
      ruby: { x: 0.5375, y: 0.5515 },
      /** its light: this many bows wide */
      halo: { k: 2.6, alpha: 0.75, in: 0.12 },
      /** a glint every this many frames (every `litePerFrames` on the weak levels), size, life */
      trail: { perFrames: 2, litePerFrames: 4, size: [8, 16], life: 0.5 },
      /** it goes in: the shaft shortens into the keyhole (to this share), its shadow darkens the hole, the bow takes its place */
      insert: { at: 1.2, duration: 0.22, ease: "power3.in", shrink: 0.12, shade: 0.55 },
      /** the counter's key while its twin is away: this clear */
      counterAlpha: 0.3,
    },
    /** a speck of dust is pulled into the keyhole before the key arrives */
    suck: { at: 0.9, n: 10, from: 110, duration: 0.3, ease: "power2.in", size: [6, 12] },
    /** the pause before the turn: the bow is pressed in a touch */
    press: { at: 1.5, duration: 0.12, to: 0.93, ease: "power2.out" },
    /** the key turns a quarter with a spring, the dial turns the other way and the star opens */
    turn: {
      at: 1.66, duration: 0.34, ease: "back.out(2.4)", bowDeg: 90, ringDeg: -60, starDeg: 0, ringEase: "power3.out",
      /** the bow springs back to its size */
      springBack: { duration: 0.22, ease: "back.out(2)" },
      rubies: { each: 0.12, duration: 0.2, ease: "power2.out", sound: { level: 1.6, higher: 0.07 } },
      runner: { duration: 0.9, ease: "power1.inOut", size: 90 },
      seam: { to: 1, duration: 0.2, ease: ease.in },
      /** the combination: after the click the dial swings back the other way, the star against it (degrees they come to) */
      dial: { at: 2.15, ringTo: 40, starTo: 0, duration: 0.55, ease: "back.inOut(1.6)" },
      /** the last ruby, the crown's, lights with sparks */
      crown: { sparks: 8, power: 0.7 },
    },
    /** THE CHARGE: the lock winds up faster and faster, its light and the seam's swell, the door trembles more and more */
    charge: { at: 2.8, duration: 0.65, ease: "power2.in", ringTo: -380, starTo: 360, seam: 2.6, shake: 1.8, shakes: 18 },
    /** THE CLICK (seconds from the tap): a flash in the lock, a ring, sparks, a tick in the hand; then the dial, the
     *  bolts and the rubies go */
    click: {
      at: 1.82, sound: 0.6,
      ring: { size: 330, from: 0.3, duration: 0.4, ease: "power2.out", alpha: 0.9 },
      sparks: { n: 10, power: 0.8 },
    },
    /** THE MOMENT: the lock bursts into light, the leaves swing open, sparks, the screen shakes */
    release: {
      at: 3.5, hold: 0.04,
      burst: { size: 300, up: 0.065, peak: 1.24, down: 0.22, ease: "expo.out", downEase: "power2.in" },
      lock: { to: 1.24, duration: 0.08, gone: 0.15, ease: "expo.out" },
      /** a crack first: the leaves part a little and hold, the light pours through; then they swing wide, faster and faster */
      leaves: { crack: { to: 0.22, duration: 0.22, ease: "back.out(2.2)", hold: 0.45 }, duration: 0.7, ease: "power2.in", lag: 0.05 },
      flare: { w: 420, h: 34, duration: 0.45, ease: ease.out },
      shafts: { n: 3, deg: [-18, 0, 18], len: 520, w: 120, alpha: 0.32, duration: 0.5, ease: "power2.out" },
      sparks: { gold: 24, cyan: 14, power: 1.1 },
      shake: [[0, 0], [-1.2, 1.6], [1, -1], [-0.6, 0.6], [0.3, -0.2], [0, 0]],
      shakeStep: 0.035,
    },
    /** THE CAMERA through the door (scale ×, of the staged door; it stays upright): as the leaves crack it recoils; as they
     *  swing wide the doorway sucks it in: one pull, slow at first, then faster and faster to the end of the dive. Stars
     *  and glints from all round are sucked into the doorway in waves (`from` px away, each living `life` s) */
    lunge: {
      recoil: { k: 0.82, duration: 0.42, ease: "power2.out" },
      /** the pull, straight from the recoil: `duration` s to this many times the staged door. The zoom is geometric
       *  (each moment the door grows by a share of itself), so we are seen drawn to the doorway all the way, faster and
       *  faster, and whip THROUGH it until its frame passes every edge of the screen. The tunnel's own dive finishes
       *  with the pull, once the unmasked tunnel covers the whole screen. The door stays upright all the way. BEFORE
       *  the doorway (`burst` of the way in, by time, the whole door still on the screen) the screen jolts and stars
       *  burst out of the doorway past us */
      pull: { scale: 12, duration: 1.4, ease: "power2.in", burst: 0.38 },
      cross: { shake: [[0, 0], [-5, 3], [4, -4], [-3, 2], [2, -1], [0, 0]], step: 0.03, stars: 26, from: 30, fan: 0.2, speed: [700, 1500], size: [14, 34], life: 0.32 },
      /** the waves begin with the crack; each next one comes from farther and is bigger (×grow by the last) */
      suck: { waves: 20, every: 0.085, n: 14, from: [220, 520], life: 0.32, size: [12, 26], turn: 0.7, grow: 1.9 },
    },
    /** THE BLUE (shared with the way in without a door): the tunnel dives (rush, swirl, black heart), covers the screen,
     *  flies down to the wheel's heart and opens around the room. Seconds from its own start; through the door it starts
     *  with the camera's pull (`lunge`) and ends with it */
    dive: { duration: 0.8, ease: "power2.in", swirl: 1.3, hole: { at: 0.35, duration: 0.6 } },
    /** the flight down the tunnel (from the end of the dive): one smooth glide, straight to the wheel's heart; the
     *  rush eases from the dive's speed to a cruise, then slows to land; everything wheels slowly round the heart */
    fly: { cruise: 1.7, slow: { duration: 0.8, ease: "power2.out" }, swirl: 0.8, path: "sine.inOut" },
    arrive: {
      /** from the start of the dive */
      after: 2.5, sound: 0.8,
      open: { duration: 0.6, ease: ease.out },
      /** the wheel is a touch small under the tunnel, grows softly to its size and breathes once (never past its
       *  size: it fills the screen's width, a bigger wheel would be cut at the sides). Steps: [scale, seconds] */
      wheel: { from: 0.93, keys: [[1, 0.7], [0.985, 0.35], [1, 0.45]], ease: "sine.inOut" },
      heart: { from: 190, to: 28, duration: 0.5, ease: "power2.in", alpha: 0.7 },
      ui: { delay: 0.35, duration: 0.4 },
      sparks: 10,
    },
  },

  /** THE WAY IN WITHOUT A DOOR (from the deck's summary and the first key): the blue is born at a point, a light flares
   *  there and a round opening grows out of it over the whole screen (as long as the dive); then the same blue */
  through: {
    heart: { size: 300, duration: 0.3, ease: ease.out },
    /** the opening starts at `start` × its size (a mask of no size is no mask: the whole tunnel would show) */
    iris: { at: 0.12, r: 80, start: 0.05 },
    sparks: 14,
    /** the screen under it goes dark as the opening grows (its buttons with it); a rim of light rides the opening's
     *  edge (× the opening: the ring picture's bright line lies at 0.62 of its radius) and fades as it leaves */
    dim: { alpha: 0.9, duration: 0.35, ease: ease.out },
    rim: { k: 1.62, alpha: 0.9 },
  },

  /** THE FIRST KEY (fx/firstKey.ts): the first sale's «В КОМНАТУ». The night comes down over the summary, the key
   *  flies up out of its medal and stands in its light with the room's name; then the door of the way in rises behind
   *  it and the same ceremony plays, a little faster. Seconds from the tap */
  firstKey: {
    /** the night is whole: nothing of the summary shows through (it is taken down under it, `gone` s after the tap) */
    dim: { alpha: 1, duration: 0.3, ease: ease.out, gone: 0.32 },
    /** the key standing: its length (share of the height, at most `max` px and what the width lets in: `fit` of its
     *  length is its width when tilted), tilted this many degrees (bow up), its middle at this share of the height */
    key: {
      len: 0.42, max: 400, fit: 0.74, side: 28, tilt: 82, y: 0.5,
      /** born in the medal this wide, turned this far back; flies up with a spring */
      born: { w: 56, turn: -250, at: 0.05, duration: 0.62, ease: "back.out(1.35)" },
      /** standing, it floats along its length (px, turns a second) and sways (degrees) */
      bob: { amp: 5, rate: 0.55, sway: 2.2 },
      /** before the door comes it steps aside and grows small (so the door rises in the open): to this share of its
       *  length, this far from the screen's middle (shares of the width and of the door's height above the lock),
       *  turned to `turn` degrees; it starts `lead` s before the door */
      aside: { k: 0.42, x: 0.3, up: 0.62, turn: 38, lead: 0.3, duration: 0.46, ease: "power2.inOut" },
      /** the dark under it once it is over the door (× its width, how dark) */
      shade: { k: 1.25, alpha: 0.5, color: "ink6", dy: 0.06 },
    },
    /** its light: a soft glow (× the key's length) and two slow fans of rays behind it, turning against each other
     *  (each: degrees lit, degrees to the next ray, alpha, turns a second) */
    glow: { k: 1.9, tint: "night1", alpha: 0.75, at: 0.12, duration: 0.5, ease: "back.out(1.6)", from: 0.3, breathe: 0.05 },
    rays: {
      k: 1.75, color: "night1", texAlpha: 0.8, at: 0.2, duration: 0.5, ease: ease.out,
      fans: [{ on: 7, period: 36, alpha: 0.3, turn: 0.16 }, { on: 3, period: 22.5, alpha: 0.2, turn: -0.11 }],
    },
    /** stars twinkling in the night round the key: how many, how far out (shares of the key's length), their sizes,
     *  how fast they twinkle (turns a second, each its own), how bright */
    stars: { n: 16, near: 0.45, far: 1.15, size: [7, 18], rate: [0.35, 0.9], alpha: 0.85, at: 0.35, duration: 0.4, out: 0.5 },
    /** the star in the bow glints: a spark on the stone, pulsing and turning */
    gem: { size: 0.17, pulse: 0.25, rate: 1.4, turn: 0.9, alpha: 0.75 },
    /** it lands: sparks, a jolt */
    /** the key comes together as it lands: the shaft slides out from behind the collar (from this share of its length),
     *  the stone drops into its socket (from this size), the ruby pops into the collar */
    parts: {
      stem: { from: 0.1, to: 1, at: 0.4, duration: 0.3, ease: "back.out(2.2)" },
      gem: { from: 2.4, at: 0.62, duration: 0.2, ease: "power3.in", flash: 0.5, flashOut: 0.45 },
      ruby: { at: 0.98, duration: 0.24, ease: "back.out(3.2)", sparks: 5, power: 0.6 },
    },
    hit: { at: 0.82, sparks: 22, power: 1.25, shake: [[0, 0], [-4, 3], [3, -3], [-2, 1], [1, 0], [0, 0]], step: 0.03 },
    /** the room's name: it lands over the key, where the door's top will be (this far above the door's frame and the
     *  key's bow, never nearer the screen's top than `top`), and stays until the leaves open */
    title: { at: 1.0, gap: 30, top: 28, fit: 0.86, from: 1.7, duration: 0.26, ease: "back.out(1.8)", sparks: 10, out: 0.25, sound: 0.5 },
    /** the door: its ceremony starts here and plays this much faster (so only this share of its waves of stars come);
     *  the key's own light goes as it leaves */
    door: { at: 1.9, speed: 1.7, waves: 0.55, lightOut: 0.4 },
    rise: { at: 0, dy: 90, from: 0.84, duration: 0.6, ease: "back.out(1.3)" },
    /** a tap plays the rest this much faster */
    fast: 2.5,
  },

  /** THE WAY BACK (no door): the wheel's heart flares and opens into a round warm tunnel; a moment down it, then
   *  it fades open onto the home */
  back: {
    /** the room lets go: its heart flares, the wheel shrinks back */
    heart: { size: 260, duration: 0.35, ease: ease.out },
    wheel: { to: 0.94, duration: 0.4, ease: "power2.in" },
    ui: { duration: 0.25 },
    sparks: 14,
    /** the round opening grows out of the heart over the whole screen */
    iris: { at: 0.2, r: 100, duration: 0.8, ease: "power2.in" },
    swirl: 0.6,
    fly: { duration: 0.7, ease: "sine.inOut" },
    open: { duration: 0.7, ease: "power2.inOut" },
  },
} as const;
