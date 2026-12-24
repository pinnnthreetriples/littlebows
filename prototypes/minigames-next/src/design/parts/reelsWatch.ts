// The look of the antique watch of «Тапай, заводи» (games/reels/windWatch.ts): where its hands stand, how it is pressed in by a tap, how fast the hands run. Units of the stage 1170 wide,
// times in s, turns in rad.
type Pair = readonly [number, number];

export const watchLook = {
  /** across; so many numerals: each tap that counts lights one */
  ring: 700, numerals: 12, numeralR: 268,
  /** it is thrown up out of the stone, faster and faster, and strikes its place; it goes back into the stone */
  from: 0.16, inS: 0.24, rise: 1.7, slam: 4, outS: 0.32, away: 0.2,
  /** a tap presses it straight in, never aside: by so much of its size (unwound, wound); its spring */
  press: [0.045, 0.075] as Pair, spring: { stiff: 1500, damp: 26 },
  /** rounds a second of the minute hand: at rest, wound; what a tap throws on; how soon it follows; the hour hand is so many times slower */
  hands: { rest: 0.25, top: 8, kick: 2.4, rate: 7, damp: 6, hour: 4, breathS: 0.2 },
} as const;
