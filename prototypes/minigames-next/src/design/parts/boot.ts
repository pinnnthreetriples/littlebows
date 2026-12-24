// The loading screen «the room's light comes up» (owner 2026-12-18: «сначала вообще все темно и до яркого света, как будто
// свет в комнате включают, только постепенно, по мере загрузки»): the home's own foyer (backdropLook.stage: the curtain and the
// gold portal, the same two files, the same place on the screen) with its bulbs lit, under one layer of darkness. The dark
// thins as the game really loads; at full light the screen is the home's backdrop and fades away onto the game: nothing jumps.
// It lives in the page itself (tools/boot-page.ts → index.html), so it is there before the game's script. Every value of its
// look is here; its CSS is design/boot-css.ts.
export const bootLook = {
  /** the two pictures' size (art/bg_curtain.jpg, art/bg_portal.png) */
  pic: { w: 922, h: 1652 },
  /** the wheel's middle on the home, as a share of the height: where the scene is hung in a window the game has not been
   *  opened in yet (after that the loading screen hangs it where the home had it: `keep`). A tall window (a phone), one
   *  lower than `squatBelow` heights per width (a desktop pane, a tablet: the home's wheel stands higher there), one lying
   *  on its side. Measured on the home 2026-12-20: 0.397 / 0.32–0.33 / 0.46; tests/e2e/boot-handoff.spec.ts keeps them
   *  honest when the home's layout changes (a first opening may slide only a little) */
  /*  whole: a phone where Telegram gives the game the whole screen: its buttons push the home down a little (measured
   *  2026-12-23 on 13 phones: 0.401–0.413; on a short one, under `shortBelow` heights per width, 0.42–0.44) */
  focusY: { portrait: 0.4, squat: 0.33, squatBelow: 1.7, landscape: 0.46, whole: { tall: 0.408, short: 0.44, shortBelow: 1.9 } },
  /** where the home had the scene the last time, kept by the loading screen under this name for the same window size;
   *  the two places closer than `near` px are one place (no slide at the end); a kept place farther than `far` px from
   *  the usual one of the window is not believed */
  keep: { key: "lb.foyer", near: 0.5, far: 120 },
  /** Telegram's sheet on a phone is at least this share of the screen's width; it then grows to the whole screen, and the
   *  scene is hung for that from the start (a narrower window is a split screen: it stays as it is) */
  sheetW: 0.9,
  /** the light's way, as shares of the loading: where each step of the start stands (0 is the full dark, 1 the full light) */
  /*  (the language and the engine come in the first second: they give only a little light, so the start stays dark; most of
   *  the way is the pictures) */
  steps: { start: 0, lang: 0.08, gl: 0.16, pics: 0.26, home: 1 },
  /** between two steps it goes on toward the next, with the pictures that have come or by itself with this time constant (s): this
   *  share of the way at most, so the last of the light waits for the game */
  creep: { share: 0.9, tau: 4.5, everyMs: 120 },
  /** the dark: its colour, and how long the light takes to catch up with the loading's way (s): the light only ever grows,
   *  evenly, with no steps */
  /*  from: how dark the room is at the start (the dark layer's alpha): the stage is seen dimly from the first moment, the bulbs
   *  bring the rest (owner 2026-12-18: «сильно темно, надо чтобы начиналось с 5 кадра» — the frame with this much light); atCap:
   *  how dark when the chase has lit its share (the full light comes with the game) */
  dark: { color: "night5", from: 0.79, atCap: 0.3 },
  /** the chase on the browser's own clock (it goes on while the game's script holds the page): a usual loading's time (ms), the
   *  share of the bulbs it lights by itself (the rest wait for the game), how far behind the loading it may be before it runs
   *  fast times faster (ms), how far ahead (share of its time) before it slows to slow; it starts when the stage's pictures are shown, or after artWaitMs anyway */
  chase: { ms: 4500, cap: 0.85, catchMs: 300, fast: 3, slow: 0.4, ahead: 0.3, artWaitMs: 1500 },
  /** the bulbs of the portal (the home draws them too): size (share of the picture's width), how many groups twinkle apart,
   *  the dip of the twinkle (alpha), its period (s); they shine over the dark and come on one pair after another with the
   *  loading (owner 2026-12-18: «лампочки включались постепенно по мере загрузки»): the garland on top first, from its middle out
   *  (it is what a phone shows best), then the arch, then down the pillars; each one pops on in popS from popFrom of its size,
   *  with a halo of halo times its size while the room is dark (back to the home's size in haloS, over the last of the light); when the game is up, the ones the chase has not reached come on
   *  one pair every everyMs, or sooner after one another so that all are lit in end.litMs */
  bulb: { w: 0.105, groups: 3, twinkle: 0.62, twinkleS: 2.6, popS: 0.3, popFrom: 0.4, everyMs: 60, halo: 1.35, haloS: 0.6 },
  /** the lost connection (the «no connection» screen over the loading scene): the light goes out under this veil (alpha, s) */
  lost: { veil: 0.82, fadeS: 0.6, z: 10 },
  /** nothing of the game came for `afterS` seconds: the same dark scene with «Игра не загрузилась» and «ПОВТОРИТЬ» (the look of the «no
   *  connection» screen, which comes with the script; sizes in px) */
  stuck: { afterS: 15, againMs: 5000, title: 26, text: 16, btn: { size: 18, h: 52, padX: 28 }, gap: 16, pad: 24, textW: 300, textAlpha: 0.85, faces: "Unbounded,system-ui,sans-serif" },
  /** the end: at least this long between the last signal and the fade (the light reaches its full, ms), how long the last of the
   *  light takes at most (ms; owner 2026-12-23: as smooth as before, but sooner), the fade of the screen (s), the slide to the home's place (s) */
  /*  (the fade is a blink: the screen is the home's own backdrop by then, and the home's parts come in after it has gone.
   *  A slow fade showed the whole finished home through it, like a ghost: owner's recording 2026-12-20) */
  end: { holdMs: 700, litMs: 1100, fadeS: 0.12, slideS: 0.3 },
  /** the two pictures together, 48 px wide: what the first moment shows, blurred (px), until both have come */
  previewBlur: 7,
  preview: "data:image/webp;base64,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",
} as const;
