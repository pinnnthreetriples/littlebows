import gsap from "gsap";

/** one object, not a list of them */
type One = object & { length?: never };

/** Ends the tweens of each of these objects (nothing is done for an absent one). Never `gsap.killTweensOf([a, b])`: GSAP 3.15 ends a tween
 *  of `a` alone at once only when it has begun, and one that has not (made in this very frame, delayed) begins after its object is
 *  destroyed, throws, and the whole game stands still. `tests/unit/tween-guard.test.ts` refuses a list.
 *  A tween made for several objects at once is not ended by this: `gsap.to([a, b])` before it begins, and one with a `stagger` never (once
 *  any tween with `overwrite` has run, GSAP passes over the rows that wait their turn). Keep such a tween and `kill()` it. */
export function stopTweens(...objects: (One | null | undefined)[]): void {
  for (const o of objects) if (o) gsap.killTweensOf(o);
}
