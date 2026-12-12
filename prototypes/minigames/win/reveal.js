// The prize's part of the show, graded by rarity (GRADE in ds/shows.js): the build-up on its sector, the leap to the
// middle and the burst at the landing, the encores and the coin rain; for a miss, the empty box drops in.
import { D, E } from "../ds/tokens.js";
import { gsap } from "../ds/env.js";
import "../ds/motion.js"; // registers the named effects on timelines (tl.fadeIn)
import { sfx, hap } from "../ds/fx.js";
import { CX, HY } from "./state.js";

/** The landing moment of the leap, seconds into the timeline. */
const L = 0.56;

// BUILD-UP (epic and legend): the prize charges on its sector - it trembles, swells, light is pulled into it in pulses
function charge(w, s, d0) {
  const { el, h, A } = w,
    { tier, from } = s,
    n = tier === 3 ? 4 : 1;
  sfx.charge();
  if (tier === 3) {
    gsap.delayedCall(d0 * 0.45, () => {
      if (w.el) sfx.charge();
    });
    gsap.fromTo(
      el,
      { x: -1 },
      {
        x: 1,
        duration: D.short1,
        ease: E.linear,
        yoyo: true,
        repeat: 2 * Math.round(d0 / 0.08) - 1,
        onUpdate() {
          gsap.set(el, { y: (Math.random() - 0.5) * 5 * this.progress() });
        },
        onComplete: () => gsap.set(el, { x: 0, y: 0 }),
      },
    );
  }
  if (d0 > 0.9)
    gsap.delayedCall(d0 - 0.6, () => {
      if (w.el) sfx.charge();
    });
  gsap.to(h, { rot: h.rot + 0.11, duration: D.short1, ease: E.wave, yoyo: true, repeat: 2 * Math.round(d0 / 0.09) - 1 });
  gsap.to(h, { s: from.s * (1.14 + 0.09 * n), duration: d0, ease: E.in });
  gsap.to(A, { charge: 1, duration: d0, ease: E.in });
  for (let k = 0; k < n; k++)
    gsap.fromTo(
      A,
      { pull: 0.001 },
      {
        pull: 1,
        duration: d0 / n,
        delay: (k * d0) / n,
        ease: E.in,
        immediateRender: false,
        onComplete: () => {
          A.pull = 0;
          hap("light");
        },
      },
    );
}

