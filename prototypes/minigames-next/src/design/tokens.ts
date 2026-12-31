// THE single source of the look. Every colour, size, gap, radius, time, curve and layer of the game lives here
// (pictures: design/art.ts, things built from them: design/catalog.ts, fonts: design/fonts.ts).
// DOM gets these as CSS variables (design/css.ts), Pixi as text styles and numbers (design/pixi.ts), GSAP as seconds
// and ease names. A look value written anywhere else fails tests/unit/design-guard.test.ts (run by npm run build).

import { toBrand } from "./brand";
import { typeSet, type TextRole } from "./type-set";

/** Palette as drawn, 1 = lightest step of a family. Values are 0xRRGGBB. Names follow the old game's ds/tokens.css; a step
 *  nothing uses any more is taken out (2026-12-17), so a family may skip numbers.
 *  The game uses `palette` below: the same colours with every violet moved to the brand (design/brand.ts). */
const drawn = {
  white: 0xffffff,
  /** a picture at 70 % brightness (a tint): the old `.spin.off` glass */
  dim7: 0xb3b3b3,
  /** a picture at 55 % brightness: the tiles of games still to come */
  dim5: 0x8c8c8c,
  black: 0x000000,
  gold1: 0xfffbe0, gold2: 0xfffacd, gold3: 0xfff3b8, gold4: 0xffec96, gold5: 0xffe14d, gold6: 0xffd66b,
  gold7: 0xffbe50, gold8: 0xf4b93a, gold9: 0xffb81c, gold10: 0xe39a17,
  yellow2: 0xfffde0,
  orange1: 0xffecd6, orange2: 0xffc478, orange3: 0xffaa3c, orange4: 0xff8c50, orange5: 0xff8c14,
  orange7: 0xa04e00, orange8: 0x6e3200, orange9: 0x3a1a00,
  red1: 0xfff0f0, red2: 0xff9678, red3: 0xff8aa0, red5: 0xff5a8c, red6: 0xff3c78,
  red7: 0xff2d55, red8: 0xd4002f, red9: 0x7a2a10, red10: 0x6e1e3c, red11: 0x8a0a22,
  pink3: 0x7a1848,
  violet1: 0xeadcff, violet2: 0xd9c4ff, violet3: 0xbfa8ee, violet4: 0xa59cc8, violet5: 0x8a45ee,
  violet6: 0x6a6190, violet7: 0x8a2cf5, violet8: 0x6b4a9c, violet9: 0x6a35d8, violet10: 0x7a1fb0,
  violet11: 0x5c1e96, violet12: 0x36295f, violet13: 0x54107a, violet14: 0x3a108a, violet15: 0x2a2446, violet16: 0x320a6e,
  ink1: 0x501400, ink2: 0x5a0018, ink3: 0x1d1438, ink4: 0x3c0028, ink5: 0x280046, ink6: 0x140028, ink7: 0x1e0410,
  blue1: 0x5a5284, blue2: 0x0b3d8c, blue3: 0x06224f, blue4: 0x1c1836, blue5: 0x5aa0ff,
  night1: 0xb78aff, night2: 0x7827bc, night3: 0x351578, night4: 0x191052, night5: 0x09072b,
  /** the velvet behind the hats of «Сапёр» */
  velvet1: 0x2c2a82, velvet2: 0x171654, velvet3: 0x0c0b34,
  cyan1: 0xc8f7ff, cyan2: 0x63e9ff,
  green2: 0xb9ffd2, green3: 0x78ffaa, green4: 0x78ff8c, green5: 0x50e68c, green6: 0x35d97a,
  green8: 0x0b9a47, green10: 0x06512a, green11: 0x003c14,
  /** the turbo's carnival salute (confetti, energy orbs, screen edges, the button's word): crimson, lilac, turquoise,
   *  cream. Only the turbo uses them. */
  crimson1: 0xff3264, lilac1: 0xa44bff, teal1: 0x32e7da, cream1: 0xfff6d7,
} as const;

/** The secret room's night sky, the turbo's salute and the hats' velvet keep their own violets: they are their scenes' colours, not the UI's. */
const OWN_VIOLET = /^(night|lilac|velvet)/;
export const palette = Object.fromEntries(
  Object.entries(drawn).map(([k, c]) => [k, OWN_VIOLET.test(k) ? c : toBrand(c)]),
) as { readonly [K in keyof typeof drawn]: number };
export type ColorName = keyof typeof palette;

