// «Барабаны» in the look of the home (design/reelsSkin.ts): only what differs from the white and honey one, by the same names, so that the two can be compared and the
// honey come back whole. The ground is navy, the lights that fill the screen blue and violet, gold only the lines, the lamps, the stars and the sums.
// The pictures that go with it: art/home/, painted by tools/make-home.py. Read by `skinned` in each design/parts/reels*.ts.

/** what lies between two colours of a cloth in the shade */
const shade = (a: number) => `rgba(2,4,26,${a})`;
const light = (a: number) => `rgba(96,132,255,${a})`;

export const home = {
  /** the drums (reelsField.ts) */
  theme: {
    /** one cloth, in play and at rest: the rays are only in the winning places */ play: undefined, light: "rl_dr_light",
    dusk: 0x545290, dim: 0x74709e, grand: { dusk: 0x44447e, dim: 0x666294 }, bar: 0xf0e4ea, crest: 0xfff0e4,
    run: [[0, shade(0.8)], [0.2, shade(0.5)], [0.5, shade(0.2)], [0.8, shade(0.5)], [1, shade(0.8)]],
    round: [[0, shade(0.9)], [0.09, shade(0.6)], [0.18, shade(0.26)], [0.3, shade(0.04)], [0.37, light(0.04)], [0.46, light(0.1)], [0.55, light(0.04)], [0.64, shade(0.04)], [0.8, shade(0.24)], [0.92, shade(0.56)], [1, shade(0.88)]],
    shade: [[0, shade(0.72)], [0.03, shade(0.34)], [0.08, shade(0.08)], [0.2, shade(0)], [0.84, shade(0)], [0.92, shade(0.22)], [1, shade(0.7)]],
    /** the shadow and the light round it are painted as they are to be seen (tools/make-symbols.py) */
    cast: { tint: 0xffffff, a: 1, dx: 0, dy: 0 },
    haze: { tints: [0x6a4cff, 0x8a5cf0, 0x8a5cf0, 0x6a4cff], a: 0.3 }, mote: { tint: 0xffdc9a, a: 0.6 },
  },
  revue: {},
  life: { gem: { tint: 0x8c1c40, ring: { tint: 0xffc0cf } } },
  reels: {
    stage: { back: 0x02061a, footColor: 0x1a0c14 },
    /** the ring that runs out from a tap, from a won film */ wind: { ring: { color: "#7a6cff" }, cover: { /** the arch's lamps are painted out there */ archR: 0, color: "rgba(14,6,52,.86)", shine: "rgba(190,172,255,.35)" }, emerald: { tint: 0x8c1c40 } },
    console: {
      flash: { tint: 0x96220f }, button: { tint: 0xb9b2dc }, asleep: 0xb4aed0,
    },
    /** The chest is the main screen's own (tools/make-chest.py): one pixel of its picture is 1.574 units, so it is as wide as the honey one and stands half as high again */
    size: { rl_sc_box: [661, 183], rl_sc_heap: [535, 236], rl_sc_front: [661, 315], rl_sc_lid: [661, 296], rl_sc_open: [611, 408] },
    sale: {
      chest: { mid: 0.745, side: 0.56, midY: 28, sideY: 6, hit: [-340, -600, 680, 610], fore: { in: 20, y: 24 }, footTint: 0x2a1c60 },
      parts: { box: -267, heap: -233, lid: -296, lidK: 1, lining: -420, lock: -227, lockK: 0.44, glowY: -400, glow: 6 },
      look: { k: 2.1, y: -884, glow: 0.5 }, take: { rest: -480, glow: 0.4 },
      beam: { tint: 0x8fa4ff }, motes: { tint: 0xffe0a0 },
      bought: { tint: 0x7c62ff, halo: { tint: 0x6a58ff }, flash: { tint: 0xd8ccff } },
    },
  },
  top: { honey: { tint: 0xd8d0ff } },
  tally: { dark: { tint: 0x040828 } },
  win: {
    /** gold is a thread on violet light; a ruby that glows stays ruby */ colors: { warm: 0xffc86a, rose: 0xff6a86, amber: 0xff5a74 },
    jump: { shadow: { tint: 0x02041c } },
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
    /** the light behind the film is violet; what is warm is the rim and the line that runs in it */ colors: { gold: 0x9a8cff, ember: 0xff3e6c, glass: 0x24107a, lilac: 0xb9b0ff }, back: { a: 0.75, beams: { a: 0.6 } },
    blow: { flash: { a: 0.36 }, hoop: { a: 0.5 } }, veil: { color: 0x060a34 },
    edge: { stops: [[0, "rgba(224,29,76,0)"], [0.45, "rgba(224,29,76,.07)"], [1, "rgba(224,29,76,.42)"]] },
    gate: { flood: { a: 0.24 }, shade: { stops: [[0, "rgba(16,8,70,0)"], [0.6, "rgba(16,8,70,.1)"], [1, "rgba(10,6,56,.34)"]] } },
    gone: { tints: [0xffffff, 0xcfd0ff, 0xecebff, 0xa8a8f0] },
  },
  big: {
    shade: { stops: [[0, "rgba(4,6,36,0)"], [0.35, "rgba(4,6,36,.1)"], [0.7, "rgba(3,4,28,.6)"], [1, "rgba(1,2,16,.94)"]] },
    /** `hot`: the light of its blow; it covers what is behind it, so it is the violet as it is seen on the navy at a third of its strength */
    title: { halo: { tint: 0x0c0644, hot: 0x33268c } },
  },
  gears: {
    colors: { deep: 0x060a3a },
    gear: { rim: { dark: 0x6a58c4, ink: 0x080426 }, light: { dark: 0x8680bc, deep: 0x3c3a88 }, halo: { tints: [0xff9a3c, 0xffc46a], a: 0.5 } },
    hall: {
      pool: { tint: 0x0a0644 }, rays: { tint: 0x8a80ff }, glow: { tint: 0x7a50ff },
    },
    /** behind the gears it is solid, only darker: the number in it keeps its gold */ ring: { tint: 0xb2a6e4, behind: { a: 0.96, tint: 0xccbac0, lights: 0.7 }, plate: { tint: 0x0a0644, a: 0.34 }, count: { tint: 0xfff2d8, rest: 1 }, blades: { tint: 0xcac2ff }, well: { stops: [[0, "#4a34d6"], [0.4, "#2a1c98"], [0.8, "#0e0a50"], [1, "#04041e"]] } },
    start: { gem: { tint: 0x8c1c40 } },
    take: { apart: { dim: 0x5a4e9a } },
    last: { burst: { tint: 0xb294ff, a: 0.24 }, glow: { a: 0.2 }, train: { shade: { tint: 0x0a0644 } }, shade: { tint: 0x0a0644 }, tint: 0xb4acff },
    hand: { shadow: { color: 0x050424 } },
  },
  prize: {
    curtain: { dusk: { tint: 0x03062a } },
    born: { dusk: { tint: 0x04082e }, fan: { shade: { tint: 0x0a0644 } } },
    ramp: { tint: 0x8076ff }, slit: { tint: 0xb4b0ff },
    stage: {
      dust: { tint: 0xb4b2ec, a: 0.4 }, light: { tint: 0x524af0 }, rays: { tint: 0x8a84ff, a: 0.22 }, pool: { tint: 0x5668ff }, mist: { tint: 0x9ab0ff }, embers: { tint: 0xffc862 },
    },
    hall: { fan: { tints: { 0: 0x5c54ac }, dusk: 0x8278c4 }, dusk: 0xa49ae0 },
    chest: {
      leak: { y: -306, ky: 0.9, a: 0.75 }, peep: { y: -520 },
      /** now and then one glint on the smooth gold and its stones */
      twinkle: { every: 1.2, at: [[-214, -427], [213, -427], [-2, -420], [-150, -575], [150, -575], [-300, -300], [300, -300], [-285, -60], [285, -60], [0, -227]] },
    },
    price: { dull: 0xaaa2da }, lack: { goal: { dull: 0x5c549c } }, film: 0xffffff,
    joy: { column: { tint: 0xbcb2ff }, rays: { tint: 0x9288ff } },
  },
  wind: {
    veil: { color: 0x090a46 }, pool: { color: 0x070838 }, gale: { tints: [0x9db6ff, 0xc2aaff, 0xfff3d2] }, rays: { tint: 0x6c62ff, back: 0xd8d0ff },
  },
  /** the fires: indigo and violet, blue at the tips, a warm white heart; the lamps on the frame stay warm */
  windFire: [
    ["mix(vec3(0.85, 0.36, 0.05), vec3(0.84, 0.3, 0.04),", "mix(vec3(0.2, 0.2, 0.9), vec3(0.28, 0.16, 0.92),"],
    ["mix(vec3(1.0, 0.68, 0.24), vec3(1.0, 0.63, 0.2),", "mix(vec3(0.5, 0.42, 1.0), vec3(0.62, 0.38, 1.0),"],
    ["vec3(1.0, 0.9, 0.68), core", "vec3(1.0, 0.93, 0.84), core"],
    ["vec3(1.0, 0.8, 0.42), ember", "vec3(0.7, 0.86, 1.0), ember"],
  ],
  /** indigo flames; the line along the frame's inner edge is lilac, not white; the lamps on the gold lead */
  tenseFire: [
    ["vec3(1.0, 0.36, 0.05) *", "vec3(0.3, 0.14, 1.0) *"], ["vec3(0.12, 0.42, 0.06) *", "vec3(0.12, 0.16, 0.0) *"], ["vec3(0.1, 0.3, 0.6) *", "vec3(0.1, 0.1, 0.0) *"],
    ["vec3(1.0, 0.72, 0.3) * glow", "vec3(0.9, 0.64, 0.27) * glow"],
  ],
  works: { shade: { color: 0x050424 }, lamps: { off: 0x2a2070 }, tint: { cog: 0xffecd0, hot: 0xffe0b0, small: 0xffffff, plate: 0xffffff }, dust: { tint: 0xc4c0ff } },
} as const;
