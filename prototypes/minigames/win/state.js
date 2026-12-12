// The win window's geometry and the state its parts share. makeWin makes one state object; the parts read and write it
// (the window element, the hero, the light, the running clock, the loops to kill on close).

/** Stage size, hero point and hero buffer size. The fx canvas reaches MX/MY past the stage on each side. */
export const W = 390,
  H = 700,
  CX = 195,
  HY = 226,
  HS = 250,
  MX = 60,
  MY = 170;

export function makeState(stage, art, DPR, REDUCED, TX) {
  return {
    stage,
    art,
    DPR,
    REDUCED,
    TX,
    /** the window element while it is open, null once it is gone */
    el: null,
    /** the fx canvas and its context */
    cv: null,
    x: null,
    /** the light of the show: rays, raysS (ray size), shine (band over the prize), flash, pull and charge (the build-up) */
    A: null,
    /** the hero (the prize): place, scale, turn, squash, alpha and how much it floats */
    h: null,
    /** seconds since the window opened */
    t: 0,
    /** the chest scene lies over the window: its clock runs on, nothing is drawn */
    hidden: false,
    /** idle loops and delayed calls, killed when the window closes */
    loops: [],
  };
}
