// «Барабаны» in the look of the home (design/reelsSkin.ts): only what differs from the white and honey one, by the same names, so that the two can be compared and the
// honey come back whole. The ground is navy, the lights that fill the screen blue and violet, gold only the lines, the lamps, the stars and the sums.
// The pictures that go with it: art/home/, painted by tools/make-home.py. Read by `skinned` in each design/parts/reels*.ts.

/** what lies between two colours of a cloth in the shade */
const shade = (a: number) => `rgba(2,4,26,${a})`;
const light = (a: number) => `rgba(96,132,255,${a})`;

export const home = {
  /** the drums (reelsField.ts) */
  theme: {
    dusk: 0x646297, dim: 0x74709e, grand: { dusk: 0x4c4c88, dim: 0x666294 }, bar: 0xd8cdea, crest: 0xe2d6ea,
    run: [[0, shade(0.8)], [0.2, shade(0.5)], [0.5, shade(0.2)], [0.8, shade(0.5)], [1, shade(0.8)]],
    round: [[0, shade(0.62)], [0.09, shade(0.34)], [0.18, shade(0.12)], [0.3, shade(0.02)], [0.37, light(0.02)], [0.46, light(0.05)], [0.55, light(0.02)], [0.64, shade(0.02)], [0.8, shade(0.12)], [0.92, shade(0.32)], [1, shade(0.6)]],
    shade: [[0, shade(0.72)], [0.03, shade(0.34)], [0.08, shade(0.08)], [0.2, shade(0)], [0.84, shade(0)], [0.92, shade(0.22)], [1, shade(0.7)]],
    /** on the dark cloth a symbol throws no shadow: a soft blue light stands round it, so that the teal, the green and the violet ones are clear of it */
    cast: { tint: 0xa8a8ff, a: 0.42, dx: 0, dy: 0 },
    haze: { tints: [0x6f8cff, 0xb294ff, 0x6f8cff], a: 0.12 }, mote: { tint: 0xffdc9a, a: 0.6 },
  },
  /** between two drums one round gold bar: no slit in it, the light down its middle; nothing under the symbols */
  field: { hoop: { slitColor: "rgba(0,0,0,0)", nearA: 0, mid: [30], r: 9, color: "255,238,170", a: 0.5, low: "30,8,50", lowA: 0.3 } },
  life: { gem: { tint: 0x8c1c40, ring: { tint: 0xffc0cf } } },
  reels: {
    stage: { back: 0x02061a, footColor: 0x2a1284 },
    /** the ring that runs out from a tap, from a won film */ wind: { ring: { color: "#7a6cff" }, cover: { color: "rgba(38,22,120,.97)", shine: "rgba(190,172,255,.55)" }, emerald: { tint: 0x8c1c40 } },
    console: {
      flash: { tint: 0x8c1c40 }, lamps: { rim: "#2b1580", off: "#1b0f5c" }, button: { tint: 0xb9b2dc }, asleep: 0x7f7aa2,
      /** a little smaller: they stand inside the round frames of the numbers */ buttons: { minus: { k: 0.8 }, plusB: { k: 0.8 }, plusS: { k: 0.8, x: 547 }, plusT: { k: 0.8 } },
      /** no sockets of bigger buttons are painted on this one */ mend: [],
    },
    /** two stars roll beside the sum, not gears */ arch: { counter: { mark: "rl_star", gear: 0.42, /** two stars with nothing between them would read as a sum */ alone: false } },
    win: { dusk: 0x060a30 },
    tones: { dark: { 0: { 1: "#1d1466" }, 1: { 1: "#0a0634" } } },
    pill: { shadow: "rgba(4,2,26,.55)", groove: "#1d0b5a" },
    sale: {
      /** the medal lies on the ruby of the home's chest */ parts: { lock: -204 },
      beam: { tint: 0x8fa4ff }, motes: { tint: 0xffe0a0 },
      bought: { tint: 0x7c62ff, halo: { tint: 0x6a58ff }, flash: { tint: 0xd8ccff } },
    },
  },
  top: { honey: { tint: 0xd8d0ff } },
  tally: { dark: { tint: 0x040828 }, glow: { a: [0.22, 0.46] }, rays: { a: [0.16, 0.42] } },
  win: {
    /** gold is a thread on violet light; a ruby that glows stays ruby */ colors: { warm: 0xffc86a, rose: 0xff6a86, amber: 0xff5a74 },
    line: { rays: { 0: ["122,92,255", "255,176,44", "255,226,140"] }, fall: { heart: 0.055 } },
    dusk: { veil: 0x040828 }, jump: { shadow: { tint: 0x02041c } },
    frame: { panel: { stops: [[0, "rgba(88,52,212,1)"], [0.35, "rgba(58,32,164,1)"], [0.7, "rgba(26,16,98,1)"], [1, "rgba(9,7,50,1)"]] } },
  },
  spin: {
    colors: { emerald: 0xff6a8e, mint: 0xffd0da, night: 0x060a34 },
    blow: { wash: { a: 0.32, stops: [[0, "rgba(70,90,255,0)"], [0.45, "rgba(80,104,255,.24)"], [0.8, "rgba(110,120,255,.62)"], [1, "rgba(214,212,255,1)"]] }, dust: { tint: 0x8c90dc, a: 0.3 } },
    hope: {
      box: { fill: { 0: { 1: "#0a0838" }, 1: { 1: "#2e1c94" }, 2: { 1: "#0a0838" } }, rim: { color: "6,4,40" } },
      ember: { stops: [[0, [0, 0, 0]], [0.2, [22, 14, 74]], [0.42, [62, 38, 170]], [0.62, [116, 82, 234]], [0.82, [154, 124, 255]], [1, [228, 220, 255]]] },
    },
  },
  video: {
    /** the light behind the film is violet; what is warm is the rim and the line that runs in it */ colors: { gold: 0x9a8cff, ember: 0x6a58ff, glass: 0x24107a, lilac: 0xb9b0ff }, back: { a: 0.42, beams: { a: 0.32 } },
    blow: { flash: { a: 0.36 }, hoop: { a: 0.5 } }, veil: { color: 0x060a34 },
    edge: { stops: [[0, "rgba(224,29,76,0)"], [0.45, "rgba(224,29,76,.07)"], [1, "rgba(224,29,76,.42)"]] },
    gate: { flood: { a: 0.24 }, shade: { stops: [[0, "rgba(6,6,44,0)"], [0.6, "rgba(6,6,44,.18)"], [1, "rgba(6,6,44,.6)"]] } },
    gone: { tints: [0xffffff, 0xcfd0ff, 0xecebff, 0xa8a8f0] },
  },
  big: {
    /** the stones of the grand frame as they lie on this one */ frame: { /** the light runs over its two rails only */ sheen: { rows: [[0.205, 0.266], [0.864, 0.924]] }, rubies: { at: [[0, 293], [-330, 311], [330, 311]] } },
    velvet: { tints: [0xa4a8d8, 0xb4b2e8, 0xd0caff] },
    shade: { stops: [[0, "rgba(4,6,36,0)"], [0.35, "rgba(4,6,36,.1)"], [0.7, "rgba(3,4,28,.6)"], [1, "rgba(1,2,16,.94)"]] },
    light: {
      warm: { tint: 0x060a3a }, rays: { 0: { tint: 0x7062e4, a: [0.32, 0.26, 0.3] }, 1: { tint: 0x5450dc, a: [0.1, 0.14, 0.2] }, 2: { tint: 0xa494ff, a: [0, 0.03, 0.08] } },
      /** behind the gold letters it stays deep violet, in a blow too */ heart: { tint: 0xa08cff, a: [0.1, 0.1, 0.12] }, glow: { tint: 0x3c30a8, a: [0.26, 0.22, 0.26] },
    },
    wheel: { tints: [0x2c2280, 0x32268a, 0x3a2a90] },
    /** `hot`: the light of its blow; it covers what is behind it, so it is the violet as it is seen on the navy at a third of its strength */
    title: { halo: { tint: 0x0c0644, hot: 0x33268c } }, pulse: { ring: { tint: 0x8a78ff, a: [0.25, 0.5] } },
    blow: { flash: { a: [0.34, 0.3, 0.3], tint: 0x4a34c0, over: 0.1 }, burst: { tint: 0x8270f0, a: 0.3 }, hoop: { tint: 0x9a88ff, a: 0.5 } },
    fire: { tints: [0xffd97a, 0x8fdcff, 0xff94bc], flashTint: 0xc0b2ff, flashA: 0.45 },
    coins: { back: { tint: 0xb0a4d4 } },
  },
  gears: {
    colors: { deep: 0x060a3a },
    gear: { rim: { dark: 0x6a58c4, ink: 0x080426 }, light: { dark: 0x8680bc, deep: 0x3c3a88 }, halo: { tints: [0x7466ff, 0xcfc4ff], a: 0.5 } },
    hall: {
      tint: 0xb0b4e4, rays: { tint: 0x8a80ff }, glow: { tint: 0x4a58e4, a: 0.3 },
      hem: { dark: [[0, "rgba(2,3,24,.75)"], [0.4, "rgba(2,3,24,.35)"], [1, "rgba(2,3,24,0)"]] },
    },
    /** behind the gears it is less seen through and darker: the number in it keeps its gold */ ring: { tint: 0x8c86cc, behind: { a: 0.38, lights: 0.32 }, count: { tint: 0xfff2d8, rest: 0.7 }, blades: { tint: 0xcac2ff }, well: { stops: [[0, "#2a1c94"], [0.45, "#0e0a48"], [0.86, "#04041e"], [1, "#04041e"]] }, seats: { tint: 0x2a2088 } },
    start: { gem: { tint: 0x8c1c40 } },
    take: { apart: { dim: 0xb4acdc } },
    last: { burst: { tint: 0xb294ff, a: 0.24 }, glow: { a: 0.2 }, train: { shade: { tint: 0x0a0644 } }, shade: { tint: 0x0a0644 }, tint: 0xb4acff },
    hand: { shadow: { color: 0x050424 } },
  },
  prize: {
    curtain: { dusk: { tint: 0x03062a } },
    born: { dusk: { tint: 0x04082e }, fan: { shade: { tint: 0x0a0644 } } },
    ramp: { tint: 0x8076ff }, slit: { tint: 0xb4b0ff },
    stage: {
      dust: { tint: 0xb4b2ec, a: 0.4 }, light: { tint: 0x524af0 }, rays: { tint: 0x8a84ff }, pool: { tint: 0x5668ff }, mist: { tint: 0x9ab0ff }, embers: { tint: 0xffc862 },
    },
    hall: { fan: { tint: 0xdcdaf2, dusk: 0x6058a8 }, dusk: 0x8a88c8 },
    price: { dull: 0xaaa2da }, lack: { goal: { dull: 0x5c549c } }, film: 0xffffff,
    joy: { column: { tint: 0xbcb2ff }, rays: { tint: 0x9288ff } },
  },
  wind: {
    veil: { color: 0x090a46 }, pool: { color: 0x070838 }, gale: { tints: [0x9db6ff, 0xc2aaff, 0xfff3d2] }, rays: { tint: 0x6c62ff, back: 0xd8d0ff },
    words: { ink: { stroke: "violet14", under: "ink5" } },
  },
  /** the fires: indigo and violet, blue at the tips, a warm white heart; the lamps on the frame stay warm */
  windFire: [
    ["mix(vec3(0.85, 0.36, 0.05), vec3(0.84, 0.3, 0.04),", "mix(vec3(0.2, 0.2, 0.9), vec3(0.28, 0.16, 0.92),"],
    ["mix(vec3(1.0, 0.68, 0.24), vec3(1.0, 0.63, 0.2),", "mix(vec3(0.5, 0.42, 1.0), vec3(0.62, 0.38, 1.0),"],
    ["vec3(1.0, 0.9, 0.68), core", "vec3(1.0, 0.93, 0.84), core"],
    ["vec3(1.0, 0.8, 0.42), ember", "vec3(0.7, 0.86, 1.0), ember"],
  ],
  /** indigo flames; the line along the frame's inner edge is lilac, not white; the lamps burn a third lower */
  tenseFire: [
    ["vec3(1.0, 0.36, 0.05) *", "vec3(0.3, 0.14, 1.0) *"], ["vec3(0.12, 0.42, 0.06) *", "vec3(0.12, 0.16, 0.0) *"], ["vec3(0.1, 0.3, 0.6) *", "vec3(0.1, 0.1, 0.0) *"],
    ["vec3(1.0, 0.72, 0.3) * glow", "vec3(0.7, 0.5, 0.21) * glow"],
  ],
  /** the violet round a letter is one thick line, not thin ones side by side */ abc: { edge: [[-2.5, 0], [2.5, 0], [-1.8, 2.5], [1.8, 2.5], [0, 4]] },
  works: { shade: { color: 0x050424 }, lamps: { off: 0x3c34c0 }, tint: { cog: 0xffecd0, hot: 0xffe0b0, small: 0xffffff, plate: 0xffffff }, dust: { tint: 0xc4c0ff } },
} as const;
