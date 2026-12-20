// Pixi 8 draws a picture at alpha 0 all the same: it skips only what is invisible, not renderable or culled. A glow
// faded out, a vignette waiting for a tense moment, a flash between flashes still cost the GPU every pixel they cover —
// a full-screen vignette at alpha 0 was one whole screen of blending a frame (tests/perf/gpu.spec.ts, `hidden`).
// `skipWhenClear` makes a picture stop being drawn while it is so faint that no pixel of the screen can change: under
// 1/1024 a pixel moves by less than a quarter of one level of 255 (normal blend: dst + a·(src − dst); add: dst + a·src),
// so the picture on the screen is exactly the same. It uses `renderable`, not `visible`: the code that shows and hides the
// picture keeps `visible` to itself. Pictures only: Pixi's hit test skips what is not renderable, so never on something
// a finger presses.
import { Container } from "pixi.js";

/** alpha below which a picture changes no pixel of an 8-bit screen */
const CLEAR = 1 / 1024; // not-look: a quarter of one level of 255, the rounding of the screen's pixels

const own = Object.getOwnPropertyDescriptor(Container.prototype, "alpha") as PropertyDescriptor & { get(this: Container): number; set(this: Container, v: number): void };

/** From now on `c` is drawn only while its own alpha could change a pixel; returns it. */
export function skipWhenClear<T extends Container>(c: T): T {
  Object.defineProperty(c, "alpha", {
    configurable: true,
    enumerable: true,
    get(this: Container) {
      return own.get.call(this);
    },
    set(this: Container, v: number) {
      own.set.call(this, v);
      // toggled only when it crosses the line: a change of `renderable` makes Pixi rebuild the render list once
      const on = v >= CLEAR;
      if (this.renderable !== on) this.renderable = on;
    },
  });
  c.renderable = own.get.call(c) >= CLEAR;
  return c;
}
