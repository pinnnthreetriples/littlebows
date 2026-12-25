// The wheel's picture: its geometry and the values of view.ts (design system; every value of its look lives here).
import { ease, time } from "../tokens";
export const wheelLook = {
  geometry: {
    /** the sector glass reaches RS, the rim's outer edge RO (wheel units) */
    rs: 410,
    ro: 446,
    /** radius of the 30 rim lamps and studs */
    rb: 420,
    lamps: 30,
    /** the wheel on a phone is drawn at this share of its units when the camera is out */
    k0: 0.43,
    hubK: 1.18,
    /** the pointer's pivot above the hub */
    pointerY: 112 - 596,
    /** per sector count: [icon radius, number radius] */
    layout: {
      4: [292, 184], 5: [292, 186], 6: [292, 190], 7: [290, 195], 8: [286, 198], 9: [298, 207], 10: [310, 216], 11: [322, 226], 12: [334, 236],
    } as Record<number, readonly [number, number]>,
    /** the sector number's pop time */
    numPop: 0.14,
    /** sectors from this count on are drawn flat */
    flatFrom: 8,
    iconMax: 1.08,
    iconMin: 0.58,
    iconNarrow: 0.25,
    numGap: 16,
    /** every prize the same size: its longer side (wheel units, × the sector's width share), the gap above the numbers,
     *  the gap under the rim, the share of the sector's width it may take, the passes of the width fit */
    prize: { size: 160, gap: 6, rim: 10, wide: 0.86, passes: 4 },
    swFrac: 577 / 1100,
  },
  /** a wheel with a panel beside it (games/wheel/fit.ts). `footLow`: in a low window this much of the stand is over the window's edge, the
   *  rest goes under it. With the camera in the rim's radius is `nearTall` of the window's height, as far as the game's width lets the
   *  whole wheel stand between the window's side and the panel */
  beside: { footLow: 0.3, nearTall: 0.637 },
  view: {
    haloSize: 340,
    haloAlpha: 0.42,
    haloSpin: 0.52,
    bulbSize: 78,
    /** the idle light: two lights the shape of a cell (its own silhouette), opposite each other, that hop from cell to
     *  cell: each step `period` s, the first `slide` of it gliding to the next cell, then resting on it (the cell is
     *  called as it arrives). Baked at `res` of the cell's size; colour across the cell (offset, colour, alpha) and
     *  alpha out from the hub (share of the glass radius, alpha); the two lights' strength. */
    cellBeam: {
      res: 0.35, hop: { period: 1.6, slide: 0.35 }, alpha: [0.34, 0.24] as readonly [number, number],
      across: [[0, "gold1", 0.2], [0.5, "white", 1], [1, "gold1", 0.2]] as readonly (readonly [number, "gold1" | "white", number])[],
      along: [[0, 0], [0.34, 0], [0.6, 1], [0.9, 1], [1, 0.25]] as readonly (readonly [number, number])[],
    },
    /** the tension beam under the pointer: top-left corner and size */
    beam: { x: -110, y: -504, w: 220, h: 430 },
    beamAlpha: 0.7,
    beamPulse: [0.86, 0.14, 9] as readonly [number, number, number],
    /** a sector's shine strip: width as a share of radius, height */
    shineW: 0.62,
    shineH: 96,
    /** the dim over the dark sectors (alpha) */
    dimAlpha: 0.45 / 0.45,
    /** the hub and pointer layers: [picture, size in px] */
    hubParts: {
    sun: ["hb_sun", 252], ring: ["hb_ring", 196], ruby: ["hb_ruby", 136], prong: ["hb_prong", 156],
    crown: ["pp_crown", 44], frame: ["pp_frame", 104], pruby: ["pp_ruby", 68], mount: ["pp_mount", 98], stud: ["hb_ruby", 30],
    },
    /** turbo: the hub comes out in the burst bar's hole at k of its size (k0 when the camera is out), fading in over the
     *  camera's z0..z1, `delay` after the burst */
    hubIn: { k: 0.72, k0: 1, z0: 0.55, z1: 0.95, delay: 1.5, tween: { duration: time.long2, ease: ease.out } },
    /** the glints riding the rim when the camera is out: [speed, phase, size] */
    glints: [[0.55, 0, 74], [-0.38, 2.4, 56], [0.31, 4.4, 44]] as const,
    /** a press on the wheel: from the next frame each layer gives in, bounces past its size and settles, one a beat
     *  after the other (disc → rim and pointer → lamps → hub). A layer's scale is
     *  1 − strength · amp · e^(−u / decay) · sin(2π · hz · u + phase), u = seconds since the press minus its lag. */
    /** «👑 Режим владельца»: the sector the owner picked glows and breathes (its cell light, 0..1, `hz` breaths a second);
     *  the others are dimmed as the losers after a landing (`dim`: that shade's alpha); a tap farther than `slop` px from
     *  where it began is a drag, not a pick; `probeR`: where on the glass the tests tap (a share of the glass's radius) */
    pick: { light: 0.75, breathe: 0.25, hz: 0.8, slop: 10, dim: 0.55, probeR: 0.6 },
    press: {
      hz: 3.1, decay: 0.17, phase: 0.55,
      disc: { amp: 0.05, lag: 0 },
      rim: { amp: 0.065, lag: 0.03 },
      /** the lit lamps swell (their size) on top of riding the rim, and all of them flash */
      lamps: { amp: 0.32, lag: 0.06 },
      hub: { amp: 0.16, lag: 0.09 },
      /** a press on the wheel that does not take it (spinning, busy): a lighter one */
      light: 0.45,
      /** after this long (s) the spring is still */
      still: 1.3,
    },
  },
  /** THE NIGHT WHEEL of the secret room (owner 2026-12-14; pictures and table: docs/ROOM-NIGHT.md): the same wheel
   *  (geometry, prizes, motion) in its own pictures. They are measured in their own units, whose sector glass reaches
   *  420; `unit` turns them into the wheel's (RS 410), so every number below is copied from the table as it is. */
  night: {
    unit: 410 / 420,
    /** the night's own: its glass cells (the approved design: sapphire, amethyst, turquoise, plum, with constellations
     *  and gold edges), rim, lamps, hub, pointer and stand; its numbers, prizes, light and play are the day wheel's
     *  (owner 2026-12-14). The disc's ground under the glass, and the glass pictures in the slots of the day ones
     *  (catalog.sectorArt) */
    ground: "night5",
    /** the cells' volume, drawn into the disc by code (owner 2026-12-15: flat next to the rich room and the plump day
     *  cells): a gloss band across the upper glass, a soft shadow along the spokes, under the rim and round the hub, a
     *  faint light where the number stands. Radii are shares of the glass's radius; the night's tones stay. */
    volume: {
      gloss: { from: 0.5, peak: 0.76, to: 0.9, alpha: 0.3, color: "cyan1" },
      rim: { from: 0.8, alpha: 0.55 },
      hub: { to: 0.36, alpha: 0.5 },
      spoke: { w: 0.12, alpha: 0.5 },
      glow: { at: 0.5, r: 0.26, alpha: 0.22, color: "night1" },
      shade: "night5",
    },
    sectors: ["nw_sector_rose", "nw_sector_teal", "nw_sector_amber", "nw_sector_violet", "nw_sector_emerald", "nw_sector_indigo"],
    /** a gold edge between the cells, from the hub out to the glass's edge, its picture stretched to this width */
    divider: { art: "nw_divider", w: 30.6, from: 26, to: 410 },
    /** one constellation per cell, in turn a, b, dust, over the glass (turning with it): place in the cell, width; each
     *  twinkles between the alphas with its own period (spread over the range by `spread`), the dust also breathes */
    stars: {
      art: ["nw_const_a", "nw_const_b", "nw_dust"], at: [[-20, -353], [20, -353], [-20, -353]], w: 150,
      alpha: [0.2, 1], period: [1.1, 2.8], spread: 0.618, dust: { amp: 0.1, faster: 1.6 },
    },
    /** the whole ring with its 30 sockets, one straight up; it turns with the wheel. Its outer radius, and its inner
     *  edge (516 of the picture's 607 px): it covers the glass from there, so the prizes keep inside it */
    rim: { art: "nw_rim", w: 945.3, outer: 470, inner: 389 },
    /** the lamps sit in the sockets (k · 12° from the top, not between them as on the day rim), with a soft halo that
     *  only shows in the upper half of a lamp's level */
    /** `underPointer` (rad from the top): a lamp there is behind the pointer, and its light, drawn over everything, made the
     *  sapphire look see-through with a lamp inside (owner 2026-12-16) — such a lamp gives no light */
    lamps: { r: 429, off: "nw_bulb_off", on: "nw_bulb_on", w: 54, underPointer: 0.14, halo: { art: "nw_bulb_halo", w: 102.6, from: 0.5, k: 0.7 } },
    /** the hub and the pointer: the day parts' places and sizes (view.hubParts), these pictures; the prong is ONE claw
     *  put four times on its radius (hub units), at 45° + k · 90°, its open side to the centre */
    hubParts: {
      sun: ["nw_hub_sun", 252], ring: ["nw_hub_ring", 196], ruby: ["nw_hub_gem", 136], prong: ["nw_hub_prong", 50],
      crown: ["nw_pointer_crown", 44], frame: ["nw_pointer_frame", 104], pruby: ["nw_pointer_gem", 75], mount: ["nw_pointer_mount", 98],
    },
    prong: { r: 84, count: 4 },
    /** the pointer's pivot (night units: its parts stand where the day ones do around it) */
    pointerY: -484,
    /** the sapphire fills the frame's window (x 66–334, y 66–465 of its 397 × 555) a little over its edge, so the
     *  frame's painted night never shows under it: its pivot point's place (the day ruby's: dayY), and it turns with the frame (no lag) */
    gem: { y: 21, dayY: 2 },
  },
  draw: {
    if: {
      k1: 200, // t = atlasPiece(96, 200, (c) => blit(c, name, 0, 0, 96, 200));
      k2: 96, // t = atlasPiece(96, 200, (c) => blit(c, name, 0, 0, 96, 200));
      k3: 200, // t = atlasPiece(96, 200, (c) => blit(c, name, 0, 0, 96, 200));
      k4: 96, // t = atlasPiece(96, 200, (c) => blit(c, name, 0, 0, 96, 200));
    },
    freshState: {
      k1: 9, // theta: 0, omega: 0, z: 0, ptr: 0, ptrV: 0, tremble: 0, tense: 0, blur: 0
    },
    build: {
      k2: 0.8, // const res = Q[quality()].artRes === 2 ? 1.3 : quality() === "lite" ? 0.8
      k3: 1.3, // const res = Q[quality()].artRes === 2 ? 1.3 : quality() === "lite" ? 0.8
      k4: 0.04, // c.globalAlpha = 0.04;
      k5: 0.012, // c.arc(0, 0, RS + 1, -Math.PI / 2 - g.step / 2 - 0.012, -Math.PI / 2 + g.
      k6: 0.012, // c.arc(0, 0, RS + 1, -Math.PI / 2 - g.step / 2 - 0.012, -Math.PI / 2 + g.
      k9: 34, // const rh = RO + 34;
      k10: 0.875, // this.rim.texture = bakeCanvas(rh * 2, res * 0.875, (c) => {
      k11: 84, // const shade = c.createRadialGradient(0, 0, RO - 84, 0, 0, RO + 16);
      k12: 0.4, // for (const [r, al] of [[RO - 84, 0], [RO - 62, 0.3], [RO - 48, 0.72], [R
      k13: 0.72, // for (const [r, al] of [[RO - 84, 0], [RO - 62, 0.3], [RO - 48, 0.72], [R
      k14: 0.72, // for (const [r, al] of [[RO - 84, 0], [RO - 62, 0.3], [RO - 48, 0.72], [R
      k15: 48, // for (const [r, al] of [[RO - 84, 0], [RO - 62, 0.3], [RO - 48, 0.72], [R
      k16: 0.3, // for (const [r, al] of [[RO - 84, 0], [RO - 62, 0.3], [RO - 48, 0.72], [R
      k17: 62, // for (const [r, al] of [[RO - 84, 0], [RO - 62, 0.3], [RO - 48, 0.72], [R
      k18: 84, // for (const [r, al] of [[RO - 84, 0], [RO - 62, 0.3], [RO - 48, 0.72], [R
      k19: 84, // shade.addColorStop((r - RO + 84) / 100, rgba("ink5", al));
      k20: 84, // c.arc(0, 0, RO - 84, 0, Math.PI * 2, true);
      /** the outer shade ring reaches this far beyond the rim (wheel units) */
      shadeReach: 16,
      /** its two bright stops sit this far inside and outside the rim */
      shadeRimHalf: 2,
      k21: 6, // for (let m = 0; m < 6; m++) {
      k22: 0.002, // c.arc(0, 0, RO + 30, -Math.PI / 2 - Math.PI / 6 - 0.002, -Math.PI / 2 + 
      k23: 6, // c.arc(0, 0, RO + 30, -Math.PI / 2 - Math.PI / 6 - 0.002, -Math.PI / 2 + 
      k24: 0.002, // c.arc(0, 0, RO + 30, -Math.PI / 2 - Math.PI / 6 - 0.002, -Math.PI / 2 + 
      k25: 6, // c.arc(0, 0, RO + 30, -Math.PI / 2 - Math.PI / 6 - 0.002, -Math.PI / 2 + 
      k26: 30, // c.arc(0, 0, RO + 30, -Math.PI / 2 - Math.PI / 6 - 0.002, -Math.PI / 2 + 
      k27: 1500, // blit(c, "rim", -250, -RO, 500, 500 * (362 / 1500));
      k28: 362, // blit(c, "rim", -250, -RO, 500, 500 * (362 / 1500));
      k29: 500, // blit(c, "rim", -250, -RO, 500, 500 * (362 / 1500));
      k30: 500, // blit(c, "rim", -250, -RO, 500, 500 * (362 / 1500));
      k31: 250, // blit(c, "rim", -250, -RO, 500, 500 * (362 / 1500));
      k32: 78, // blit(c, "bulb_off", RB * Math.sin(a) - 39, -RB * Math.cos(a) - 39, 78, 7
      k33: 78, // blit(c, "bulb_off", RB * Math.sin(a) - 39, -RB * Math.cos(a) - 39, 78, 7
      k34: 39, // blit(c, "bulb_off", RB * Math.sin(a) - 39, -RB * Math.cos(a) - 39, 78, 7
      k35: 39, // blit(c, "bulb_off", RB * Math.sin(a) - 39, -RB * Math.cos(a) - 39, 78, 7
    },
    update: {
      /** the longest step of the frame's physics (s) */
      maxDt: 0.05,
      k1: 0.98, // const far = S.z < 0.98;
      k2: 0.95, // const hubA = 1 - smooth(0.55, 0.95, S.z);
      k3: 0.55, // const hubA = 1 - smooth(0.55, 0.95, S.z);
      k4: 9, // const beat = Math.exp(-Math.max(0, t - S.tickT) * 9);
      k5: 2.4, // const fast = Math.abs(S.omega) > 2.4;
      k6: 0.03, // if (fast) S.ptr = -Math.min(0.5, 0.2 + Math.abs(S.omega) * 0.03) * Math.
      k7: 0.2, // if (fast) S.ptr = -Math.min(0.5, 0.2 + Math.abs(S.omega) * 0.03) * Math.
      k8: 14, // this.opts.onTick?.(Math.min(1, Math.abs(S.omega) / 14));
      k9: 75, // if (S.tremble > 0) S.ptr = S.tremble + 0.035 * Math.sin(t * 75);
      k10: 0.035, // if (S.tremble > 0) S.ptr = S.tremble + 0.035 * Math.sin(t * 75);
      k11: 40, // if (S.spinning && Math.abs(S.omega) < 2.4 && u < 0.14) S.ptr += ((u / 0.
      k12: 0.46, // if (S.spinning && Math.abs(S.omega) < 2.4 && u < 0.14) S.ptr += ((u / 0.
      k13: 0.14, // if (S.spinning && Math.abs(S.omega) < 2.4 && u < 0.14) S.ptr += ((u / 0.
      k14: 0.14, // if (S.spinning && Math.abs(S.omega) < 2.4 && u < 0.14) S.ptr += ((u / 0.
      k15: 2.4, // if (S.spinning && Math.abs(S.omega) < 2.4 && u < 0.14) S.ptr += ((u / 0.
      k16: 8, // const soft = Math.abs(S.omega) > 2.4 ? 17 : 8;
      k17: 17, // const soft = Math.abs(S.omega) > 2.4 ? 17 : 8;
      k18: 2.4, // const soft = Math.abs(S.omega) > 2.4 ? 17 : 8;
      k19: 300, // S.ptrV += (-300 * S.ptr - soft * S.ptrV) * dts;
      k20: 5, // S.ptrV = -5;
      k21: 5, // this.twitchAt = t + 5 + Math.random() * 2;
      k22: 0.012, // const gf = S.blur / 0.012, n = Math.min(this.ghosts.length, Math.ceil(gf
      k23: 2.2, // const gsp = 0.0084 * 2.2 * (Math.sign(S.omega) || 1);
      k24: 0.0084, // const gsp = 0.0084 * 2.2 * (Math.sign(S.omega) || 1);
      k25: 0.45, // s.alpha = Math.min(1, gf - i) * (0.45 / (i + 1));
      k28: 99, // let tau = 99;
      k30: 12, // let l = idle ? 0.3 * Math.exp(-tau * 2.2) * Math.min(1, 12 * tau) : 0;
      k31: 2.2, // let l = idle ? 0.3 * Math.exp(-tau * 2.2) * Math.min(1, 12 * tau) : 0;
      k32: 0.3, // let l = idle ? 0.3 * Math.exp(-tau * 2.2) * Math.min(1, 12 * tau) : 0;
      k33: 0.45, // if (S.win === i) l += S.glow * 0.45;
      k34: 0.01, // if (S.tense > 0.01 && i === under) {
      k35: 0.3, // l += 0.3 * S.tense * smooth(1, 0, d);
      k36: 0.005, // this.sectorLight[i].visible = l > 0.005;
      k37: 1.6, // const u = mod(t * (0.3 + i * 0.011) + i * 0.283, 1.6);
      k38: 0.283, // const u = mod(t * (0.3 + i * 0.011) + i * 0.283, 1.6);
      k39: 0.011, // const u = mod(t * (0.3 + i * 0.011) + i * 0.283, 1.6);
      k40: 0.3, // const u = mod(t * (0.3 + i * 0.011) + i * 0.283, 1.6);
      k41: 262, // const r = 110 + u * 262;
      k42: 110, // const r = 110 + u * 262;
      k43: 0.42, // sh.alpha = Math.sin(Math.PI * u) * 0.42;
      k44: 99, // this.callTau[i] = idle ? tau : S.win === i ? t - S.winT : 99;
      k46: 0.16, // const tn = tau - 0.16;
      k47: 0.22, // const nn = tn < 0 ? 0 : tn < 0.22 ? outBack(tn / 0.22) : Math.exp(-5 * (
      k48: 5, // const nn = tn < 0 ? 0 : tn < 0.22 ? outBack(tn / 0.22) : Math.exp(-5 * (
      k49: 0.22, // const nn = tn < 0 ? 0 : tn < 0.22 ? outBack(tn / 0.22) : Math.exp(-5 * (
      k50: 0.22, // const nn = tn < 0 ? 0 : tn < 0.22 ? outBack(tn / 0.22) : Math.exp(-5 * (
      k51: 9, // const pop = (tau < 9 ? nn : 0) * NUM_POP + won;
      k52: 0.12, // P.put(num, 0, -g.numR - 4 * pop / NUM_POP * 0 - 4 * nn, (i % 2 ? 0.12 : 
      k53: 0.12, // P.put(num, 0, -g.numR - 4 * pop / NUM_POP * 0 - 4 * nn, (i % 2 ? 0.12 : 
      k55: 0.7, // drawRig(P, rigOf(p), tau, 1, t + i * 0.7);
      k56: 0.01, // this.halo.visible = far && hubA > 0.01;
      k57: 0.01, // if (far && hubA > 0.01) {
      k58: 0.12, // const k = (1 - 0.12 * (1 - hubA)) * HUBK;
      k59: 2.2, // const br = Math.sin(t * 2.2);
      k69: 0.03, // the whole hub beats on a tick: 1 + 0.02 * breath + 0.03 * beat
      k70: 0.02, // the whole hub breathes: 1 + 0.02 * sin(t * k59)
      k71: 0.45, // C.glowOn(0.1 + 0.1 * Math.sin(t * 3.5) + 0.45 * beat);
      k72: 3.5, // C.glowOn(0.1 + 0.1 * Math.sin(t * 3.5) + 0.45 * beat);
      k73: 0.1, // C.glowOn(0.1 + 0.1 * Math.sin(t * 3.5) + 0.45 * beat);
      k74: 0.1, // C.glowOn(0.1 + 0.1 * Math.sin(t * 3.5) + 0.45 * beat);
      k75: 1.5, // const lv = Math.pow(Math.max(0, Math.sin(t * 1.5 + an * 2)), 10);
      k76: 0.3, // C.put(H.stud, sx, sy, an, 1 + 0.3 * lv);
      k77: 0.03, // if (lv > 0.03) {
      k78: 0.3, // C.put(H.stud, sx, sy, an, 1 + 0.3 * lv);
      k79: 2.4, // C.translate(0, POINTER_Y + (S.mode === "idle" ? 2.2 * Math.sin(t * 2.4) 
      k80: 2.2, // C.translate(0, POINTER_Y + (S.mode === "idle" ? 2.2 * Math.sin(t * 2.4) 
      k81: 0.9, // C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * 
      k82: 0.12, // C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * 
      k83: 0.12, // C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * 
      k84: 1.7, // C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * 
      k85: 0.07, // C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * 
      k86: 5, // C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * 
      k87: 2.4, // C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * 
      k88: 0.8, // C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * 
      k89: 36, // C.put(H.crown, 0, -36 - 0.8 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)) - 5 * 
      k90: 18, // C.put(H.frame, 0, -18, 0, 1, 1, 0.5, 0);
      k91: 0.1, // const lag = S.ptr * 0.45 + 0.05 * Math.sin(t * 2.1), ps = 1 + 0.03 * Mat
      k92: 0.03, // const lag = S.ptr * 0.45 + 0.05 * Math.sin(t * 2.1), ps = 1 + 0.03 * Mat
      k93: 2.1, // const lag = S.ptr * 0.45 + 0.05 * Math.sin(t * 2.1), ps = 1 + 0.03 * Mat
      k94: 0.05, // const lag = S.ptr * 0.45 + 0.05 * Math.sin(t * 2.1), ps = 1 + 0.03 * Mat
      k95: 0.45, // const lag = S.ptr * 0.45 + 0.05 * Math.sin(t * 2.1), ps = 1 + 0.03 * Mat
      k96: 0.22, // C.put(H.pruby, 0, 2, lag, ps, ps, 0.5, 0.22);
      k97: 0.08, // C.glowOn(0.08 + 0.5 * pb);
      k98: 0.22, // C.put(H.pruby, 0, 2, lag, ps, ps, 0.5, 0.22);
      k99: 0.12, // C.put(H.mount, 0, -18, -S.ptr * 0.12, 1);
      k100: 18, // C.put(H.mount, 0, -18, -S.ptr * 0.12, 1);
      k101: 0.01, // b.visible = lampsVisible && this.lv[k] > 0.01;
      k102: 12, // if (far && hubA > 0.01) glint(-28 * HUBK, -30 * HUBK, 60 * Math.pow(Math
      k103: 1.3, // if (far && hubA > 0.01) glint(-28 * HUBK, -30 * HUBK, 60 * Math.pow(Math
      k104: 30, // if (far && hubA > 0.01) glint(-28 * HUBK, -30 * HUBK, 60 * Math.pow(Math
      k105: 28, // if (far && hubA > 0.01) glint(-28 * HUBK, -30 * HUBK, 60 * Math.pow(Math
      k106: 0.01, // if (far && hubA > 0.01) glint(-28 * HUBK, -30 * HUBK, 60 * Math.pow(Math
      k107: 1.9, // glint(-14, py + 14, 54 * Math.pow(Math.max(0, Math.sin(t * 1.9)), 10));
      k108: 54, // glint(-14, py + 14, 54 * Math.pow(Math.max(0, Math.sin(t * 1.9)), 10));
      k109: 14, // glint(-14, py + 14, 54 * Math.pow(Math.max(0, Math.sin(t * 1.9)), 10));
      k110: 14, // glint(-14, py + 14, 54 * Math.pow(Math.max(0, Math.sin(t * 1.9)), 10));
      k111: 1.9, // glint(16, py + 44, 30 * Math.pow(Math.max(0, Math.sin(t * 1.9 + 2)), 10)
      k112: 30, // glint(16, py + 44, 30 * Math.pow(Math.max(0, Math.sin(t * 1.9 + 2)), 10)
      k113: 44, // glint(16, py + 44, 30 * Math.pow(Math.max(0, Math.sin(t * 1.9 + 2)), 10)
      k114: 0.975, // const farA = 1 - smooth(0.8, 0.975, S.z);
      k115: 0.8, // const farA = 1 - smooth(0.8, 0.975, S.z);
      k116: 1.4, // glint(-24, py - 28, 90 * Math.pow(Math.max(0, Math.sin(t * 1.4 + 1)), 10
      k117: 90, // glint(-24, py - 28, 90 * Math.pow(Math.max(0, Math.sin(t * 1.4 + 1)), 10
      k118: 28, // glint(-24, py - 28, 90 * Math.pow(Math.max(0, Math.sin(t * 1.4 + 1)), 10
      k119: 24, // glint(-24, py - 28, 90 * Math.pow(Math.max(0, Math.sin(t * 1.4 + 1)), 10
      k120: 3.1, // glint(437 * Math.sin(an), -437 * Math.cos(an), sz * (0.55 + 0.45 * Math.
      k121: 0.45, // glint(437 * Math.sin(an), -437 * Math.cos(an), sz * (0.55 + 0.45 * Math.
      k122: 0.55, // glint(437 * Math.sin(an), -437 * Math.cos(an), sz * (0.55 + 0.45 * Math.
      k123: 437, // glint(437 * Math.sin(an), -437 * Math.cos(an), sz * (0.55 + 0.45 * Math.
      k124: 437, // glint(437 * Math.sin(an), -437 * Math.cos(an), sz * (0.55 + 0.45 * Math.
      k125: 1.5, // const lv = Math.pow(Math.max(0, Math.sin(t * 1.5 + an * 2)), 10);
      k126: 70, // if (lv > 0.03) glint(RB * Math.sin(an), -RB * Math.cos(an), 70 * lv);
      k127: 0.03, // if (lv > 0.03) glint(RB * Math.sin(an), -RB * Math.cos(an), 70 * lv);
      k128: 0.03, // this.tbeam.visible = S.tense > 0.03;
      k129: 64, // private callTau = new Float32Array(64);
    },
    lampLevels: {
      k1: 2.2, // S.chase += Math.max(2.5, Math.abs(S.omega) * 2.2) * dts;
      k2: 2.5, // S.chase += Math.max(2.5, Math.abs(S.omega) * 2.2) * dts;
      k3: 0.03, // const near = Math.min(k, 29 - k) <= 1 ? 0.3 + 0.7 * Math.exp(-(t - S.tic
      k4: 4.5, // const near = Math.min(k, 29 - k) <= 1 ? 0.3 + 0.7 * Math.exp(-(t - S.tic
      k5: 0.7, // const near = Math.min(k, 29 - k) <= 1 ? 0.3 + 0.7 * Math.exp(-(t - S.tic
      k6: 0.3, // const near = Math.min(k, 29 - k) <= 1 ? 0.3 + 0.7 * Math.exp(-(t - S.tic
      k7: 29, // const near = Math.min(k, 29 - k) <= 1 ? 0.3 + 0.7 * Math.exp(-(t - S.tic
      k8: 2.0944, // to = (0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.cos(k * 2.0944 + S.chase), 3
      k9: 0.7, // to = (0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.cos(k * 2.0944 + S.chase), 3
      k10: 0.3, // to = (0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.cos(k * 2.0944 + S.chase), 3
      k11: 3.2, // to = w < 1.3 ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(12 * w - 0.42 *
      k12: 0.8, // to = w < 1.3 ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(12 * w - 0.42 *
      k13: 0.2, // to = w < 1.3 ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(12 * w - 0.42 *
      k14: 0.42, // to = w < 1.3 ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(12 * w - 0.42 *
      k15: 12, // to = w < 1.3 ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(12 * w - 0.42 *
      k16: 0.8, // to = w < 1.3 ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(12 * w - 0.42 *
      k17: 0.2, // to = w < 1.3 ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(12 * w - 0.42 *
      k18: 1.3, // to = w < 1.3 ? 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.cos(12 * w - 0.42 *
      k19: 6, // to = 0.12 + 0.88 * Math.pow(0.5 + 0.5 * Math.cos(21 * t - 0.628 * k), 6)
      k20: 0.628, // to = 0.12 + 0.88 * Math.pow(0.5 + 0.5 * Math.cos(21 * t - 0.628 * k), 6)
      k21: 21, // to = 0.12 + 0.88 * Math.pow(0.5 + 0.5 * Math.cos(21 * t - 0.628 * k), 6)
      k22: 0.88, // to = 0.12 + 0.88 * Math.pow(0.5 + 0.5 * Math.cos(21 * t - 0.628 * k), 6)
      k23: 0.12, // to = 0.12 + 0.88 * Math.pow(0.5 + 0.5 * Math.cos(21 * t - 0.628 * k), 6)
      k24: 8.5, // const head = t * 8.5;
      k25: 30, // const d1 = mod(head - k, 30), d2 = mod(head + 15 - k, 30);
      k26: 15, // const d1 = mod(head - k, 30), d2 = mod(head + 15 - k, 30);
      k27: 30, // const d1 = mod(head - k, 30), d2 = mod(head + 15 - k, 30);
      k28: 3.2, // to = Math.min(1, 0.2 + 0.1 * Math.sin(1.3 * t + 0.42 * k) + Math.exp(-d1
      k29: 0.8, // to = Math.min(1, 0.2 + 0.1 * Math.sin(1.3 * t + 0.42 * k) + Math.exp(-d1
      k30: 3.2, // to = Math.min(1, 0.2 + 0.1 * Math.sin(1.3 * t + 0.42 * k) + Math.exp(-d1
      k31: 0.42, // to = Math.min(1, 0.2 + 0.1 * Math.sin(1.3 * t + 0.42 * k) + Math.exp(-d1
      k32: 1.3, // to = Math.min(1, 0.2 + 0.1 * Math.sin(1.3 * t + 0.42 * k) + Math.exp(-d1
      k33: 0.1, // to = Math.min(1, 0.2 + 0.1 * Math.sin(1.3 * t + 0.42 * k) + Math.exp(-d1
      k34: 0.2, // to = Math.min(1, 0.2 + 0.1 * Math.sin(1.3 * t + 0.42 * k) + Math.exp(-d1
      k35: 22, // this.lv[k] = approach(this.lv[k], to, 22, dts);
    },
    numberPiece: {
      k1: 900, // const font = (f: number) => `900 ${f}px ${fonts.display}, ${fonts.arabic
      k2: 0.64, // const unitK = l.unit === "%" ? 0.62 : 0.64;
      k3: 0.62, // const unitK = l.unit === "%" ? 0.62 : 0.64;
      k4: 0.04, // return a + (l.unit ? cv.measureText(l.unit).width + f * 0.04 : 0);
      k5: 0.52, // const room = (f: number) => (2 * ((g.numR - f * 0.52 - NUM_POP * f * 0.5
      k6: 0.52, // const room = (f: number) => (2 * ((g.numR - f * 0.52 - NUM_POP * f * 0.5
      k7: 1.2, // let F = 54 * Math.max(1, Math.min(1.2, g.wide));
      k8: 54, // let F = 54 * Math.max(1, Math.min(1.2, g.wide));
    },
    for: {
      k1: 0.97, // for (let i = 0; i < 12 && widthAt(F) * 0.86 > room(F); i++) F *= 0.97;
      k2: 0.86, // for (let i = 0; i < 12 && widthAt(F) * 0.86 > room(F); i++) F *= 0.97;
      k3: 12, // for (let i = 0; i < 12 && widthAt(F) * 0.86 > room(F); i++) F *= 0.97;
      k4: 0.86, // const sx = clamp01(Math.max(0.86, Math.min(1, room(F) / wOf)));
      k5: 0.3, // const pad = F * 0.3;
      k6: 1.25, // const w = wOf * sx + pad * 2, h = F * 1.25 + pad;
      k7: 0.76, // const cap = 0.76 * F;
      k8: 0.04, // x += c.measureText(txt).width + F * 0.04;
      k9: 0.7, // c.shadowColor = rgba("ink5", 0.7);
      k10: 8, // c.shadowBlur = 8;
      k11: 5, // c.shadowOffsetY = 5;
      k12: 54, // c.lineWidth = (12 * F) / 54;
      k13: 12, // c.lineWidth = (12 * F) / 54;
      k14: 54, // c.lineWidth = (5 * F) / 54;
      k15: 5, // c.lineWidth = (5 * F) / 54;
      k16: 1.5, // layer((s, x) => c.strokeText(s, x, base + 1.5));
      k17: 0.45, // const hl = c.createLinearGradient(0, base - cap, 0, base - cap * 0.45);
      k18: 0.7, // hl.addColorStop(0, rgba("white", 0.7));
    },
  },
  geoMath: {
    BSTEP: {
      k1: 15, // export const BSTEP = Math.PI / 15;
    },
    geometry: {
      k1: 8, // const wide = Math.tan(step / 2) / Math.tan(Math.PI / 8);
      k2: 8, // const [iconR, numR] = LAYOUT[n] ?? LAYOUT[8];
      k3: 12, // sw: (RS * G.swFrac * Math.tan(Math.PI / n)) / Math.tan(Math.PI / 12),
    },
  },
  curves: {
    /** a spring counts as still once what is left of its swing is under this share of the way (fx/curves.ts sprungRest) */
    springEps: 0.004,
    outBack: {
      k1: 1.9, // export const outBack = (u: number, c = 1.9): number => {
    },
  },
} as const;