// LEAP: the prize leaves its sector - squeeze, leap, overshoot, land with a squash. BURST: everything the grade allows goes off at the landing
function leap(w, s, burst) {
  const { el, h, A } = w,
    { tl, tier, G, from, d0 } = s;
  tl.call(() => sfx.whoosh(), null, 0.1)
    .call(
      () => {
        sfx.win(tier);
        hap("success");
      },
      null,
      L,
    )
    .to(h, { s: from.s * 0.84, duration: D.short3, ease: E.in }, 0)
    .to(h, { x: CX, duration: D.long3, ease: E.inOut }, 0.13)
    .to(h, { y: HY, duration: D.long3, ease: E.pop }, 0.13)
    .to(h, { s: 1.16 + 0.07 * tier, duration: D.long1, ease: E.out }, 0.13)
    .fromTo(h, { rot: -0.4 }, { rot: 0, duration: D.xlong4, ease: E.spring, immediateRender: false }, 0.13)
    .to(h, { s: 1, duration: D.xlong3, ease: E.spring }, 0.52)
    .fromTo(h, { sx: 1.16, sy: 0.86 }, { sx: 1, sy: 1, duration: D.xlong2, ease: E.spring, immediateRender: false }, L)
    .to(A, { rays: G.rays, raysS: tier === 3 ? 1.75 : G.raysS, duration: tier === 3 ? D.long1 : 0.65, ease: tier === 3 ? E.outStrong : E.pop }, 0.46)
    .to(A, { charge: tier === 3 ? 0.42 : 0, duration: D.medium4, ease: E.out }, L)
    .fromTo(A, { flash: G.flash }, { flash: 0, duration: D.long2 + tier * 0.1, ease: E.out, immediateRender: false }, L)
    .call(
      () => {
        for (let k = 0; k < G.rings; k++) burst.ring(CX, HY, 0.7 + k * 0.14, k * 0.14, 1 + k * 0.2);
        burst.fountain(G.coins, tier ? 1 : 0.75);
      },
      null,
      L,
    )
    .call(
      () => {
        if (G.conf) burst.confetti(G.conf);
        if (tier === 3) {
          burst.cannon(-1, 30);
          burst.cannon(1, 30);
        }
      },
      null,
      L + 0.14,
    )
    .to(h, { float: 1, duration: D.xlong3 }, 1.3);
  if (tier === 3) tl.to(A, { raysS: G.raysS, duration: D.loop1, ease: E.spring }, 0.9).to(h, { s: 1.1, duration: D.xlong1, ease: E.wave }, 1.4);
  if (G.shake) tl.fromTo(el, { x: -G.shake }, { x: 0, duration: D.long2, ease: E.springStrong, immediateRender: false }, L);
  // ENCORE: one more volley for epic, three for the top prize, each with its own firework in the sky
  for (let k = 0; k < G.salvo; k++)
    tl.call(
      () => {
        if (!w.el) return;
        burst.fountain(22, 1.1);
        burst.confetti(18);
        burst.ring(CX, HY, 0.8, 0, 1.2);
        burst.firework(70 + Math.random() * 250, 70 + Math.random() * 110);
        if (tier === 3) {
          burst.firework(50 + Math.random() * 290, 300 + Math.random() * 120);
          burst.cannon(k % 2 ? 1 : -1, 16);
          gsap.fromTo(A, { raysS: G.raysS * 1.22 }, { raysS: G.raysS, duration: D.xlong1, ease: E.out, overwrite: "auto" });
        }
        sfx.win(1);
        hap("medium");
        gsap.fromTo(A, { flash: 0.11 }, { flash: 0, duration: D.long1, ease: E.out });
        gsap.fromTo(h, { sx: 1.1, sy: 0.92 }, { sx: 1, sy: 1, duration: D.xlong1, ease: E.spring });
      },
      null,
      L + 0.8 + k * (tier === 3 ? 0.6 : 0.78),
    );
  if (G.rain) {
    let rainN = 0;
    w.loops.push(
      gsap.delayedCall(d0 + 1.2, function rain() {
        burst.fountain(5, 0.85, true);
        if (++rainN < G.rain) w.loops.push(gsap.delayedCall(0.16 + Math.random() * 0.1, rain));
      }),
    );
  }
  // the top prize goes on celebrating for as long as the window is open
  if (tier === 3)
    w.loops.push(
      gsap.delayedCall(d0 + L + 4.2, function fw() {
        if (!w.el) return;
        burst.firework(50 + Math.random() * 290, 60 + Math.random() * 330);
        w.loops.push(gsap.delayedCall(1.2 + Math.random() * 1.1, fw));
      }),
    );
  w.loops.push(gsap.fromTo(A, { shine: 0 }, { shine: 1, duration: D.xlong3, ease: E.inOut, delay: d0 + 1.05, repeat: -1, repeatDelay: 2.4 }));
}

// a miss: the empty box drops from above, bounces and settles in a puff of dust
function drop(w, s, burst) {
  const { h } = w;
  h.x = CX;
  h.y = -120;
  h.s = 1;
  s.tl
    .to(h, { y: HY, duration: D.xlong3, ease: E.bounce }, 0.15)
    .fromTo(h, { rot: 0.5 }, { rot: 0, duration: D.loop1, ease: E.spring, immediateRender: false }, 0.15)
    .fromTo(h, { sx: 1.2, sy: 0.82 }, { sx: 1, sy: 1, duration: D.xlong1, ease: E.spring, immediateRender: false }, 0.42)
    .call(burst.dust, null, 0.42)
    .call(
      () => {
        sfx.lose();
        hap("warning");
      },
      null,
      0.42,
    )
    .to(h, { float: 0.6, duration: D.xlong3 }, 1.2);
}

/** Starts the show: sets s.d0 (seconds of build-up) and s.tl, the timeline everything else of the window hangs on. */
export function reveal(w, s, burst) {
  const { REDUCED, h, A } = w,
    { q, all, won, G } = s;
  s.d0 = won && !REDUCED ? G.charge : 0;
  if (s.d0) charge(w, s, s.d0);
  const tl = (s.tl = gsap.timeline({ delay: s.d0 }));
  tl.fadeIn(q(".dark"), { duration: D.medium4 }, 0);
  const texts = [q(".rb"), q(".val"), q(".pn"), q(".wx"), ...all(".wb")].filter(Boolean);
  gsap.set(texts, { opacity: 0 });
  if (REDUCED) {
    h.x = CX;
    h.y = HY;
    h.s = 1;
    A.rays = won ? 0.8 : 0;
    A.raysS = 1;
    tl.to(texts, { opacity: 1, duration: D.medium3 }, 0.1);
  } else if (won) leap(w, s, burst);
  else drop(w, s, burst);
}
