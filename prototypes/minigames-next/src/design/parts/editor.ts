// The owner's editor (screens/editor.ts, a Pixi screen opened from the profile's gear): its grid, its parts and their motion, and the
// few numbers of the CSS that the tools of «🎞 Пробники» still use. Colours, spaces and radii are the design system's (design/tokens.ts).
import { radius, space } from "../tokens";

export const editorLook = {
  /** the demo server answers after this long */
  demoMs: 200,
  /** THE PIXI EDITOR (screens/editor.ts, owner 2026-12-18: «под стиль мини-апа, сжато, минималистично»). One setting is one short
   *  line: its name, a «?» that opens a hint under it, a small box with the value. Everything stands in the screen's column. */
  px: {
    /** ONE GRID for the whole editor (the game's own: step 4, rhythm 8; design/tokens.ts `space`): every card and box keeps
     *  `pad` inside, pieces of one group stand `gap` apart, groups `group` apart. Three lines run down the page: the start of
     *  every name (`pad` from a card's side), the column of «?» and arrows at the other side, the values' boxes before it. */
    pad: space[3], gap: space[2], group: space[4],
    /** the tabs' two strips and the page under them, from the column's top */
    tabsY: 104, bodyY: 200, bottomPad: space[8],
    /** a strip of choices (the tabs, a prize's kind): a dark capsule, the chosen one on the violet glass. The choices are of one
     *  width while every word keeps `wordPad` from its sides; on a narrow strip each is as wide as its word needs */
    seg: { h: 36, kindH: 32, pad: space[1], wordPad: space[1], plate: { fill: "ink6", alpha: 0.8, rim: "gold5", rimAlpha: 0.4, rimW: 1 } },
    /** a card: the wheel's numbers, a prize's line (its rim lights up when open), what opens under it */
    card: { r: radius.lg, fill: "violet16", alpha: 0.88, rim: "gold5", rimAlpha: 0.5, rimW: 1.5 },
    cardOn: { r: radius.lg, fill: "violet16", alpha: 0.95, rim: "gold5", rimAlpha: 1, rimW: 1.5 },
    /** the wheel's numbers: the card's name with its «?», three numbers in thirds with one line under each, then rows «what: how much» */
    sums: { headH: 24, numH: 24, capH: 16, capGap: space[1] },
    /** a line «what: how much», and a paragraph (`pad` above and under it) */
    info: { h: 24, pad: space[1] },
    /** the name of a group: a line `h` tall, starting on the names' line */
    title: { h: 24 },
    /** a prize's line: the picture, what it gives (with its name or a warning under it), its chance, the arrow in the «?» column */
    prize: { h: 48, press: 0.98, icon: 28, pairUp: 8, pairDown: 10, pctW: 56, offAlpha: 0.55 },
    /** what opens under a prize's line: a box as wide as the line, `top` under it */
    body: { top: space[1], plate: { r: radius.lg, fill: "ink6", alpha: 0.85, rim: "gold5", rimAlpha: 0.3, rimW: 1 } },
    /** a setting: its name, then at the end of the line the note (a chance), the value's box and the «?»; a name longer than
     *  its room (a narrow screen) goes onto two lines, and the row grows to keep `gap` around them */
    row: { h: 40 },
    /** the «?»: a small round plate; lit while its hint is open */
    help: {
      size: 24,
      off: { fill: "violet16", alpha: 0.7, rim: "gold5", rimAlpha: 0.6, rimW: 1.5 },
      on: { fill: "violet9", alpha: 1, rim: "gold5", rimAlpha: 1, rimW: 1.5 },
    },
    /** a hint: «Что / Зачем / Пример» in a column of words set apart, the text beside it; `bottom` under it */
    hint: { headW: 64, lineGap: space[1], bottom: space[2], plate: { r: radius.md, fill: "ink5", alpha: 0.85, rim: "gold5", rimAlpha: 0.35, rimW: 1 } },
    /** a value's box: a number in gold, or a name in plain letters in the wide one */
    value: { w: 64, mid: 96, wide: 160, h: 32, pad: space[2], plate: { r: radius.sm, fill: "ink6", alpha: 0.6, rim: "gold5", rimAlpha: 0.75, rimW: 1.5 } },
    /** a switch: the track and its knob; green when on */
    toggle: {
      w: 48, h: 28, knob: 20,
      on: { fill: "green8", alpha: 1, rim: "gold5", rimAlpha: 0.75, rimW: 1.5 },
      off: { fill: "ink6", alpha: 0.6, rim: "gold5", rimAlpha: 0.75, rimW: 1.5 },
      knobOn: { fill: "white", alpha: 1 }, knobOff: { fill: "violet4", alpha: 1 },
    },
    /** the secret room's sectors, a table: the number, the stars' and the weight's boxes (`gap` apart, from `x`), the chance, the cross */
    sector: { x: 32, headH: 24 },
    /** «БАРАБАНЫ»: two columns `col` wide at the end of a line, for the free and the bought ticket, their names over them. A prize takes two
     *  lines: what it gives and its row of pictures; a box with the chance and «1 из N» under it. `fig`: a line of what a ticket gives;
     *  `over`: the mark under a number past its limit. `spin`: a made spin, two lines too */
    reels: {
      col: 72, headH: 24, rowH: 60, nameY: 18, lineY: 38, boxY: 18, oddsY: 44,
      fig: 32, over: { w: 72, h: 24 }, spin: { h: 44, topY: 14, lowY: 32 }, waitMs: 300,
    },
    /** the list of screens: a state is a plate with its name (`on`: the one opened last), a day of «ДНИ ПОДРЯД» a tile (its number,
     *  the gift, the gift's name), up to `perRow` a line, none narrower than `minW` */
    shots: {
      plate: { r: radius.md, fill: "violet9", alpha: 0.9, rim: "gold5", rimAlpha: 0.5, rimW: 1 },
      on: { r: radius.md, fill: "violet6", alpha: 1, rim: "gold5", rimAlpha: 1, rimW: 1.5 },
      day: { perRow: 4, minW: 64, h: 96, pad: space[1], numY: 16, picY: 42, pic: 28, nameY: 74 },
    },
    /** the crown that brings the list back: a capsule `shown` out of the screen's left edge, `at` of the free height from the top;
     *  a game under way is looked at `tries` times, `stepMs` apart, before it is asked to wait; the way into another scene (the first
     *  key's is a scene of its own) is waited out, `most` looks at most */
    crown: { w: 64, h: 40, shown: 36, sign: 24, signX: 16, at: 0.3, tries: 40, most: 250, stepMs: 120 },
    /** a switch or a state that waits for the server says so after this long, ms */
    slowMs: 1000,
    /** a step of a newbie's scenario: its three choices are a strip this wide, before the «?» column */
    step: { w: 192 },
    /** the round up / down buttons and «УБРАТЬ» of a prize (a line `h` tall), «+ ПРИЗ» under the list */
    act: { size: 32, h: 48, offAlpha: 0.35, rmH: 36, addH: 40, addMinW: 160 },
    /** small signs drawn by the canvas (smooth lines): shares of the box, one or more strokes each */
    glyph: {
      size: 16, line: 2.5, color: "gold5",
      shape: {
        open: [[[0.2, 0.36], [0.5, 0.66], [0.8, 0.36]]],
        shut: [[[0.2, 0.64], [0.5, 0.34], [0.8, 0.64]]],
        up: [[[0.5, 0.84], [0.5, 0.18]], [[0.22, 0.46], [0.5, 0.18], [0.78, 0.46]]],
        down: [[[0.5, 0.16], [0.5, 0.82]], [[0.22, 0.54], [0.5, 0.82], [0.78, 0.54]]],
        erase: [[[0.84, 0.5], [0.16, 0.5]], [[0.44, 0.22], [0.16, 0.5], [0.44, 0.78]]],
        cross: [[[0.24, 0.24], [0.76, 0.76]], [[0.76, 0.24], [0.24, 0.76]]],
        plus: [[[0.5, 0.18], [0.5, 0.82]], [[0.18, 0.5], [0.82, 0.5]]],
      },
    },
    /** the refusal of the server under what was changed: the sheets' red plaque */
    err: { padY: space[2] },
    /** saving: the page is dimmed and takes no taps */
    busyAlpha: 0.6,
    /** what opens comes from `dy` above, fading in */
    open: { dy: -8 },
    /** the «only for the owner» card and the «loading» line */
    lock: { h: 120, titleY: 44, textY: 80 },
    loadingY: 40,
    /** the number sheet: the value on a plate, its range under it, the keys in three columns, «ГОТОВО» under them. What is told while the
     *  value is typed stands in the range's place: `liveH` in all, its line's middle and its word's top from there. `low`: where such a
     *  sheet would stand taller than the screen everything is closer, the word's letters are the smallest there are, and the keys as high
     *  as there is room for, not under `keyMin` */
    keys: {
      show: { w: 176, h: 48, plate: { r: radius.md, fill: "ink6", alpha: 0.6, rim: "gold5", rimAlpha: 0.75, rimW: 1.5 } },
      noteH: 16, keyH: 48, bottom: space[4], liveH: 108, liveLineY: 8, liveWordY: 24,
      low: { show: 36, gap: 6, group: space[2], bottom: space[2], keyMin: 36 },
    },
    /** the «are you sure» sheet: its line, then the two answers side by side */
    ask: { btnH: 48, bottom: space[4] },
    /** the field a name is typed in (the phone's own keyboard): it stands exactly over the value's box */
    entry: { rim: 1.5 },
  },
  /** the numbers inside the CSS of the owner's tools of «🎞 Пробники» and of «НАБОР ЦЕЛИКОМ» (ui/dom/editorStyles.ts) */
  css: {
    fieldFillAlpha: 0.55,
    fieldRingAlpha: 0.6,
    fieldRing: 2,
    segFillAlpha: 0.55,
    segOnMid: 55,
    flowMin: 140,
    busyOpacity: 0.6,
    /** «НАБОР ЦЕЛИКОМ»: the lines of its field, and how much of the screen's height its list takes before it scrolls */
    setLines: 4,
    listMaxH: 38,
  },
  /** the DOM video preview studio (ui/dom/peekEditorStyles.ts, screens/editor/peekStudio.ts & peekTimeline.ts) */
  peekCss: {
    maxW: 520,
    stageMax: 280,
    stageRim: 2,
    blurRef: 160,
    barBgAlpha: 0.72,
    cardBgAlpha: 0.65,
    chipAlpha: 0.55,
    dimAlpha: 0.45,
    trackH: 56,
    trackRim: 1.5,
    clipAlpha: 0.32,
    clipOnAlpha: 0.46,
    clipRim: 2,
    handleW: 18,
    headW: 3,
    headHalf: 1.5,
    thumbSize: 44,
    /** over the canvas and its counters, under the sheets that ask (design/tokens.ts `z`) */
    zStudio: 25,
    blurStep: 0.5,
    /** the server is asked again so often while it prepares or cuts, and so many lost answers in a row are the end */
    askMs: 1200,
    askTries: 5,
    toastMs: 2200,
    toastBottom: 20,
    toastPadY: 10,
    toastPadX: 16,
  },
} as const;
