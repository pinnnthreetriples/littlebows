// The win window: its motion, layout and effects (design system; every value of its look lives here).
import { ease, time } from "../tokens";

export const winLook = {
  /** the resting scale */
  rest: { x: 1, y: 1 },
  layout: {
    /** the stage is 390 wide */
    stageW: 390,
    /** the prize's place on the 390 x 700 stage */
    cx: 195,
    hy: 226,
    /** every window's prize stands this much lower, in the middle between the ribbon and the button (owner 2026-12-15:
     *  150–200 px of nothing between the words and the button; the miss's box lay on the ribbon; owner 2026-12-20: «подарок
     *  слишком близко к ленте», the clapper's stick went up behind it): the prize, its light and its rows; the ribbon and
     *  the button stay. The discount's rows fill their window to the button: its tag is drawn smaller instead (fx.tag) */
    drop: { video: 54, chest: 54, ticket: 64, stars: 64, discount: 0, empty: 130 },
    /** the dark room covers this much (px, from -extent/2... as the old rect) and its alpha */
    darkFrom: -2000,
    darkSize: 4000,
    darkAlpha: 0.88,
    /** the burst's light round the prize (1500 whited out the whole screen) */
    flashSize: 1000,
    /** `clear`: the ribbon's origin stands at least this many screen px from the screen's top, so on a narrow phone (stage under 1,
     *  no room above the stage) its tails do not lie under the back arrow and the close cross */
    ribbon: { x: 14, y: 6, rise: 90, clear: 30 },
    /** body column: top, gap between rows, row heights */
    bodyTop: 330,
    rowGap: 4,
    valueH: 78,
    priceH: 30,
    pillH: 36,
    lineH: 28,
    /** the miss (old .k-empty on the 390 × 700 stage): the divider, the line and the button's centre */
    miss: { ornY: 480, lineY: 507, leftY: 540, gap: 6, buttonY: 648 },
    afterLines: 12,
    valueFit: 320,
    /** the value's row is never wider than this when it slams in */
    slamMax: 366,
    missWrap: 330,
    /** y: every window's main button stands at the same height (old .wb: the column grows down to it), lower only when
     *  the lines run longer */
    /** one button in every win window (owner 2026-12-15: «КРУТИТЬ ЕЩЁ» was smaller than «ОТКРЫТЬ»): wide enough for the
     *  longest word */
    button: { w: 300, y: 648 },
    close: { inset: 10, half: 24, top: 12, base: 48, cross: 22, hit: 48 },
    /** «already on the balance»: drawn smooth (a canvas, not a jagged Graphics), the check and the words centred with
     *  equal room at both ends (owner 2026-12-14) */
    /** the note under the price: its words sit on the plate's middle by their capitals (a line's box is centred with its
     *  descenders, which put the words `textDy` too low: owner 2026-12-14, «выровни текст») */
    pill: { side: 10, check: 24, gap: 8, h: 32, textDy: -4.5, fillAlpha: 0.45, strokeAlpha: 0.5, strokeW: 1.5, fill: "green10", stroke: "green3" },
    /** «Всего звёзд: 45»: the words, the number in gold and the prize's icon, centred as one row */
    total: { gap: 6, icon: 22 },
    /** the hero's drop-in start and floor for a miss */
    missStart: { y: -120, s: 1.25, bounceY: 70 },
    /** the jackpot's dark pool under «+100 ЗВЁЗД» and «Всего звёзд» (owner 2026-12-15: gold letters on gold light did not
     *  read): its centre, size, tone and strength; it lies over the rays and under the prize */
    shade: { y: 432, w: 560, h: 330, tint: "ink6", alpha: 0.82 },
    fountainDy: 20,
    confettiY: 330,
    puffDy: 70,
  },
  motion: {
    dark: { alpha: 1, duration: time.medium4, ease: ease.out },
    miss: {
      /** out of its cell first: up over the middle in `duration` s, `rise` above its place, growing and tipping; then it
       *  drops as below */
      lift: { duration: 0.34, rise: 120, ease: "power2.out", x: "sine.inOut" },
      drop: { duration: time.xlong3, ease: "bounce.out", at: 0.15 },
      tilt: { from: 0.5, duration: 1.2, ease: ease.spring, at: 0.15 },
      squash: { sx: 1.2, sy: 0.82, duration: time.xlong1, ease: "elastic.out(1.3,0.35)", at: 0.42 },
      puffAt: 0.42,
      float: { value: 0.6, duration: time.xlong3, at: 1.2 },
      rays: { duration: 0.65, ease: ease.pop, at: 0.3 },
    },
    /** the rarer prizes charge in the middle before they burst (owner 2026-12-19: «яркая, динамичная»): the prize rises
     *  `lift` px and grows by `grow` (jackpot × `jackpotK`), faster and faster; energy streams into it (`suck`: sparks
     *  per second, from this far, living this long, this big; more and more of them), rings of light close in on it
     *  (`implode`), the rays show faintly; then it ducks (`wind`) and bursts */
    charge: {
      lift: 18, grow: 0.2, jackpotK: 1.6, ease: "power2.in", rays: 0.32,
      suck: { perSecond: 55, jackpotK: 1.4, from: [150, 430], life: [0.28, 0.55], size: [10, 30], bunch: 0.6, startAt: 0.05, endBefore: 0.12 },
      /** stars twinkle all over the screen while it charges: per second, where (round the prize: half width, up, down),
       *  size, life, how much they swell */
      twinkle: { perSecond: 26, w: 190, up: 250, down: 330, size: [14, 34], life: [0.3, 0.55], grow: 0.8 },
      /** the camera pushes in while it charges (the burst's punch starts from there) */
      push: 0.06,
      /** the pulse (owner 2026-12-19: «более динамичной, пульсирующей»): rings close in on the prize one after another,
       *  about one every `every` s, each `ratio` of the one before (faster and faster), the last one arriving at the burst;
       *  as a ring arrives the prize kicks (`amp`, up to `amp + ampGrow` bigger, `up` s out and `down` s back), the
       *  light behind it flares (`core`: its size, `glow`: its alpha) and sparks fly */
      pulse: { every: 0.2, ratio: 0.82, startAt: 0.08, ease: "power2.in", amp: 0.08, ampGrow: 0.1, up: 0.06, upEase: "power2.out", down: 0.18, downEase: "power2.out", downMin: 0.04, core: 0.5, glow: 0.35, sparks: 16, power: 1.5, tilt: 0.07 },
      /** the stars (owner 2026-12-19: no rings, and no spiral flight): with every pulse `per` stars pop up round the
       *  prize (within `rx` × `ry` of it, growing from nothing over the first `pop` of their time with a little
       *  overshoot), hang there backing away a touch (`recoil`) until `hold`, then dash straight into the prize, faster and
       *  faster (`dash`: the power of the curve), shrinking to `shrink`, glitter behind them (`perSecond` each, by the clock, fewer on weak phones); they hit as it kicks
       *  (`clock`: their time runs evenly, the curves are theirs) */
      comet: { per: 5, duration: 0.62, clock: "none", rx: [110, 185], ry: [130, 320], pop: 0.22, over: 1.7, hold: 0.5, recoil: 0.09, dash: 3, size: [26, 54], shrink: 0.35, spin: 2.5, dashSpin: 14, trail: { perSecond: 36, size: [8, 20], life: 0.4, drift: 12 } },
      /** the star of light behind the prize: grows with the charge to `size`, turns, jumps by `kick` on every pulse;
       *  after a jackpot's burst it stays at the charge left */
      flare: { size: 560, speed: 0.9, kick: 0.6, alpha: 1, early: 3 },
      wind: { k: 0.86, sx: 1.12, sy: 0.86, duration: 0.14, ease: "power2.in" },
    },
    /** the prize leaves its cell and lands in the middle after this long; L (the burst) = charge + land */
    land: 0.56,
    hit: {
      /** the wind-up in the cell: it ducks (squash, a little smaller and lower) before the toss */
      windup: { duration: 0.13, sx: 1.14, sy: 0.84, k: 0.94, dy: 6, ease: "power2.out" },
      /** the toss: up by `rise` over the first `upShare`, then down into the middle; stretched along the way, leaning
       *  back (`lean`) and swinging through; it comes a little big (`over`) */
      toss: { rise: 54, upShare: 0.42, upEase: "power2.out", downEase: "power2.in", x: "sine.inOut", sEase: "power1.out", over: 1.1, sx: 0.9, sy: 1.14, lean: -0.3, swing: 0.16 },
      /** the glitter it leaves behind while it flies: one every `every` frames */
      trail: { perSecond: 30, size: [10, 22], life: 0.5, drift: 26, g: 60 },
      /** it lands: squashed for `in` s, back with one overshoot; sparks from under it. Before a charge it only settles
       *  (`settle` s): the charge's own moves start from a prize at rest */
      impact: { sx: 1.22, sy: 0.8, in: 0.07, out: 0.4, settle: 0.2, settleEase: "power2.out", outEase: "back.out(2.8)", sparks: 10, power: 1, dy: 34 },
      /** the burst: up to `peak` (+ `perTier`), under its size once (`back`), then rest; a kick of the tilt with it */
      burst: {
        peak: 1.28, perTier: 0.05, up: 0.13, upEase: "power3.out", back: 0.95, backT: 0.24, backEase: "power2.inOut", rest: 0.32, restEase: "sine.out",
        rot: [-0.17, 0.07], rotT: [0.12, 0.22, 0.34], yEase: "back.out(2)", yT: 0.4,
      },
      /** the screen's punch at the burst: the whole window zooms by base + grade.shake × k and comes back */
      punch: { base: 0.012, k: 0.004, up: 0.08, upEase: "power2.out", down: 0.5, downEase: "power2.out" },
      /** the prize breathes while the window stands */
      /** stars thrown out of the burst over the whole screen: this many (× tier), this hard */
      stars: { base: 10, n: 16, power: [1.5, 2.6] },
      pulse: { k: 1.035, duration: 1.1, ease: "sine.inOut", after: 1.5 },
      rays: { at: 0.46, jackpotS: 1.75, jackpotDuration: time.long1, jackpotEase: ease.outStrong, duration: 0.65, ease: ease.pop },
      charge: { jackpot: 0.42, duration: time.medium4 },
      flash: { base: 0.45, perTier: 0.1, ease: ease.out },
      /** coins fountain power: with a tier, without */
      coinsK: { tier: 1, plain: 0.75 },
      confettiAt: 0.14,
      salvo: {
        at: 0.8,
        step: { jackpot: 0.6, plain: 0.78 },
        fountain: 22,
        confetti: 18,
        firework: { x: 70, xSpan: 250, y: 70, ySpan: 110 },
        flash: 0.11,
        flashOut: { duration: time.long1 },
      },
      float: { value: 1, duration: time.xlong3, at: 1.3 },
    },
    ribbon: {
      /** a win's ribbon comes once the prize is back from its burst (it came under the swollen prize) */
      at: { miss: 0.35, hit: 0.82 },
      fade: { duration: time.long2, ease: ease.outStrong },
      scaleFrom: { x: 0.3, y: 0.7 },
      drop: { duration: time.xlong1, ease: ease.pop },
      tail: { duration: time.long4, ease: ease.popStrong, at: 0.22 },
      star: { duration: time.long2, ease: "back.out(3)", at: 0.5 },
      stampAt: 0.3,
    },
    value: {
      fade: { duration: time.medium1, at: 0.3 },
      slamAt: 0.3,
      pop: { from: 0.3, duration: time.long1, ease: ease.pop, at: 0.3 },
      count: { at: 0.36, single: 0.22, ease: "power1.out" },
      step: { from: 1.2, duration: time.short4 },
      done: { flash: 0.1, flashOut: time.long1 },
      /** the lines wait for the count: at + count + tail - drop */
      wait: { tail: 0.12, drop: 0.5 },
      /** the glint lifts each letter by `lift` px: at 6 px a long word read as capital + small letters (owner 2026-12-16), so 2.5 */
      shine: { delay: 0.9, rest: 1.3, each: 0.06, lift: 2.5, at: 0.6 },
    },
    lines: {
      at: 0.62,
      step: 0.09,
      fade: { duration: time.long1, ease: ease.outStrong },
      rise: 14,
    },
    buttons: {
      at: 0.78,
      step: 0.09,
      fade: { duration: time.medium3 },
      pop: { from: 0.6, duration: time.long3, ease: ease.pop },
    },
    close: {
      at: 1,
      from: { rotation: -1.57, scale: 0.4 },
      duration: time.long2,
      ease: ease.popStrong,
      /** the cross flips: half a second, every this many seconds */
      flip: { duration: time.medium2, repeatDelay: 4.75, ease: ease.inOut },
    },
    /** THE JACKPOT'S OWN SHOW (owner 2026-12-19: the top level must be richer than the rest), from its burst on:
     *  `cannons`: paper cannons in the bottom corners fire up across the screen (`inset` beyond the screen's sides, `y` on
     *  the stage, the left one's angle; volleys at these seconds with this many pieces each and this power);
     *  `popper`: a fan of paper and stars from under the prize; `salvos`: coloured fireworks, one every `step` s from
     *  `at`, in these colours, somewhere in the box; `rain`: paper falls from above for `time` s, `n` pieces in all */
    jackpot: {
      cannons: { inset: 14, y: 640, angle: -1.12, volleys: [[0, 34, 1], [0.55, 22, 0.9], [1.25, 26, 1], [2.1, 18, 0.85]] },
      popper: { dy: 70, w: 220, n: 44 },
      salvos: { at: 0.25, step: 0.32, n: 7, pieces: 18, colors: ["crimson1", "teal1", "lilac1", "gold4", "cyan2"], x: 40, xSpan: 310, y: 60, ySpan: 260 },
      rain: { at: 0.5, time: 3.2, n: 36, y: -40, vy: [70, 190], vx: 40, g: 140, drag: 0.6, size: [22, 32], life: 4.2, flip: [7, 13], sway: [25, 65] },
    },
    /** jackpot fireworks: the first one after d0 + this, then every gap + random * span */
    fireworks: { first: 2.4, gap: 1.2, span: 1.1, x: 50, xSpan: 290, y: 70, ySpan: 120 },
    out: {
      body: { y: 24, duration: time.medium2, ease: ease.in },
      ribbon: { y: -110, duration: time.medium4, ease: ease.windup, at: 0.04 },
      hero: { k: 0.25, duration: time.medium4, ease: ease.windup, at: 0.06 },
      rays: { s: 0.4, duration: time.medium4, ease: ease.in, at: 0.06 },
      root: { duration: time.medium1, at: 0.3 },
      dark: { duration: time.medium3, ease: ease.inOut, at: 0.26 },
    },
  },
  /** the discount window's rows under «-20%» (old win/discount.js, wheel/win-rows.css); y = row middle on the 390 x 700 stage */
  discount: {
    y: { value: 352, orn: 387, question: 411, chips: 463, price: 517, timer: 571, button: 648 },
    /** the gold divider: width, gap to the star, star size, line height; line fades outwards */
    orn: { w: 250, gap: 8, star: 18, lineH: 2, from: 0, to: 1, color: "gold6" },
    /** the timer line: the stopwatch box and the gap to the digits */
    timer: {
      sw: { w: 34, h: 44, dy: -2, pivotY: 0.7, look: { size: 34, btn: 13.6, btnY: -19.3, hand: 4.5, handY: 2.3, handAnchor: 0.86, steps: 8, hop: 1.5, hopFrac: 0.12 } },
      digitsGap: 8,
      /** the countdown starts here (seconds) */
      start: 86399,
    },
    /** the stopwatch: shake table [share of the period, degrees, scale] */
    watch: {
      shake: { period: time.loop10, keys: [[0.9, 0, 1], [0.92, -9, 1.08], [0.94, 8, 1.08], [0.96, -5, 1], [0.98, 3, 1], [1, 0, 1]] },
    },
    /** a digit that changes: the old one drops out, the new one lands with a flash */
    digit: { out: { y: 13, duration: time.medium1, ease: ease.in }, in: { y: -15, duration: time.medium4, ease: ease.popStrong }, flash: { from: 0.9, duration: time.long1 }, colon: { alpha: 0.45, duration: time.long3, ease: ease.wave }, tick: { duration: time.xlong4 } },
    /** the quantity chips: values, the picked one, size, pitch, how the picked one stands out */
    /** the count chips (owner 2026-12-17: «кнопки переработай»): the game's one button body (sheets/parts.ts pill, glass in the
     *  gold rim), violet at rest and green when picked; the number alone (owner 2026-12-17: no video icon); the picked one lifts,
     *  grows and a light band passes over it (no glow under it, no dimmed rest) */
    chip: { values: [1, 3, 5, 10], pick: 3, w: 80, h: 46, pitch: 90, up: { scale: 1.1, y: -3 }, move: { duration: time.medium4, ease: ease.popStrong }, sheen: { period: 3, delay: 1, alpha: 0.5 } },
    /** prices in stars (the shop's, as the pay button's tag): the gap from the struck one to the new one, the strike line */
    price: {
      /** the struck line (owner 2026-12-17: the blurred red gradient looked awful; no red; then «сделай чёткой красивой
       *  проработанной»; «слишком толстая, сделай наискосок»): a thin bar with round ends leaning `turn` degrees across the
       *  old price, rising to the right — a dark edge `edge` wide, its body `h` high shaded top to bottom (`shade` stops), a
       *  thin light line `gloss` along its top; the old price dims to `dim`. 2026-12-21 «полоса слишком толстая, сделай её
       *  минималистичнее»: thinner and less steep, the same in every window that strikes a price */
      gap: 14, strikeY: -1, strikeOver: 4,
      strike: { h: 1.6, edge: 0.7, turn: -12, outline: "ink2", shade: [[0, "white"], [0.5, "violet1"], [1, "violet3"]], gloss: { w: 0.6, inset: 0.7, alpha: 0.8 }, dim: 0.5, dimFor: time.medium3 },
      /** the new price's star: it pops in with the number, then sways and breathes, a glint winks on its tip */
      star: { pop: { from: 0, turn: -120, duration: time.long1, ease: ease.popStrong, turnEase: ease.outStrong }, sway: { deg: 7, period: 2.4 }, breath: { base: 1, amp: 0.06, period: 1.6 }, glint: { size: 22, x: 0.32, y: -0.34, period: 2.4, peak: 0.9 } },
      stamp: { each: 0.04, from: 2.2 },
      line: { at: 0.55, duration: time.medium3, ease: ease.inOut },
      hop: { at: 0.87, scale: 1.08, duration: time.short3 },
      land: { at: 1.1, move: { duration: time.long1, ease: ease.outStrong }, flash: 0.14, flashOut: time.medium4 },
      shine: { delay: 1, rest: 2, each: 0.05, lift: 3.5 },
    },
    /** how the rows come in, relative to the lines' start: the divider, the line, the fade of the question/chips/price */
    enter: { orn: { at: 0.5, lines: { duration: time.long3, ease: ease.outStrong }, star: { duration: time.xlong1, ease: ease.popStrong }, turn: -3.14 }, fade: { at: 0.7, duration: 0.35, step: 0.06 }, price: { at: 1.05 } },
  },
  fx: {
    /** the entrance can be skipped by a tap: the timeline speeds up this much */
    skipSpeed: 4,
    rayAlphaA: 0.72,
    rayAlphaB: 0.42,
    rayRotA: 0.13,
    rayRotB: -0.09,
    rayBK: 1.2,
    raySize: 540,
    raySway: { amp: 0.03, speed: 2.2 },
    /** the light gathering behind the prize while it charges: it swells with each heartbeat; a slow breath, no flicker */
    core: { base: 130, gain: 210, alpha: 0.8, pulse: 0.06, speed: 6 },
    /** the burst's white: soft enough that the prize stays seen (owner 2026-12-19; 1.7 washed the screen white) */
    flashK: 1.15,
    /** the prize's float: height (px), speed, tilt */
    float: { y: 6, speed: 1.7, tilt: 0.025 },
    /** per rig: scale, y offset */
    chest: { k: 1.26, yo: 20 },
    stack: { k: 1.04, yo: 22 },
    clapper: { yo: 14 },
    plain: { k: 1.16, yo: 6 },
    /** the discount's tag: smaller than the rest, so it stands clear of the ribbon above and of «−20%» below */
    tag: { k: 1 },
    yoK: 0.4,
    /** the prize is drawn again every period seconds */
    period: { miss: 4.2, hit: 3.4 },
  },
  draw: {
    WinWindow: {
      k1: 0.6, // private A = { rays: 0, raysS: 0.6, flash: 0, charge: 0, dark: 0 };
      jackpot: 3, // the tier whose window gets the dark pool under its words
      /** the plainest show a win gets (owner 2026-12-20: no «обычный» show: every win is at least «редкий»; a miss has its own) */
      minTier: 1,
    },
    update: {
      k1: 0.01, // this.core.visible = A.charge > 0.01;
      k2: 0.01, // this.flashS.visible = this.flashS.alpha > 0.01;
      k3: 99, // const tau = this.callT ? (tt - this.callT) % period : this.miss ? (tt % 
    },
    countSteps: {
      k1: 12, // const countSteps = (n: number): number[] => (n <= 12 ? Array.from({ leng
      k2: 13, // const countSteps = (n: number): number[] => (n <= 12 ? Array.from({ leng
      k3: 12, // const countSteps = (n: number): number[] => (n <= 12 ? Array.from({ leng
    },
    if: {
      k1: 512, // const S = 512;
    },
    blit: {
      k1: 0.55, // g.addColorStop(0.55, rgba("black", 1));
      k2: 0.97, // g.addColorStop(0.97, rgba("black", 0));
    },
  },
} as const;
