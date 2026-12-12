// The chest has given everything: it settles, bows and sinks away under the cards, and the light of its burst steps back.
// Shared by the two ways the cards are laid out after the opening: the spread and the deck.
import { D, E } from "../../ds/tokens.js";
import { intro } from "../../ds/motion.js";
import { gsap, $ } from "../kit.js";

/** s: the opening's layers; liteY: where its light settles (behind the cards); downY: how far down the chest sinks. */
export function bowOut({ cw, cnt, shd, beams, pillar, ringo, ring2, dustr, ry, lite }, liteY, downY) {
  intro(gsap.to(cnt, { y: "+=26", scale: 0.6, opacity: 0, duration: D.medium3, ease: E.in, overwrite: true }));
  intro(
    gsap
      .timeline()
      .to(cw, { scaleX: 1.08, scaleY: 0.9, duration: D.medium1, ease: E.out }, 0.1)
      .to(cw, { y: downY, scaleX: 0.7, scaleY: 0.7, rotation: 7, duration: D.xlong1, ease: E.windup }, 0.28)
      .set(cw, { visibility: "hidden" })
      .add(() => cw.classList.add("gone")),
  );
  // the burst's own layers are spent: once they are out of sight they give their GPU layers back (they never come back)
  intro(
    gsap.to([shd, beams, pillar], {
      opacity: 0,
      duration: D.long1,
      onComplete: () => {
        for (const n of [shd, beams, pillar, ringo, ring2, dustr, $("#flash")]) n.style.willChange = "auto";
      },
    }),
  );
  intro(gsap.to(ry, { opacity: 0.5, duration: D.xlong1 }));
  intro(gsap.to(lite, { y: liteY, scale: 1.5, opacity: 0.3, duration: D.xlong3, ease: E.inOut }));
}
