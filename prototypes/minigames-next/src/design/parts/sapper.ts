// The look of «Сапёр» (scenes/sapper.ts, games/sapper/): nine hats «Шатёр» on their podiums in a gold frame, the wand, the
// somersault, the prize, the nests, the bomb and the win. Sizes in px of the 390 × 844 stage, times in seconds, turns in
// degrees. The drawings themselves and where their layers lie: sapperArt.ts.
import { cta, ease, time, type ColorName } from "../tokens";

/** One step of a motion: when it starts, how long it takes (0: at once), where the values go, the curve. Values are added to
 *  where the thing stands: dx, dy px; deg; sx, sy, k (both) in shares of its size; alpha as it is. Played by `play()` (games/sapper/parts.ts). */
export type Key = readonly [at: number, duration: number, to: Readonly<Partial<Record<"dx" | "dy" | "deg" | "sx" | "sy" | "k" | "alpha" | "roll", number>>>, ease?: string];
export type Track = readonly Key[];

const out = ease.out, sharp = ease.outStrong, into = ease.in, wave = ease.wave;

/** The field's frame: the game's gold panel with dark velvet on its glass and lamps all round it. `panel`: the gold panel is there at all;
 *  `floor`, `beams`: light on the stage's floor and from above (added by the open-stage look). */
const frame: FrameLook = {
  x: 5, y: 108, w: 380, h: 636, border: 36,
  /** the velvet on the panel's glass: this far inside the frame, its corners, its picture at `res` of the size (soft light) */
  velvet: {
    alpha: 1, inset: 16, radius: 18, res: 1, glow: { x: 0.5, y: 0.38, r: 0.62, stops: [[0, "velvet1"], [0.6, "velvet2"], [1, "velvet3"]] },
    dots: { step: 22, r: 1.1, color: "gold3", alpha: 0.16 }, line: { w: 2, color: "violet7", alpha: 0.75 }, shade: { w: 16, color: "ink6", alpha: 0.5 },
  },
  /** the lamps round the frame: how many, how far inside its edge, their light at rest */
  lamps: { n: 46, inset: 10, size: 17, rest: 0.6, color: "gold4" },
};

export interface FrameLook {
  x: number; y: number; w: number; h: number; border: number;
  velvet: {
    alpha: number; inset: number; radius: number; res: number; glow: { x: number; y: number; r: number; stops: readonly (readonly [number, ColorName])[] };
    dots: { step: number; r: number; color: ColorName; alpha: number }; line: { w: number; color: ColorName; alpha: number }; shade: { w: number; color: ColorName; alpha: number };
  };
  lamps: { n: number; inset: number; size: number; rest: number; color: ColorName };
  panel?: boolean;
  /** instead of the panel: a pane of dark glass in a thin gold line (frames.ts plate) */
  glass?: { r: number; fill: ColorName; alpha: number; rim: ColorName; rimAlpha: number; rimW: number };
  floor?: { x: number; y: number; w: number; h: number; color: ColorName; alpha: number };
  beams?: { y: number; w: number; h: number; color: ColorName; alpha: number };
}

/** The room's looks to choose from, `?sapBg=1|2|3` in the demo (0: the gold frame as it was). They differ from it only in the frame: the hats stand where they stood.
 *  1: the same frame, slim, the velvet half see-through; 2: no frame, the hats on an open stage floor under three spotlights, no lamps;
 *  3: a pane of dark glass in a thin gold line across the whole width of the screen, the room shows through it. */
const slim: FrameLook = {
  ...frame, x: 14, y: 116, w: 362, h: 620, border: 14,
  velvet: { ...frame.velvet, alpha: 0.55, inset: 7, radius: 12, line: { ...frame.velvet.line, w: 1 } }, lamps: { ...frame.lamps, n: 36, inset: 5, size: 13 },
};
const stage: FrameLook = {
  ...frame, panel: false, velvet: { ...frame.velvet, alpha: 0 },
  // the two rows of small lamps over and under the hats went (owner 2026-12-24)
  lamps: { ...frame.lamps, n: 0 },
  floor: { x: 195, y: 440, w: 440, h: 620, color: "violet7", alpha: 0.42 },
  beams: { y: 96, w: 118, h: 660, color: "gold7", alpha: 0.12 },
};
const wide: FrameLook = {
  ...frame, x: 2, y: 112, w: 386, h: 628, panel: false, glass: { r: 14, fill: "ink6", alpha: 0.38, rim: "gold4", rimAlpha: 0.95, rimW: 3 },
  lamps: { ...frame.lamps, n: 44, inset: 3, size: 12 },
};

