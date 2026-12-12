// Prize rigs: every prize is assembled from separately drawn parts and each part has its own motion.
// draw(ctx, pi, tau, a, t): pi = prize index, tau = seconds since this prize was "called" (99 = at rest),
// a = 0..1 how much life to show (0 = frozen rest pose), t = running time for idle motion.
// The prize is drawn around (0,0) in a box of about 160 px. The rigs themselves live in ds/rigs/ by family.
import { makeKit } from "./rigs/kit.js";
import { shopRigs } from "./rigs/shop.js";
import { boxRigs } from "./rigs/boxes.js";
import { starRigs } from "./rigs/stars.js";

export function makeRigs(art, DPR) {
  const kit = makeKit(art, DPR);
  const { clapper, tag, ticket, stack } = shopRigs(kit),
    { chest, emptybox } = boxRigs(kit),
    { starticket, star1, star3, heap } = starRigs(kit);
  const RIGS = [
    (c, u, a, t) => clapper(c, u, a, t),
    (c, u, a, t) => ticket(c, u, a, t, true),
    (c, u, a, t) => tag(c, u, a, t, false),
    emptybox,
    stack,
    (c, u, a, t) => ticket(c, u, a, t, false),
    (c, u, a, t) => tag(c, u, a, t, true),
    chest,
    starticket,
    star1,
    star3,
    (c, u, a, t) => heap(c, u, a, t, false),
    (c, u, a, t) => heap(c, u, a, t, true),
  ];
  // the miss sector (3) shows the same empty gift box as the "Не повезло" screen, a small one, so the two read as one thing
  const SCALE = [1.24, 1.16, 1.2, 0.98, 1.18, 1.22, 1.24, 0.98, 1.22, 1.1, 1.08, 1.02, 1.12]; // 8 star ticket, 9 one star, 10 three stars, 11 heap of star coins, 12 jackpot heap
  function draw(ctx, pi, tau, a, t) {
    ctx.save();
    if (pi === 7) ctx.translate(0, -6);
    if (pi === 3) ctx.translate(0, -8);
    ctx.scale(SCALE[pi], SCALE[pi]);
    RIGS[pi](ctx, tau, a, t);
    ctx.restore();
  }
  return { ready: kit.ready, draw, drawBox: emptybox };
}