/** Roles: what a colour is for. New code uses a role when one fits. */
export const role = {
  pageBg: "violet13", // first paint and Telegram's bars
  focus: "gold5",
} as const satisfies Record<string, ColorName>;

/** Grid (SPEC §5): step 4, rhythm 8, 4 columns, margins 16 (12 under 360 wide), gutter 12. */
export const grid = {
  step: 4,
  margin: 16,
  marginNarrow: 12,
  narrowBelow: 360,
  gutter: 12,
  base: { w: 390, h: 844 },
  tabletColumn: 560,
  /** a window under this high is a low one (core/layout.ts `heightClass`) */
  lowBelow: 640,
} as const;

/** Spacing scale: multiples of the grid step only. */
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

export const radius = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, pill: 999 } as const;

/** Touch: targets at least 48×48, 8 apart; a finger that has gone more than `slop` px drags, it does not tap.
 *  `tone`: how high a tap sounds: `away` closes or goes back, `pick` chooses one of several */
export const touch = { min: 48, gap: 8, pressScale: 0.96, slop: 8, tone: { away: 0.8, pick: 1.15 } } as const;

/** The lamp button's three standard widths, CSS px (owner 2026-12-14: one scale, no size picked per screen): `wide` for a
 *  purchase, `main` for the one action of a sheet, `compact` for «понятно»-like answers. Its word is one size on all of them
 *  (design/type-set.ts `btn`) and has the same room on the glass (uiLook.lampButton.frame.word). */
export const cta = { wide: { w: 300 }, main: { w: 250 }, compact: { w: 200 } } as const;

/** Type roles of the DOM pages («no connection», the owner's tools) derived straight from
 *  design/type-set.ts so Pixi and DOM share one scale, one set of weights and one tracking rule. */
const domRole = (r: TextRole, line: number) => ({
  size: typeSet[r].size, line, family: typeSet[r].face, weight: typeSet[r].weight, track: typeSet[r].track,
});
export const type = {
  winHuge: domRole("win", 52),
  ribbon: domRole("big", 34),
  screenTitle: domRole("big", 34),
  sheetTitle: domRole("btn", 26),
  button: domRole("btn", 24),
  balance: domRole("num", 24),
  label: domRole("head", 20),
  body: domRole("name", 22),
  bodyStrong: domRole("name", 22),
  caption: domRole("text", 20),
  small: domRole("line", 16),
} as const;
export type TypeRole = keyof typeof type;
/** The smallest text anywhere: the one place of the minimum (legible.px and the sticker's minSize read it). */
export const minTextSize = 12;
/** Letters on the screen at every window size (owner 2026-12-15): never under `px` CSS px, never squeezed to fit harder
 *  than `squeeze`. A part drawn smaller than its 390 × 844 size on a small window (the 390 × 700 game stage, the
 *  profile's 390 column, the deck's card zone) gets its letters back up to `px` (ui/pixi/sticker.ts letterSize,
 *  `legibleScale`); at 390 × 844 nothing is under it, so nothing changes there. tests/e2e/matrix.spec.ts checks it. */
export const legible = { px: minTextSize, squeeze: 0.75 } as const;
/** The scale for a part whose smallest letters are `size` (own units): `scale`, or more if its letters would show under
 *  `legible.px` (the part grows past its share on a small window). */
export const legibleScale = (scale: number, size: number): number => (size * scale < legible.px ? legible.px / size : scale);

/** Durations in seconds. Actions take one of sixteen steps; ambient loops are deliberately out of step. */
export const time = {
  short1: 0.05, short2: 0.08, short3: 0.12, short4: 0.16,
  medium1: 0.2, medium2: 0.25, medium3: 0.3, medium4: 0.35,
  long1: 0.4, long2: 0.45, long3: 0.5, long4: 0.55,
  xlong1: 0.6, xlong2: 0.7, xlong3: 0.8, xlong4: 1.0,
  loop1: 1.2, loop2: 1.6, loop3: 1.8, loop4: 2.2, loop5: 2.4, loop6: 2.6, loop7: 2.8, loop8: 3.2,
  loop9: 3.6, loop10: 4, loop11: 5, loop12: 6,
  turn1: 34, turn2: 40, turn3: 50,
  /** press feedback (SPEC §5): down 80 ms, back 140 ms */
  pressDown: 0.08, pressUp: 0.14,
  /** scene change (one shared transition, core/nav.ts): the page's colour comes over the old scene in `sceneOut`, then
   *  goes off the new one in `sceneIn` (about as long as the cross-fade it replaced: 0.25 s out, the new one in from
   *  0.1 s for 0.35 s) */
  sceneOut: 0.16, sceneIn: 0.3,
  sheetIn: 0.35, sheetOut: 0.25,
} as const;
export type Time = keyof typeof time;

