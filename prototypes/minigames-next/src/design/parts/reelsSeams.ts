// «Барабаны»: the passages from one scene into the next (games/reels/greet.ts, `Machine.next`). Lengths are units of the stage 1170 wide, times s.
export const seamsLook = {
  /** The velvet opens on the reels after a prize's own scene and they greet the player: what it uncovers springs up, the inner reels first, from the top down as the cloth goes. `up`: how high, `lag`: a row after the
   *  one over it, `s`: how long one is at it, `big`: how much nearer it comes; when each reel begins, s after the velvet has begun to open: after a video as the clapper strikes the counter over them */
  greet: { up: 64, lag: 0.055, s: 0.34, big: 0.11, at: { film: [0.36, 0.25, 0.28, 0.38], sale: [0.31, 0.18, 0.21, 0.33], gears: [0.27, 0.14, 0.17, 0.29] } },
  /** the discount's velvet is off the reels so long after it has begun to open, s: from now on the emerald is heard */
  freeS: 0.5,
  /** a row goes on after a video or a discount: the greeting is most of its pause */
  next: 0.27,
  /** the won stars on their way into the wallet, hurried by a press while the gears wait for the last of them: so much quicker */
  stars: 2.2,
} as const;
