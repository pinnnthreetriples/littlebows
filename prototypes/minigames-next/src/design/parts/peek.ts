// The blurred preview of a won video («предпоказ», owner's idea 2026-12-17; chosen 2026-12-18): a few moments of the
// very video the player won, strongly blurred (6 px on 160 × 160: the owner's choice), shown in a small film window. The
// window is drawn in layers, each alive: its light behind, the gold rim, the dark film with the perforations that run as
// the frames go, the picture, a vignette, the flicker of the lamp, a glint on the corner, the ▶ that breathes. Where it
// stands: on the card of the deck (it turns over like the clapper and shows its back) and above the newbie's three
// chests. Every value of its look lives here. Sizes in px of the window's host; seconds.

export const peekLook = {
  /** a part at its full size */
  unit: { x: 1, y: 1 },
  /** the frame sheet the bot makes of a video: `cols` × rows cells of `cell` px, `frames` in all, `moments` cuts of
   *  equal length (the film jumps between them), played at `fps` */
  sheet: { cell: 160, cols: 6, frames: 24, moments: 3, fps: 10 },
  /** the owner's own cut (screens/editor/peekStudio.ts, services/peek_cut.py CUSTOM_CELL): up to 120 frames, so smaller cells */
  ownSheet: { cell: 96 },
  /** the window, for a box of size S (its outer edge): the rim `rimK` of S thick (never under `rimMin`), its corners
   *  `rK` of S; the film's perforation strips `stripK` of S wide at both sides, a hole every `pitchK` of S, a hole
   *  `holeW` × `holeH` of the strip / the pitch; the picture between them is cut from the middle of the cell */
  film: {
    rimK: 0.04, rimMin: 2, rK: 0.09, fill: "ink6", fillAlpha: 0.96, /** the fill begins so deep in the rim (1: at its inner edge) */ under: 0.9,
    /** the rim's gold, top-left to bottom-right, and a fine dark line inside it (`inner` × the rim) */
    rim: [[0, "gold1"], [0.35, "gold4"], [0.7, "gold7"], [1, "gold3"]], rimIn: "gold9", inner: 0.35,
    stripK: 0.11, pitchK: 0.12, holeW: 0.5, holeH: 0.55, holeR: 0.25, strip: "ink5", hole: "gold9", holeAlpha: 0.55,
    /** the light behind the window: `k` × S, its alpha breathing between `lo` and `hi` every `period` */
    halo: { tint: "gold3", k: 1.9, alpha: 0.55, lo: 0.8, hi: 1.05, period: 1.6 },
    /** the dark edge over the picture */
    vignette: 0.85,
    /** the lamp's flicker: an added light of `lo`..`hi` alpha, a new value with every frame */
    flicker: { tint: "cream1", lo: 0, hi: 0.06 },
    /** the film steps one frame: the strips' holes move one hole down in `phases` steps within the first `stepK` of
     *  the frame; between the moments it jumps `jumpK` of S up and settles in `jumpT` s, with a flash of `flash` alpha */
    phases: 4, stepK: 0.5, jumpK: 0.07, jumpT: 0.12, flash: 0.35,
    /** the ▶ of the clapper in the top-right corner: `k` × S wide, its middle `at` × S from the window's middle; it
     *  breathes `lo`..`hi` every `period` */
    play: { k: 0.2, at: { x: 0.31, y: -0.31 }, lo: 0.75, hi: 1, period: 1.2 },
    /** a glint on the top-left corner: `k` × S, every `period` s, lit for `on` of it */
    glint: { k: 0.42, at: { x: -0.4, y: -0.4 }, period: 2.4, on: 0.35 },
    /** it comes: from `from` of its size, `t` s; it goes: `out` s */
    in: { from: 0.3, t: 0.4, rot: -8 }, out: { t: 0.25, to: 0.4 },
  },
  /** a video without a piece in «Барабаны»: `n` blurred pictures of their own, `s` seconds each */
  stock: { n: 5, s: 0.95 },
  /** on a card of the deck: the clapper turns over (`turn` s each half), its back is the window `k` × the card's width,
   *  at the clapper's place; it shows the whole piece, `show` s at least, then turns back. A tap that moved less than `slop` px shows it again.
   *  The card's light flashes `flash` at each turn; `sparks` glints fly at the turn's middle */
  card: { turn: 0.2, show: 2.4, k: 0.66, slop: 8, flash: 0.75, sparks: { n: 6, k: 0.6 }, lift: 6, delay: 0.15 },
  /** the newbie's three chests (games/chest/trio.ts) */
  trio: {
    /** a window above a chest: `k` × the chest's drawn width, its middle `lift` × the chest's size above the chest's
     *  middle */
    k: 0.8, lift: 0.74,
    /** a chest tapped before the pieces have come waits for them at most `wait` s (they load as the chests come in; a
     *  tap that did not wait had no preview and no «ЗАБРАТЬ ВСЕ»: owner 2026-12-20); a piece still missing then is none */
    wait: 2.5,
    /** the player's own video over the open chest: `own` × the row's width (at most `ownMax`), `ownLift` × the chest's
     *  size above it; it comes `ownAt` s after the burst, shows `show` s and sinks into the chest. A longer piece
     *  shows for `showMax` s at most (the two others wait for it): a bit of each of its moments */
    own: 0.4, ownMax: 150, ownLift: 0.3, ownAt: 0.35, show: 2.4, showMax: 4,
    /** the two others crack open: `crackLap` s before the own piece is gone, one after another `lag` s; the
     *  chest frets `fret` s; a light fans up out of the lid's seam (`seam` × the size above the chest's middle), `k` × the
     *  size tall, `w` × wide, its alpha `alpha` breathing `lo`..`hi` every `period` */
    crackLap: 1, lag: 0.25, fret: 0.45, leak: { k: 1.1, alpha: 0.55, lo: 0.7, hi: 1, period: 1.4, w: 0.7, seam: 0.12 },
    /** the offer comes `offerAt` s after the crack */
    offerAt: 0.6,
  },
} as const;
