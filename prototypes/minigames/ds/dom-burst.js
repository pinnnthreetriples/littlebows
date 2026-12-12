// A burst of picture pieces thrown up out of a point: each piece is an <img> in a layer of the page, flies up and out,
// spins, falls under gravity, fades and is removed. For the pieces a canvas would be too much trouble for (a few dozen).
import { D, E } from "./tokens.js";
import { gsap } from "./env.js";

/**
 * burst(layer, options) — throw `count` copies of a picture out of a point.
 *   layer   — the element the pieces are put in: absolutely positioned at its top-left corner, nothing scaled
 *   image   — the picture's URL
 *   count   — how many pieces
 *   origin  — { x, y } in the layer's pixels: where they start
 *   power   — multiplies the speed (1 = normal)
 *   size    — [smallest width, random extra] in px
 *   speed   — [slowest, random extra] in px: how far a piece goes in its first flight
 *   time    — [shortest, random extra] in seconds: the life of one piece
 *   spread  — the angle of the fan around straight up, in radians
 *   fall    — px a piece drops below the top of its flight
 *   fade    — { before, duration }: the piece fades out `before` seconds ahead of the end of its life
 *   delay   — the most a piece may wait before it starts (each waits a random part of it)
 *   each    — called once for every piece thrown (a sound, for example)
 */
export function burst(
  layer,
  {
    image,
    count,
    origin,
    power = 1,
    size = [16, 18],
    speed = [140, 200],
    time = [1, 0.5],
    spread = 2.8,
    fall = 340,
    fade = { before: 0.2, duration: D.medium1 },
    delay = 0,
    each,
  },
) {
  const { x, y } = origin;
  for (let k = 0; k < count; k++) {
    const i = document.createElement("img");
    i.src = image;
    i.style.width = `${size[0] + Math.random() * size[1]}px`;
    layer.appendChild(i);
    const an = -Math.PI / 2 + (Math.random() - 0.5) * spread,
      v0 = (speed[0] + Math.random() * speed[1]) * power,
      dx = Math.cos(an) * v0,
      up = Math.sin(an) * v0,
      t = time[0] + Math.random() * time[1];
    gsap
      .timeline({ delay: delay ? Math.random() * delay : 0, onComplete: () => i.remove() })
      .fromTo(i, { x, y, scale: 0.3, rotation: 0 }, { x: x + dx, rotation: (Math.random() - 0.5) * 720, scale: 1, duration: t, ease: E.linear }, 0)
      .to(i, { y: y + up, duration: t * 0.42, ease: E.out }, 0)
      .to(i, { y: y + up + fall, duration: t * 0.58, ease: E.in }, t * 0.42)
      .to(i, { opacity: 0, duration: fade.duration }, t - fade.before);
    if (each) each(i);
  }
}
