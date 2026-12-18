// The one spotlight light of the game (owner 2026-12-17: the same everywhere, as on the loading page; then: dimmer): the painted beam
// (art boot_beam) leaves the middle of the lamp's glass and reaches `len` × as far as where the lamp aims, at `alpha`.
// Where it falls lies a pool of light: an ellipse of these colour stops ([position 0..1, colour, alpha]), at `lit` when
// the beam is on its aim and `dark` when it is not (the loading page's lamps chase a star), `w` × `h` of the beam's length
// (the loading page's pool under a beam on the star), drawn `size` px. Used by the loading page (design/boot-css.ts,
// the loading page's second variant) and the chest stage (games/chest/scenery.ts).

export const spotlightLook = {
  beam: { alpha: 0.55, len: 1.3 },
  pool: { stops: [[0, "gold6", 1], [0.55, "gold7", 0.4], [1, "gold7", 0]], lit: 0.55, dark: 0.2, w: 0.32, h: 0.068, size: 128 },
} as const;
