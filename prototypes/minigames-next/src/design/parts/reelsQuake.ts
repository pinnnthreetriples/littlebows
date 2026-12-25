// How hard the whole theatre of «Барабаны» jumps at a blow (games/reels/quake.ts). Units of the stage 1170 wide, seconds, radians a second.
export const quakeLook = {
  /** the ring: down and up, from side to side; how fast it dies; how much of it goes to the side; under `rest` it is over */
  w: [88, 114], damp: 11, side: 0.35, rest: 0.4,
  /** the picture grows by a blow's units over so many, so that no edge comes in */
  grow: 1250, /** the height the spin's eye comes nearer to (eye.ts), units under the arch's top: between the crest and the console's foot */ eyeY: 1180,
  /** the console stands on the screen's edge: no blow and no eye pushes it farther under it than this, units: its lowest row of buttons is never cut; the harder, the nearer to that. Under it there is so much more of its foot */
  foot: { room: 26, more: 60 },
  /** a blow from so strong on holds the picture still first, s */
  stop: { from: 26, s: 0.066, /** the last blow of the quick mode: two frames */ brief: 0.03 },
  /** how strong each blow is: the four reels, the last one after the wait, all the winners at once, the titles of the three big wins, the crown, the sum in the counter */
  /** the quick mode, a spin of a row: so much of it */
  quick: 0.6,
  at: { launch: 9, clap: 15, reels: [10, 13, 18, 30], /** those a tap has thrown down strike as one; wound to the top: so much harder */ slam: 28, wound: 1.5, tense: 26, win: 18, titles: [28, 36, 48], crown: 30, sum: 14, /** the winding: a tap (unwound, wound), a stage, it bursts, its key falls in, it dives into the ruby (`weak`: not wound to the top) */ wind: { tap: [7, 14], stage: 17, burst: 20, key: 25, dive: 14, weak: 12 } },
} as const;
