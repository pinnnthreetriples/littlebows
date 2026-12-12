// The big value of the window: its drawn letter row, the count-up from zero and the slam when it lands.
import { D, E } from "../ds/tokens.js";
import { gsap } from "../ds/env.js";
import { motion } from "../ds/motion.js";
import { sfx, hap } from "../ds/fx.js";

/** s.setVal(v, digits): draws the value v (digits = only the number, while it runs). Shows the full value at once. */
export function value(w, s) {
  const { c, q } = s;
  s.val = null;
  s.setVal = (v, digits) => {
    if (!w.el) return;
    s.val = w.TX.row(digits && c.num ? c.num(v) : c.tpl(v), "gold", { fit: 320 });
    q(".val span").replaceChildren(s.val.el);
  };
  if (c.value) s.setVal(c.count);
}

/** On the timeline: the number runs up as a whole, then its letters land one by one and keep a slow wave. */
export function countUp(w, s, t0) {
  const { c, q, tl, G, res, setVal } = s,
    { TX } = w,
    o = { v: 0 },
    span = q(".val span"),
    disc = res.kind === "discount",
    run = c.count > 1 ? G.count : 0.22;
  let last = -1;
  if (disc) setVal(c.count);
  else setVal(0, true);
  if (disc) tl.slamIn(q(".val"), { from: 2.4, duration: D.medium3 }, t0 + 0.3);
  else tl.popIn(q(".val"), { from: 0.3, duration: D.long1 }, t0 + 0.3);
  if (!disc)
    tl.to(
      o,
      {
        v: c.count,
        duration: run,
        ease: E.out,
        onUpdate: () => {
          const v = Math.max(0, Math.round(o.v));
          if (v !== last) {
            last = v;
            setVal(v, true);
            sfx.count(v / c.count);
            motion.bump(span, { from: 1.2, duration: D.short4, ease: E.out });
          }
        },
      },
      t0 + 0.36,
    );
  tl.call(
    () => {
      setVal(c.count);
      const val = s.val;
      TX.slam(val);
      motion.bump(val.el, { from: Math.min(1.7, 374 / Math.max(1, val.width)), duration: D.short4, ease: E.inStrong, overwrite: true });
      sfx.slam();
      hap("medium");
      gsap.fromTo(w.A, { flash: 0.1 }, { flash: 0, duration: D.long1, ease: E.out });
      gsap.fromTo(w.el, { y: 5 }, { y: 0, duration: D.long1, ease: E.springStrong });
      w.loops.push(TX.shine(val, { delay: 0.9, rest: 1.3, each: 0.06, lift: 6 }));
      w.loops.push(TX.live(val, { delay: 0.8, amp: 9, rot: 2.4, dur: 0.8, phase: 0.12 }));
      w.loops.push(gsap.to(q(".val span"), { scale: 1.035, duration: D.loop1, ease: E.wave, yoyo: true, repeat: -1, delay: 0.9 }));
    },
    null,
    disc ? t0 + 0.6 : undefined,
  );
}
