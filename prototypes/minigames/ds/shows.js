// The standards of the big moments: how strong a show is, decided in one table instead of inside each screen.
// To make every rare win longer, or turbo harder to reach, change a number here.

/**
 * The win show by rarity: 0 common · 1 rare · 2 epic · 3 legendary. The rarer the prize, the longer and richer the show.
 *   charge — seconds of build-up before the prize leaps out     rays, raysS — how bright and how wide the rays end up
 *   flash  — the hit of light at the landing (0…1)               rings — shock rings
 *   coins, conf — pieces thrown at the landing                   rain — coin showers afterwards
 *   count  — seconds the number runs                             shake — pixels the screen jolts
 *   salvo  — encore volleys                                      hold — seconds the lower lines wait when nothing is counted
 */
export const GRADE = [
  { charge: 0, rays: 0.5, raysS: 0.6, flash: 0, rings: 1, coins: 8, conf: 0, rain: 0, count: 0.45, shake: 0, salvo: 0, hold: 0 },
  { charge: 0, rays: 0.8, raysS: 0.86, flash: 0.2, rings: 1, coins: 22, conf: 14, rain: 0, count: 0.9, shake: 3, salvo: 0, hold: 0.15 },
  { charge: 0.6, rays: 1, raysS: 1, flash: 0.34, rings: 2, coins: 38, conf: 32, rain: 14, count: 1.5, shake: 5, salvo: 1, hold: 0.6 },
  { charge: 1.9, rays: 1, raysS: 1.2, flash: 0.75, rings: 4, coins: 80, conf: 70, rain: 50, count: 2.6, shake: 12, salvo: 5, hold: 2 },
];

/**
 * Turbo on the wheel: the player taps the spinning wheel to fill the bar; when it is full the bar bursts.
 *   taps — taps to fill the bar     seconds — how long the super-speed lasts
 *   stages — fill level (0…1) at which the bar moves to its second and third state (warm → red-hot)
 */
export const TURBO = { taps: 18, seconds: 2.6, stages: [0.34, 0.67] };