/** Curves as GSAP ease names. Enter with out, leave with in, loop with wave; pop overshoots, windup pulls back first. */
export const ease = {
  out: "power2.out",
  outStrong: "power3.out",
  in: "power2.in",
  inStrong: "power3.in",
  inOut: "power2.inOut",
  wave: "sine.inOut",
  linear: "none",
  pop: "back.out(1.7)",
  popStrong: "back.out(2.4)",
  windup: "back.in(1.7)",
  spring: "elastic.out(1,0.4)",
  bounce: "bounce.out",
} as const;
export type Ease = keyof typeof ease;

/** Stacking order of the whole page (Pixi layers and DOM overlays share it). */
export const z = {
  scene: 0, sceneFx: 10, hud: 20, dim: 30, sheet: 31, modal: 40, flight: 50, toast: 60, flash: 70, tele: 100,
} as const;

/** Performance budgets per scene kind (SPEC §4). */
export const budget = {
  lobby: { drawCalls: 25, fullscreenLayers: 3, filters: 0, jsP95: 4 },
  spin: { drawCalls: 40, fullscreenLayers: 4, filters: 1, jsP95: 6 },
  bigWin: { drawCalls: 70, fullscreenLayers: 6, filters: 2, jsP95: 8 },
  // what the graphics card may hold with the home or «Сапёр» open; the only place of these numbers (tests/e2e/budget.spec.ts and sapper.spec.ts
  // read them). Low is a 4 GB phone's level with High's sharp art since 2026-12-20 (quality.low): its budget is High's; Lite keeps 32
  textureMiB: { ultra: 86, high: 86, low: 86, lite: 32 },
  maxResolution: 2,
} as const;

/** Quality levels: what each may spend. Never touches readability, sizes, mechanic timings or results.
 *  `ghosts`: the wheel's motion-blur copies at full speed; `rays`: big fans of light, hoops of a blow that lie over one another in «Барабаны»; `soft`: big soft pictures (velvet, sky, rays) loaded at 1x
 *  while the rest of the art stays at 2x (the gold, the prizes, the buttons, the letters stay sharp). */
export const quality = {
  ultra: { resolution: 2, particles: 1, artRes: 2, lampsLit: 1, ghosts: 3, rays: 3, soft: [] as readonly string[] },
  high: { resolution: 2, particles: 0.7, artRes: 2, lampsLit: 1, ghosts: 3, rays: 3, soft: [] as readonly string[] },
  // Low is a 4 GB phone's level (Telegram's LOW and AVERAGE classes, a 720p Realme C51): the stage and the art as sharp as
  // High (1x art on its 2x screen smeared every gold edge, 2026-12-20); it saves on effects and on the big soft pictures
  low: { resolution: 2, particles: 0.35, artRes: 2, lampsLit: 1, ghosts: 1, rays: 2, soft: ["bg_far", "bg_frame", "bg_curtain", "nb_bg", "winrays", "rays_common", "rays_rare", "rays_epic"] as readonly string[] },
  // Lite (<= 2 GB or no WebGL2) keeps 1x art to stay inside the 32 MiB texture budget, while keeping stage and text
  // resolution at 2 so letters, vectors and UI edges stay sharp instead of upscaling a 1x canvas on 2x screens.
  lite: { resolution: 2, particles: 0.25, artRes: 1, lampsLit: 1, ghosts: 1, rays: 2, soft: [] as readonly string[] },
} as const;
export type Quality = keyof typeof quality;

/** Telegram haptics per event (SPEC §5). */
export const haptics = {
  press: { kind: "impact", style: "light" },
  spinStart: { kind: "impact", style: "medium" },
  tick: { kind: "selection" },
  tap: { kind: "impact", style: "light" },
  /** «Тапай, заводи»: the taps grow under the finger; a small part clacks into its place */
  tapHard: { kind: "impact", style: "medium" },
  tapTop: { kind: "impact", style: "rigid" },
  clack: { kind: "selection" },
  big: { kind: "impact", style: "heavy" },
  land: { kind: "impact", style: "heavy" },
  win: { kind: "notification", style: "success" },
  error: { kind: "notification", style: "error" },
} as const;
export type HapticEvent = keyof typeof haptics;

export const hex = (c: ColorName): string => "#" + palette[c].toString(16).padStart(6, "0");
export const rgba = (c: ColorName, a = 1): string => {
  const v = palette[c];
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
};
