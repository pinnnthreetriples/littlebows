// The words of the window enter after the prize: the ribbon unfurls with the title, the value counts up, then the lower
// lines, the badge and the buttons; afterwards everything keeps a quiet idle motion. Not played under reduced motion.
import { D, E } from "../ds/tokens.js";
import { gsap } from "../ds/env.js";
import "../ds/motion.js"; // registers the named effects on timelines (tl.fadeIn, tl.ringOut)
import { sfx } from "../ds/fx.js";
import { countUp } from "./count.js";

export function entrance(w, s, RB) {
  const { TX } = w,
    { tl, c, res, q, all, won, G, d0, title, name, labels } = s,
    loops = w.loops;
  const t0 = won ? 0.62 : 0.35;
  RB.tail = 0;
  RB.star = 0;
  tl.to(RB, { tail: 1, duration: D.long4, ease: E.popStrong }, t0 + 0.22).to(RB, { star: 1, duration: D.long2, ease: E.popMax }, t0 + 0.5);
  tl.fromTo(
    q(".rb"),
    { opacity: 0, scaleX: 0.3, scaleY: 0.7 },
    { opacity: 1, scaleX: 1, scaleY: 1, duration: D.long2, ease: E.outStrong },
    t0,
  ).fromTo(q(".rb"), { y: -90 }, { y: 0, duration: D.xlong1, ease: E.pop }, t0);
  tl.set(title.letters, { opacity: 0 }, 0).add(TX.stamp(title), t0 + 0.3);
  loops.push(TX.shine(title, { delay: d0 + t0 + 1.6, rest: 1.5, each: 0.05, lift: 3.5 }));
  loops.push(TX.live(title, { delay: d0 + t0 + 1.2, amp: 8, rot: 2.5 }));
  if (q(".val")) countUp(w, s, t0);
  // the lower lines and the buttons wait for the number to land; with no number they wait as long as the grade says
  const tD = t0 + (won ? (q(".val") && c.count > 1 && res.kind !== "discount" ? Math.max(0, 0.36 + G.count + 0.12 - 0.5) : G.hold) : 0);
  tl.set(q(".pn"), { opacity: 1 }, tD + 0.5)
    .fromTo(all(".pn .orn b"), { scaleX: 0 }, { scaleX: 1, duration: D.long3, ease: E.outStrong }, tD + 0.5)
    .fromTo(q(".pn .orn img"), { scale: 0, rotation: -180 }, { scale: 1, rotation: 0, duration: D.xlong1, ease: E.popStrong }, tD + 0.5)
    .fromTo(all(".pn > .ln"), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: D.long1, stagger: 0.09, ease: E.outStrong }, tD + 0.62)
    .fromTo(all(".wb"), { opacity: 0, scale: 0.6, y: 18 }, { opacity: 1, scale: 1, y: 0, duration: D.long3, stagger: 0.09, ease: E.pop }, tD + 0.78);
  if (!c.qty && q(".wx"))
    tl.fromTo(
      q(".wx"),
      { opacity: 0, scale: 0.4, rotation: -90 },
      { opacity: 1, scale: 1, rotation: 0, duration: D.long2, ease: E.popStrong },
      tD + 1,
    );
  if (c.qty) tl.fadeIn([...all(".qt, .qc, .tot, .wx")], { duration: D.medium4, stagger: 0.06 }, tD + 0.7);
  if (s.playPrice)
    tl.call(
      () => {
        if (w.el) s.playPrice();
      },
      null,
      tD + 1.05,
    );
  if (name) {
    tl.set(name.letters, { opacity: 0 }, 0).add(TX.stamp(name, { each: 0.028, from: 2 }), tD + 0.62);
    loops.push(TX.shine(name, { delay: d0 + tD + 3.6, rest: 4.4, each: 0.035, lift: 1.5 }));
  }
  if (res.price) {
    // the price lands with a hit
    tl.set(q("#wprice"), { opacity: 0 }, 0).call(
      () => {
        if (!w.el) return;
        gsap.set(q("#wprice"), { opacity: 1 });
        TX.slam(s.priceRow);
        sfx.chip();
        loops.push(TX.shine(s.priceRow, { delay: 2.2, rest: 3.8, each: 0.05, lift: 2 }));
      },
      null,
      tD + 0.85,
    );
  }
  // ribbon keeps moving: slow sway, and its two stars twinkle
  loops.push(gsap.to(q(".rb"), { rotation: 1.3, y: -3, duration: D.loop5, ease: E.wave, yoyo: true, repeat: -1, delay: d0 + tD + 0.7 }));
  all(".rb .gs").forEach((g, i) => {
    loops.push(
      gsap
        .timeline({ repeat: -1, repeatDelay: 1.5 + i * 0.5, delay: d0 + tD + 1 + i * 0.8 })
        .fromTo(g, { scale: 0, rotation: 0, opacity: 1 }, { scale: 1, rotation: 90, duration: D.medium3, ease: E.out })
        .to(g, { scale: 0, rotation: 180, duration: D.long1, ease: E.in }),
    );
  });
  // check badge: spins in, stamps, sends a ring, then nods every few seconds
  if (q(".sn")) {
    tl.fromTo(q(".sn"), { scaleX: 0.2, opacity: 0 }, { scaleX: 1, opacity: 1, duration: D.long2, ease: E.pop }, tD + 1.0)
      .fromTo(q(".ck img"), { scale: 0, rotation: -220 }, { scale: 1, rotation: 0, duration: D.xlong1, ease: E.popMax }, tD + 1.12)
      .fromTo(q(".sn .st"), { opacity: 0, x: -10 }, { opacity: 1, x: 0, duration: D.medium4, ease: E.out }, tD + 1.3);
    loops.push(
      gsap
        .timeline({ repeat: -1, repeatDelay: 2.2, delay: d0 + tD + 1.6 })
        .ringOut(q(".ck u"), { from: 0.8, to: 1.55, opacity: 0.8, duration: D.xlong2 })
        .fromTo(q(".ck img"), { scale: 1 }, { scale: 1.28, duration: D.short4, ease: E.out, yoyo: true, repeat: 1 }, 0),
    );
  }
  if (labels[0]) loops.push(TX.shine(labels[0], { delay: d0 + tD + 2.6, rest: 2.6, each: 0.04, lift: 2 }));
}
