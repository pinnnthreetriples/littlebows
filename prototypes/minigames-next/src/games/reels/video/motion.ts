// The run of what whirls and comes to a stand: speeds up evenly, goes evenly, slows down evenly.
/** The share of the way at `u` (0..1): `a` of the time it speeds up, `b` of it it slows down. */
export function drive(u: number, a: number, b: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const v = 1 / (1 - (a + b) / 2);
  if (u < a) return (v * u * u) / (2 * a);
  return u < 1 - b ? v * (u - a / 2) : 1 - (v * (1 - u) * (1 - u)) / (2 * b);
}
/** goes with the finger, less and less past `most` */
export const soft = (v: number, most: number, k: number): number => {
  const a = Math.abs(v), over = a - most;
  return over <= 0 ? v : Math.sign(v) * (most + (k * over) / (1 + over / most));
};