export const sapperLook = {
  stage: { w: 390, h: 844 },
  /** what of the stage is kept on every screen (from the top of the stage over the field to the nests' foot) and the room round it on the screen: under the wallet, over the bottom */
  keep: { top: 56, bottom: 814, under: 54, over: 6, most: 1.35 },
  /** the room's look the owner chose (2026-12-18): `bgs`, 2: the open stage */
  chosen: { bg: 2 },
  /**
   * The first-game lesson (games/sapper/coach.ts; the window and the card are the home tutorial's, design/parts/intro.ts).
   * `first`: seconds after the field's entrance (the hats have landed); `dim`: its darkness, a share of the home tutorial's;
   * `hat`: the hat lit first (its index), its window as its cell less the empty air over the hat (`top`) and more under the
   * podium (`bottom`), stage px, then `pad` screen px round it; `nests`: the pad round the nests' row.
   */
  coach: { first: 0.7, dim: 0.85, hat: { index: 4, top: 28, bottom: 4, pad: 4 }, nests: { pad: 4 } },
  /**
   * The «КАК ИГРАТЬ» window (screens/sheets/sapperRules.ts, owner 2026-12-21): on every entry (before the lesson for a newcomer), and by the
   * «?» for everyone. A line of it is a picture in a box `icon` wide (its height: `iconH`), `gap` to its words,
   * `row` between the lines; `note`: the room above the last small line. The pictures are the field's own drawings in layers:
   * the hat bobs and leans (`hat`), three clappers clap in turn (`claps`: `size`, `step` apart, each at [x in steps, y px, size share], the stick's swing), the bomb
   * rocks and its flame flickers at the fuse's end (`bomb`). `help`: the «?» button (the sheet cross's base, the sign on it) at the
   * wallet's outer end, as tall as its chips (owner 2026-12-21); `sign`: the round's size the «?»'s letter size is made for.
   */
  rules: {
    icon: 64, iconH: 56, gap: 12, row: 14, note: 4,
    hat: { size: 58, bob: 3, deg: 4, period: time.loop5 },
    claps: { size: 28, step: 19, at: [[-1, 5, 0.9], [0, -3, 1.15], [1, 5, 0.9]], lift: 3, swing: 16, period: time.loop3, lag: 0.22 },
    bomb: { size: 44, deg: 6, period: time.loop2, flame: { size: 16, lo: 0.8, hi: 1.15, period: 0.16 } },
    cta: { ...cta.main, top: 6, bottom: -8 },
    /** a screen too low for the window (a phone on its side): the pictures and the gaps shrink by `step`, down to `min`; still too low: no
     *  pictures, if it fits then (screens/sheets/rulesLines.ts) */
    shrink: { min: 0.55, step: 0.05 },
    help: { sign: 36 },
  },
  /** the backdrop (ui/pixi/backdrop.ts) stands still here; its lights at rest and in the dark moments; the room's shade */
  room: { focusY: 0.47, lights: { rest: 0.55, hush: 0.14 }, shade: { hush: 0.62, win: 0.7, window: 0.8 }, shadeIn: 0.4, shadeOut: 0.8, tint: "night5", edge: 1.5, flat: 0.5 },

  /** the price of the next game (ui/pixi/priceTag.ts), over the hats; on a narrow screen, where the arch stands
   *  lower than its place in the stage, `under` the wallet's row (screen px, to the tag's middle) */
  price: { x: 195, y: 84, under: 22 },

  // ---- the field ----
  frame,
  /** the room's looks to choose from (`bgs[n - 1]`) */
  bgs: [slim, stage, wide] as readonly FrameLook[],
  grid: {
    n: 9, cols: 3, x: 27, y: 133, w: 112, h: 197.3,
    /** in a cell: the podium's width and how far its foot is over the cell's, where the hat stands, its shadow, the light from above, the podium's ring of light */
    podium: { w: 100, lift: 4 }, stand: 165,
    shadow: { w: 92, h: 24, alpha: 0.62, color: "ink6" },
    beam: { w: 104, h: 160, y: 86, alpha: 0.2, color: "gold7" },
    ring: { w: 84, h: 28 },
    /** the hat turns in the air round a point this high over its foot */
    turnY: -48,
    /** the finger's place: the whole cell; a hat taken already shakes its head, not oftener than this */
    again: 0.14,
  },
  /** the prize over the hat: its icon, how high over the mouth it stands, the plate with its number (`letters`: how much bigger than a tag's) */
  prize: { size: 60, over: 56, below: 10, plate: { x: 27, y: -30, h: 26, pad: 8, minW: 40, letters: 1.14 } },
  /** the nests under the field: one for every hat a play may open */
  nests: { n: 5, y: 781, step: 66, size: 58, hole: { r: 18, color: "ink6", alpha: 0.82 }, icon: 34, up: 5, ring: 66, plate: { y: 24 } },

  // ---- a hat is picked: it answers the finger at once, the wand flies in and touches it ----
  press: {
    hat: [[0, 0.08, { sx: 1.05, sy: 0.93 }, out], [0.08, 0.3, { sx: 1, sy: 1 }, "back.out(2.4)"]] as Track,
    top: [[0, 0.08, { dy: 2.5 }, out], [0.08, 0.34, { dy: 0 }, "back.out(3.2)"]] as Track,
    ruby: [[0, 0.1, { dy: 1.5 }, out], [0.1, 0.36, { dy: 0 }, "back.out(3)"]] as Track,
  },
  wand: {
    /** where it touches the hat (from its foot; mirrored for the right column), its turn there, where it comes from */
    touch: { x: 33, y: -68 }, deg: -172, from: { x: 60, y: -70, deg: -95 },
    /** the touch comes this long after the tap */
    contact: 0.47,
    fly: [[0, 0.3, { dx: 6, deg: -150 }, out], [0.3, 0.1, { dx: 2, dy: -26, deg: -192 }, "power1.out"], [0.4, 0.07, { dx: 0, dy: 0, deg: -172 }, ease.inStrong], [0.47, 0.16, { dx: 12, dy: -14, deg: -158 }, out], [0.54, 0.16, { dx: 30, dy: -40, deg: -150, alpha: 0 }, "power1.in"]] as Track,
    rise: [[0, 0.3, { dy: -18 }, "power3.inOut"], [0, 0.09, { alpha: 1 }, "power1.out"]] as Track,
    tip: [[0.3, 0.1, { deg: -5 }, "power1.out"], [0.4, 0.07, { deg: 0 }, ease.inStrong], [0.47, 0.04, { deg: 7 }, out], [0.51, 0.2, { deg: 0 }, ease.spring]] as Track,
    glow: { size: 46, track: [[0, 0, { alpha: 0, k: 0.6 }], [0.3, 0.12, { alpha: 0.7, k: 1 }, "power1.out"], [0.46, 0.05, { alpha: 1, k: 1.9 }, out], [0.51, 0.22, { alpha: 0, k: 1.1 }, "power1.in"]] as Track },
    glint: { size: 34, track: [[0, 0, { alpha: 0, k: 0.4, deg: 0 }], [0.44, 0.09, { alpha: 1, k: 1.5, deg: 50 }, out], [0.53, 0.2, { alpha: 0, k: 0.5, deg: 90 }, "power1.in"]] as Track },
    trail: { n: 5, from: 0.4, time: 0.07, bow: 10 },
    touched: [[0, 0.03, { sx: 1.03, sy: 0.95 }, out], [0.03, 0.22, { sx: 1, sy: 1 }, "back.out(2.4)"]] as Track,
  },
  /** the answer is still on its way: the touched hat trembles */
  tremble: { deg: 1.4, period: 0.09, rest: 0.25 },
  /** a tap the hat cannot take (the game is busy with another one) and the jolt of the neighbours of a landing */
  nudge: { light: [[0, 0.07, { dy: -2.2, sx: 1.015, sy: 0.99 }, out], [0.07, 0.2, { dy: 0, sx: 1, sy: 1 }, ease.bounce]] as Track, heavy: [[0, 0.07, { dy: -3, sx: 1.015, sy: 0.99 }, out], [0.07, 0.2, { dy: 0, sx: 1, sy: 1 }, ease.bounce]] as Track, lag: 0.015 },

  // ---- the somersault ----
  flip: {
    /** from the touch to the crouch; while a pair waits for its third the light holds its breath this much longer */
    after: 0.03, hold: 0.5,
    /** `crouch`, `up`, `down`: how long; `high` px; the squash of the crouch and of the landing; the sway in the air; the dust */
    light: { crouch: 0.13, up: 0.3, down: 0.34, high: 62, squat: { sx: 1.11, sy: 0.8 }, land: { sx: 1.16, sy: 0.8 }, sway: [-9, 6, -4], dust: 8, dustK: 1, hop: 0 },
    heavy: { crouch: 0.18, up: 0.34, down: 0.5, high: 46, squat: { sx: 1.15, sy: 0.74 }, land: { sx: 1.22, sy: 0.74 }, sway: [-7, 5, -3], dust: 12, dustK: 1.35, hop: 5 },
    /** the crouch of the parts: each sinks by this, the flags turn this way and that */
    sink: { top: { dy: 4.5, lag: 0 }, band: { dy: 2.2, lag: 0.03 }, ruby: { dy: 3, lag: 0.04 }, trim: { dy: 2, lag: 0.04 } }, flagSink: { deg: 8, dy: 1.5, lag: 0.02, step: 0.01 },
    /** the push off: the parts are left behind, the flags stream */
    push: { top: { dy: -5, time: 0.08 }, band: { dy: -3, time: 0.09 }, ruby: { dy: -5.5, time: 0.1 }, trim: { dy: -3.5, time: 0.1 } }, flagPush: { deg: 24, more: 4, dy: -3, step: 0.01, time: 0.07 },
    stretch: { sx: 0.93, sy: 1.13, time: 0.07 }, glide: { sx: 1, sy: 1.04 }, fall: { sx: 0.93, sy: 1.1, time: 0.14 },
    settle: [[0.1, 0.1, { sx: 0.97, sy: 1.05 }, out], [0.2, 0.16, { sx: 1, sy: 1 }, wave]] as Track, landTime: 0.06,
    hop: { at: 0.2, up: 0.08, down: 0.14 },
    podium: { squat: 0.96, push: 1.02, land: { sx: 1.02, sy: 0.93 }, landTime: 0.05, back: 0.28 },
    shadow: { squat: 1.1, high: { sx: 0.58, alpha: 0.4 }, down: { sx: 1.15, alpha: 0.9 } },
    /** the hat has turned over by this share of the flight; the turn starts and ends slower than its middle (0: even, under 1) */
    turn: { share: 0.82, slow: 0.5 },
    /** the sway's steps in the flight */
    swayAt: { first: 0.5, second: 0.4, third: 0.22, still: 0.06 },
    smear: { w: 52, h: 150, y: -55, alpha: 0.4, color: "gold4" },
    /** the light parts of the overturned hat catch up: flags, stones and ribbons swing down with it and spring after the landing */
    catch: { flag: { from: 34, to: -22, time: 0.8, ease: "elastic.out(1,.3)" }, ruby: { from: -8, to: 5, ease: "back.out(3)" }, band: { from: -5, to: 3.5, ease: "back.out(2.4)" }, trim: { from: -6, to: 4, ease: "back.out(2.4)" }, trimTop: { from: -4, to: 3, ease: "back.out(2.4)" }, time: 0.55 },
    crown: [[0, 0.06, { sy: 0.97 }, out], [0.06, 0.25, { sy: 1 }, "back.out(3)"]] as Track,
    ring: [[0, 0, { alpha: 0.9, k: 0.7 }], [0, 0.38, { alpha: 0, k: 1.45 }, out]] as Track,
    /** stars thrown off at these views of the somersault */
    stars: { at: [0.23, 0.41, 0.59], n: 4 },
  },
  /** the pair waits for its third: all but the picked hat go dim, its light widens, the nests breathe */
  hush: {
    others: 0.55, down: 0.3, until: 0.62, up: 0.4, beam: { sx: 1.6, sy: 1.25 }, beats: [0, 0.3], nest: { k: 1.12, in: 0.14, out: 0.16, lag: 0.05, alpha: 0.55 },
    ring: [[0, 0, { alpha: 0.8, k: 0.8 }], [0, 0.32, { alpha: 0, k: 1.35 }, out]] as Track,
  },

  // ---- the prize ----
  rise: {
    /** light from the depth of the hat */
    glow: { w: 88, h: 32, track: [[0.04, 0, { alpha: 0, k: 0.5 }], [0.04, 0.16, { alpha: 0.95, k: 1.2 }, out], [0.5, 0.5, { alpha: 0.3 }, wave]] as Track },
    rays: { w: 80, h: 92, color: "gold4", track: [[0.07, 0, { alpha: 0, sy: 0.2 }], [0.07, 0.24, { alpha: 0.75, sy: 1 }, out], [0.4, 0.6, { alpha: 0.2 }, wave]] as Track },
    /** out of the mouth, over its place and down to it */
    out: { at: 0.14, from: { k: 0.42, deg: -12 }, show: 0.06, over: 17, k: 1.14, deg: 7, time: 0.3, settle: 0.28 },
    plate: [[0.6, 0, { alpha: 1, sx: 0.2 }], [0.6, 0.24, { sx: 1 }, "back.out(1.8)"]] as Track,
    sparks: { at: 0.17, n: 8 },
  },
  /**
   * The prize comes to the player (games/sapper/show.ts), seconds from the hat's landing. `make`: its motion is put together; `at`: it leaves its place over the hat;
   * `come`: it grows on its way into the middle (`center`: the place and the size there, `over`: past it and back); `hit`: its
   * moment, the burst of light behind it and its own motion (`figure`); it stands there `hold` more (the first of a kind, the
   * second, the third: the more they mean, the longer), its plate under it (`foot`: how far from its middle, how big); `wind`: a breath up; `dive`: down into its nest, where it is as big as
   * the nest shows it. `stand`: where they stand for one, two and three of a kind, the new one last (x, y, size); `rise`: the ones from the
   * nests come up, `before` the moment they are there; `touch`: two of them close in by `by` and touch. The next hat may be picked when it leaves the middle; `hurry`: a tap made before that plays the rest faster.
   */
  show: {
    make: 0.25, at: 0.6, center: { x: 195, y: 408, k: 3 }, foot: { y: 33, k: 0.8 }, shade: 0.7, shadeIn: 0.55, shadeOut: 0.6, hurry: 1.7,
    come: { time: 0.62, up: 0.24, lift: 14, over: 1.07, settle: 0.18, lean: 9, motes: 9 },
    hit: 1.36, hold: [0.95, 1.15, 0], stars: [20, 32, 44], out: 0.3,
    stand: [
      [{ x: 195, y: 408, k: 3 }],
      [{ x: 121, y: 408, k: 2.3 }, { x: 269, y: 408, k: 2.3 }],
      [{ x: 99, y: 478, k: 2 }, { x: 291, y: 478, k: 2 }, { x: 195, y: 330, k: 2.4 }],
    ],
    rise: { step: 0.07, before: 0.14, lean: 12, motes: 7 },
    touch: { in: 0.14, by: 20, deg: 9, out: 0.6, ease: "elastic.out(1,.5)" },
    /** while it stands there it still comes nearer, slowly: never a stopped picture */
    near: { at: 0.05, k: 1.07 },
    core: { size: 340, color: "gold6", before: 0.06, end: 0.5, track: [[0, 0, { alpha: 0, k: 0.3 }], [0, 0.12, { alpha: 1, k: 1.15 }, out], [0.12, 0.3, { alpha: 0.7, k: 1 }, wave]] as Track },
    /** two fans of light turning against each other */
    fans: {
      on: 9, period: 24, tex: 256, end: 0.45, list: [{ size: 470, color: "gold5", turn: 34 }, { size: 370, color: "night1", turn: -46 }],
      track: [[0, 0, { alpha: 0, k: 0.25 }], [0, 0.26, { alpha: 0.85, k: 1 }, "back.out(1.6)"]] as Track,
    },
    rings: { size: 175, step: 0.07, track: [[0, 0, { alpha: 1, k: 0.5 }], [0, 0.4, { alpha: 0, k: 2.1 }, out]] as Track },
    /** the hit: the prize gives and springs back, its plate jumps */
    punch: [[0, 0.09, { sx: 1.08, sy: 0.93 }, out], [0.09, 0.55, { sx: 1, sy: 1 }, ease.spring]] as Track,
    plate: [[0.04, 0.12, { k: 0.98 }, out], [0.16, 0.4, { k: 0.8 }, "back.out(1.8)"]] as Track,
    wind: { time: 0.22, lift: 14, k: 1.1, deg: 4 }, dive: { time: 0.56, deg: 14, motes: 9 },
  },
  /** the prizes' own motions, from the moment they leave the hat (games/sapper/figure.ts); each ends as its flat icon */
  figure: {
    /** the clapper opens wide and claps: at these moments */
    clap: {
      wide: [[0, 0.3, { deg: -34 }, out]] as Track, at: [0.56, 1.22],
      stick: [[-0.16, 0.12, { deg: -46 }, out], [0, 0.04, { deg: 19 }, "power4.in"], [0.075, 0.07, { deg: -15 }, out], [0.145, 0.4, { deg: 0 }, "elastic.out(1,.35)"]] as Track,
      body: [[0, 0.04, { sx: 1.03, sy: 0.92 }, out], [0.075, 0.3, { sx: 1, sy: 1 }, "back.out(3)"]] as Track,
      flash: { size: 44, at: 0.03, track: [[0, 0, { alpha: 0.4, k: 0.4, deg: 0 }], [0, 0.07, { alpha: 1, k: 1.1, deg: 30 }, out], [0.07, 0.13, { alpha: 0, k: 0.5, deg: 60 }, "power1.in"]] as Track },
    },
    /** three of them open like a fan, then clap one after another in the middle of the screen */
    fan: { from: { deg: 0.12, x: 0.1, y: 0.1 }, open: 0.46, ease: "back.out(1.5)", wide: [[0, 0.3, { deg: -14 }, out]] as Track, at: [1.22, 1.4, 1.31] },
    /** the ticket spins round, its arrow with it, and once more in the middle of the screen */
    ticket: {
      spin: [[0.02, 0, { roll: 0 }], [0.02, 0.9, { roll: 720 }, sharp], [1.16, 0.75, { roll: 1080 }, out]] as Track, arrow: [[0.02, 0.9, { deg: -1080 }, sharp], [1.16, 0.75, { deg: -1440 }, out]] as Track,
      size: [[0.02, 0, { k: 0.92 }], [0.02, 0.4, { k: 1.06 }, wave], [0.42, 0.5, { k: 1 }, ease.inOut]] as Track,
    },
    /** the tag swings on its cord, is kicked once more in the middle of the screen and comes to rest; the cord goes */
    tag: {
      swing: [[0, 0.04, { deg: 28 }, out], [0.04, 0.2, { deg: 28 }], [0.24, 0.24, { deg: -19 }, wave], [0.48, 0.24, { deg: 12 }, wave], [0.72, 0.24, { deg: -7 }, wave], [0.96, 0.24, { deg: 4 }, wave], [1.2, 0.16, { deg: 10 }, out], [1.36, 0.26, { deg: -7 }, wave], [1.62, 0.24, { deg: 3.5 }, wave], [1.86, 0.22, { deg: 0 }, wave]] as Track,
      number: [[0.24, 0.24, { deg: 4.2 }, wave], [0.48, 0.24, { deg: -2.6 }, wave], [0.72, 0.24, { deg: 1.5 }, wave], [0.96, 0.24, { deg: -1 }, wave], [1.2, 0.16, { deg: -4 }, out], [1.36, 0.26, { deg: 2.4 }, wave], [1.62, 0.4, { deg: 0 }, wave]] as Track,
      cord: [[0.46, 0.3, { alpha: 0 }, into]] as Track,
    },
    /** once more, short: when prizes of a kind meet and when the three jump (the clapper claps) */
    beat: { ticket: [[0, 0, { roll: 0 }], [0, 0.6, { roll: 360 }, out]] as Track, tag: [[0, 0.12, { deg: 9 }, out], [0.12, 0.22, { deg: -6 }, wave], [0.34, 0.22, { deg: 0 }, wave]] as Track },
    glint: { size: 22, x: { ticket: -8, tag: 6, flat: -8 }, y: { ticket: -12, tag: -4, flat: -10 }, at: { ticket: [0.9, 1.75], tag: [0.5, 1.3, 1.75], flat: [0.45, 1.24, 1.6] }, track: [[0, 0, { alpha: 0, k: 0.3, deg: 0 }], [0, 0.14, { alpha: 1, k: 1.1, deg: 40 }, out], [0.14, 0.2, { alpha: 0, k: 0.3, deg: 90 }, "power1.in"]] as Track },
  },
  /** the smoke of a bomb flies to its nest: up by `lift`, then down into it; `land`: a prize comes down into its nest */
  toNest: { time: 0.55, up: 0.2, down: 0.35, lift: 48, k: 0.62, deg: 22, trail: 4, pop: [[0, 0, { k: 0.1, deg: -18, alpha: 1 }], [0, 0.34, { k: 1, deg: 0 }, "back.out(2.6)"]] as Track, land: [[0, 0, { alpha: 1, sx: 1.32, sy: 0.7 }], [0, 0.32, { sx: 1, sy: 1 }, "back.out(3)"]] as Track, ring: [[0, 0, { alpha: 1 }], [0, 0.45, { alpha: 0 }, out]] as Track, nest: [[0, 0.1, { k: 1.18 }, out], [0.1, 0.3, { k: 1 }, "back.out(3)"]] as Track, sparks: 5 },
  /** two of a kind: their nests call to each other, some closed hats hop; the room stays lit (its dim went with the words over it) */
  pair: {
    beats: [[0, 0], [0.15, 1], [0.5, 0], [0.65, 1]], nest: [[0, 0.12, { k: 1.16 }, out], [0.12, 0.2, { k: 1 }, wave]] as Track, ring: [[0, 0, { alpha: 0.9 }], [0, 0.34, { alpha: 0 }, out]] as Track,
    hats: 3, hatAt: 0.35, hatStep: 0.3, hat: [[0, 0.12, { dy: -6, sx: 0.98, sy: 1.04 }, out], [0.12, 0.3, { dy: 0, sx: 1, sy: 1 }, ease.bounce]] as Track,
  },

  // ---- three of a kind ----
  win: {
    /** the lamps run round the frame twice */
    lamps: { step: 0.02, k: 1.7, in: 0.09, out: 0.25, again: 0.9, againStep: 0.016, rest: 0.75 },
    hats: { at: 0.42, step: 0.17, track: [[0, 0.15, { dy: -24, sx: 0.96, sy: 1.07 }, out], [0.15, 0.22, { dy: 0, sx: 1, sy: 1 }, into], [0.37, 0.05, { sx: 1.1, sy: 0.9 }, out], [0.42, 0.18, { sx: 1, sy: 1 }, "back.out(3)"]] as Track, land: 0.37 },
    confetti: 46,
    /** the three in the middle jump one after another with their hats; at `beatAt` of a jump its picture plays */
    jump: [[0, 0.14, { dy: -9, sx: 0.96, sy: 1.06 }, out], [0.14, 0.16, { dy: 0, sx: 1.08, sy: 0.92 }, into], [0.3, 0.3, { sx: 1, sy: 1 }, "back.out(2.6)"]] as Track, beatAt: 0.12, jumpStars: 7,
    /** then they whirl (`turn` degrees, a little wider first: `wide`) into one at (x, y), `k` big, which the win window takes over; it starts `first` after their places are read */
    meet: { x: 195, y: 408, at: 1.25, first: 0.02, time: 0.8, ease: "power2.in", turn: 420, wide: 0.5, lean: 16, k: 1.5, plate: 0.2, flash: 0.12, core: 1.3 }, sparks: 30,
    /** the window's prize starts at this size (its own scale) */
    heroK: 0.9,
  },

  /** how high and loud the same sounds are at their moments: the bomb's hat lands lower, the fuse beats higher and higher, the music
   *  steps back `hush` s before the hold (`waited` s before a waited third is seen), every next one of a kind is shown a little higher and louder, the three jump each higher;
   *  `next`, `nest`: every prize found is higher than the one before; `whirl`: ticks so many seconds `before` the three are one; the hat
   *  sneezes after the blast (a loss is a joke, not a fright: it is quieter than a win) */
  sound: {
    heavy: 0.8, wand: 0.7, fuse: { level: 3.2, rate: 0.7, higher: 0.09 }, hush: 0.5, waited: 0.8, blast: 0.75, sneeze: { level: 0.5, rate: 1.3 },
    reveal: { level: [0.75, 0.88, 1], higher: 0.07, next: 0.04 }, nest: 0.06, jump: 0.12,
    whirl: { before: [0.75, 0.5, 0.3, 0.15, 0.05], level: 2.5, rate: 1.1, higher: 0.1 },
  },

  // ---- the bomb ----
  bomb: {
    /** the touched hat shakes harder and harder, its foot glows hot, smoke comes from under the brim; then the heavy somersault */
    shake: { n: 12, step: 0.04, deg: 1.2, more: 0.22, dx: 0.5, at: 0.04 }, wait: 0.48,
    heat: { w: 112, h: 40, color: "orange4", alpha: 0.65, in: 0.5, out: 0.5 },
    smoke: { n: 7, step: 0.07, at: 0.06, x: 34, jitter: 12, y: -16 },
    /** out of the mouth, down in front of the hat, two bounces, a whole turn */
    out: { at: 0.16, from: 0.4, over: 60, up: 0.24, fall: 0.3, rest: -4, turn: 0.9, bounces: [[0.54, 0.12, { dy: -14 }, out], [0.66, 0.11, { dy: 0 }, into], [0.77, 0.07, { dy: -5 }, out], [0.84, 0.07, { dy: 0 }, into]] as Track, squash: [[0.54, 0.04, { sx: 1.1, sy: 0.9 }, out], [0.58, 0.2, { sx: 1, sy: 1 }, "back.out(3)"]] as Track, front: 0.2 },
    /** the fuse burns from its tip to its root; the flame flickers, the bomb swells with each beat */
    fuse: { at: 0.22, time: 1.25, flicker: 0.07, tall: 1.2, low: 0.8, linkOut: 0.3, beat: 0.3, beatK: 0.03, sparks: 9, sparksEach: 3 },
    hush: { time: 0.38, swell: 1.08, lamps: 0.2 },
    blast: {
      /** the drawn frames of the fire change at these moments (one more than the frames: the last one is their end), its turn */
      fire: { at: [0, 0.025, 0.05, 0.08, 0.11, 0.15, 0.2, 0.26, 0.34, 0.43, 0.53, 0.65, 0.78], deg: 6 },
      dy: -8, flash: { size: 620, alpha: 0.34, time: 0.09 },
      rings: [{ size: 150, from: 0.2, k: 1.7, time: 0.42, at: 0.02 }, { size: 150, from: 0.3, k: 2.1, time: 0.5, at: 0.1 }],
      shake: { step: 0.06, at: [[-9, 4], [8, -5], [-6, 5], [5, -3], [-3, 2], [2, -2], [-1, 1], [0, 0]] },
      sparks: 22, ribbons: { n: 16, vMin: 90, vMax: 230, lift: -90, g: 420, sizeMin: 14, sizeMax: 22, life: 0.95 },
      warm: { size: 130, color: "orange4", alpha: 0.7, time: 0.32 },
      /** the cloud: [size, rise, drift, life, delay, growth] */
      cloud: [[58, -80, -52, 1.1, 0, 2.2], [74, -110, 48, 1.35, 0.03, 2.4], [52, -60, -90, 1, 0.05, 2], [68, -96, 88, 1.3, 0.08, 2.3], [80, -140, 4, 1.5, 0.12, 2.6], [62, -70, -24, 1.2, 0.18, 2.1]],
      /** the hat after it: sooty, its flags bent, a jolt */
      soot: [[0, 0.25, { alpha: 1 }, out]] as Track, bent: [[[0, 0, { alpha: 1, deg: -40, sy: 0.75 }], [0, 0.7, { deg: 26, sy: 1.05 }, "elastic.out(1,.4)"]], [[0, 0, { alpha: 1, deg: 40, sy: 0.75 }], [0, 0.7, { deg: -26, sy: 1.05 }, "elastic.out(1,.4)"]]] as readonly Track[], jolt: [[0, 0.1, { deg: 9, dx: 3 }, sharp], [0.1, 0.5, { deg: 3, dx: 0 }, "elastic.out(1,.4)"]] as Track, jump: [[0, 0.1, { dy: -9 }, out], [0.1, 0.3, { dy: 0 }, ease.bounce]] as Track,
      /** the light comes back; then the hat sneezes a last puff and sags */
      lightBack: 0.5, sneezeAt: 1, sneeze: [[0, 0.16, { sx: 1.03, sy: 0.96 }, out], [0.16, 0.08, { sx: 0.98, sy: 1.04, dy: -4 }, out], [0.24, 0.3, { sx: 1.02, sy: 0.95, dy: 2 }, ease.inOut]] as Track, sneezePuff: 0.17,
      nestAt: 0.5,
      /** the window «не повезло» comes */
      end: 1.75,
    },
  },

  // ---- between games and at rest ----
  /** the opened hats turn back and the nests empty for a new game */
  fresh: { hat: [[0, 0.12, { sx: 1.06, sy: 0.7 }, into], [0.12, 0.34, { sx: 1, sy: 1 }, "back.out(2.2)"]] as Track, swapAt: 0.12, step: 0.05, nest: [[0, 0.18, { k: 0.2, alpha: 0 }, into]] as Track },
  /** the field comes up with the scene: rows one after another */
  enter: { drop: -22, step: 0.035, hat: [[0, 0.42, { dy: 0, alpha: 1 }, "back.out(1.6)"]] as Track },
  /** at rest (what the field does by itself: sapperLife.ts) */
  idle: {
    /** the screen is drawn again for this long after anything moved or was touched */
    awake: 0.8,
  },
  /** sparks and dust of the field, smaller than the wheel's (fx/particles.ts `fly`) */
  fx: {
    stars: { arts: ["fx_star", "fx_glint"], vMin: 50, vMax: 130, sizeMin: 8, sizeMax: 16, lifeMin: 0.45, lifeMax: 0.8, fade: 3, g: 60, drag: 1.5 },
    up: { arts: ["fx_star", "fx_glint"], vMin: 60, vMax: 150, sizeMin: 7, sizeMax: 15, lifeMin: 0.5, lifeMax: 0.95, fade: 3, g: 120, drag: 1, aMin: -2.7, aMax: -0.44 },
    big: { arts: ["fx_star", "fx_glint"], vMin: 120, vMax: 330, sizeMin: 9, sizeMax: 18, lifeMin: 0.5, lifeMax: 1, fade: 2.5, g: 120, drag: 1.8 },
    show: { arts: ["fx_star", "fx_glint"], vMin: 150, vMax: 420, sizeMin: 10, sizeMax: 22, lifeMin: 0.4, lifeMax: 0.8, fade: 3.5, g: 160, drag: 2.2 },
    trail: { arts: ["fx_glint"], vMin: 4, vMax: 14, sizeMin: 8, sizeMax: 13, lifeMin: 0.25, lifeMax: 0.4, fade: 4, g: 30, drag: 1 },
    dust: { x: 32, jitter: 12, v: 60, vy: -14, w: 22, life: 0.5, grow: 1.6, alpha: 0.6, tint: "gold4" },
    puff: { alpha: 0.85, rise: -36, size: 34, life: 0.95, grow: 1.1, drift: 10, jitter: 8 },
    /** after the blast: sparks and drops of fire, ribbons of paper */
    hot: { arts: ["sp_spark1", "sp_spark2", "sp_spark3", "sp_spark4"], vMin: 120, vMax: 330, sizeMin: 9, sizeMax: 18, lifeMin: 0.5, lifeMax: 1, fade: 2.5, g: 160, drag: 1.8 },
    ribbons: ["sp_ribbon1", "sp_ribbon2", "sp_ribbon3", "sp_ribbon4"],
  },
} as const;
