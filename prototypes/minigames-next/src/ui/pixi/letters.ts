// Letter motions of sticker text (old ds/text.js): stamp, slam, glint/shine, surge, live. They move the sticker's
// letter sprites (offsets on pivot, so layouts may move the letters freely) and flash their glowing twins; every loop is a GSAP timeline owned by the caller (kill on leave).
import gsap from "gsap";
import type { Sticker } from "./sticker";
import { ease } from "../../design/tokens";

const hotProxy = (s: Sticker, i: number) => {
  const o = { a: 0 };
  return { o, set: () => s.setHot(i, o.a) };
};

/** Letters drop in one by one from big and see-through, squash on landing, flash hot. */
export function stamp(s: Sticker, { each = 0.055, from = 2.8, at = 0 } = {}): gsap.core.Timeline {
  const tl = gsap.timeline({ delay: at });
  s.parts.forEach((p, i) => {
    const t = i * each;
    tl.fromTo(p, { alpha: 0 }, { alpha: 1, duration: 0.2, ease: "power3.in" }, t);
    tl.fromTo(p.scale, { x: from, y: from }, { x: 1, y: 1, duration: 0.2, ease: "power3.in" }, t);
    tl.fromTo(p.pivot, { y: 10 }, { y: 0, duration: 0.2, ease: "power3.in" }, t);
    tl.to(p.scale, { x: 1.22, y: 0.8, duration: 0.05, ease: ease.out }, t + 0.2);
    tl.to(p.scale, { x: 1, y: 1, duration: 0.5, ease: ease.spring }, t + 0.255);
    const h = hotProxy(s, i);
    tl.fromTo(h.o, { a: 1 }, { a: 0, duration: 0.4, ease: ease.out, onUpdate: h.set }, t + 0.19);
  });
  return tl;
}

/** The whole row slams down from big, letters wobble outward from the centre. */
export function slam(s: Sticker): gsap.core.Timeline {
  const tl = gsap.timeline();
  tl.fromTo(s.scale, { x: 1.7, y: 1.7 }, { x: 1, y: 1, duration: 0.16, ease: "power3.in" }, 0);
  const n = s.parts.length, mid = (n - 1) / 2;
  s.parts.forEach((p, i) => {
    const d = Math.abs(i - mid) * 0.028;
    const h = hotProxy(s, i);
    tl.fromTo(h.o, { a: 1 }, { a: 0, duration: 0.55, ease: ease.out, onUpdate: h.set }, 0.15 + Math.abs(i - mid) * 0.03);
    tl.fromTo(p.scale, { x: 1.2, y: 0.78 }, { x: 1, y: 1, duration: 0.7, ease: "elastic.out(1.3,0.35)" }, 0.16 + d);
    tl.fromTo(p.pivot, { y: -7 }, { y: 0, duration: 0.5, ease: "back.out(3)" }, 0.16 + d);
  });
  return tl;
}

/** One glint running through the letters: each lifts and flashes. */
export function glint(s: Sticker, { each = 0.05, lift = 2.5 } = {}): gsap.core.Timeline {
  const tl = gsap.timeline();
  s.parts.forEach((p, i) => {
    const t = i * each;
    const h = hotProxy(s, i);
    tl.to(h.o, { a: 0.85, duration: 0.12, ease: ease.out, onUpdate: h.set }, t);
    tl.to(h.o, { a: 0, duration: 0.3, ease: ease.in, onUpdate: h.set }, t + 0.11);
    tl.to(p.pivot, { y: lift, duration: 0.12, ease: ease.out }, t);
    tl.to(p.scale, { x: 1.07, y: 1.07, duration: 0.12, ease: ease.out }, t);
    tl.to(p.pivot, { y: 0, duration: 0.35, ease: ease.popStrong }, t + 0.11);
    tl.to(p.scale, { x: 1, y: 1, duration: 0.35, ease: ease.popStrong }, t + 0.11);
  });
  return tl;
}
/** A glint that repeats forever after `rest` seconds. */
export function shine(s: Sticker, { delay = 1, rest = 4, each = 0.05, lift = 2.5 } = {}): gsap.core.Timeline {
  const tl = gsap.timeline({ delay, repeat: -1, repeatDelay: rest });
  tl.add(glint(s, { each, lift }));
  return tl;
}
/** Letters rise in a fast wave, over and over. */
export function surge(s: Sticker): gsap.core.Timeline {
  const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.05 });
  s.parts.forEach((p, i) => {
    const t = i * 0.035;
    const h = hotProxy(s, i);
    tl.to(p.pivot, { y: 6, duration: 0.16, ease: ease.out }, t);
    tl.to(p.scale, { x: 1.12, y: 1.12, duration: 0.16, ease: ease.out }, t);
    tl.to(p.pivot, { y: 0, duration: 0.25, ease: ease.wave }, t + 0.14);
    tl.to(p.scale, { x: 1, y: 1, duration: 0.25, ease: ease.wave }, t + 0.14);
    tl.to(h.o, { a: 0.6, duration: 0.16, onUpdate: h.set }, t);
    tl.to(h.o, { a: 0, duration: 0.25, onUpdate: h.set }, t + 0.14);
  });
  return tl;
}
/** Letters float up and down with a slight rock, out of step with each other. */
export function live(s: Sticker, { amp = 7, rot = 2.2, dur = 0.9, phase = 0.13 } = {}): gsap.core.Timeline {
  const tl = gsap.timeline();
  const h = s.textHeight;
  s.parts.forEach((p, i) => {
    tl.fromTo(p.pivot, { y: (-amp * 0.5 * h) / 100 }, { y: (amp * 0.5 * h) / 100, duration: dur, ease: ease.wave, yoyo: true, repeat: -1 }, i * phase);
    tl.fromTo(p, { angle: -rot * 0.5 }, { angle: rot * 0.5, duration: dur, ease: ease.wave, yoyo: true, repeat: -1 }, i * phase);
  });
  return tl;
}
