// How the window ends: a tap plays the rest of the show fast; a button closes it (words leave, the prize shrinks away),
// or, for «Открыть» with a chest scene, hands the prize over to that scene where it stands.
import { D, E } from "../ds/tokens.js";
import { gsap } from "../ds/env.js";
import { sfx } from "../ds/fx.js";

/** remove(): takes the window off the stage and stops its frame. */
export function wireClose(w, s, onClose, opener, remove, onLeave) {
  const { el, h, A, REDUCED } = w,
    { tl, q, all } = s;
  // impatient? a tap on the window plays the rest of the show fast
  el.addEventListener("pointerdown", () => {
    if (tl.progress() < 1) tl.timeScale(4);
  });
  // the words leave: buttons shrink away, the lines drop out from the bottom up, the ribbon flies up
  const wordsOut = () => {
    const body = [...all(".body > *")].filter((n) => !n.classList.contains("wx"));
    return gsap
      .timeline()
      .to([...all(".wb, .wx")], { scale: 0.7, opacity: 0, duration: D.medium1, ease: E.windup }, 0)
      .dropOut(body.reverse(), { y: 24, duration: D.medium2, stagger: 0.04 }, 0)
      .to(q(".rb"), { y: -110, scaleX: 0.6, opacity: 0, duration: D.medium4, ease: E.windup }, 0.04);
  };
  let closing = false;
  all(".wb, .wx").forEach((b) =>
    b.addEventListener("click", () => {
      if (closing) return;
      closing = true;
      const open = opener && b.dataset.a === "ОТКРЫТЬ" && !REDUCED;
      if (!open) {
        el.classList.add("out");
        onLeave?.(b.dataset.a);
      }
      tl.kill();
      w.loops.forEach((l) => l.kill());
      w.loops = [];
      // "Открыть": the window does not close. Its words leave, the prize stays where it is, and the chest scene takes over from that very spot
      if (open) {
        sfx.whoosh();
        // the prize glides to the middle of the screen while its words leave, and the chest falls onto it there: the scene
        // opens where it will stay, with room for the cards above it, and the picture never has to slide down afterwards
        const r = w.stage.getBoundingClientRect(),
          k = r.width / 390,
          y = Math.max(r.top + h.y * k, innerHeight * 0.5);
        wordsOut();
        gsap.to(h, { y: (y - r.top) / k, duration: D.medium3, ease: E.inOut });
        opener({
          x: r.left + h.x * k,
          y,
          swallow: (at) => {
            gsap.to(h, { s: h.s * 0.3, sy: 0.45, a: 0, float: 0, duration: D.short3, delay: at, ease: E.in });
            gsap.to(A, { rays: 0, duration: D.medium4, delay: at });
          },
          end: () => {
            if (w.el) remove();
          },
        });
        return;
      }
      const done = () => {
        if (!w.el) return;
        remove();
        onClose(b.dataset.a);
      };
      if (REDUCED) {
        gsap.to(el, { opacity: 0, duration: D.medium1, onComplete: done });
        return;
      }
      sfx.whoosh();
      wordsOut()
        .eventCallback("onComplete", done)
        .to(h, { s: h.s * 0.25, y: h.y - 30, a: 0, float: 0, duration: D.medium4, ease: E.windup }, 0.06)
        .to(A, { rays: 0, raysS: 0.4, duration: D.medium4, ease: E.in }, 0.06)
        .to(w.cv, { opacity: 0, duration: D.medium1 }, 0.3)
        .to(q(".dark"), { opacity: 0, duration: D.medium3, ease: E.inOut }, 0.26);
    }),
  );
}
