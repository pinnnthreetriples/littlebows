// Letter motions of sticker text (old ds/text.js): stamp, slam, glint/shine, surge, live. They move the sticker's
// letter sprites (offsets on pivot, so layouts may move the letters freely) and flash their glowing twins; every loop is a GSAP timeline owned by the caller (kill on leave).
import gsap from "gsap";
import type { Sticker } from "./sticker";
import { lettersLook } from "../../design/parts/letters";

const L = lettersLook;
const hotProxy = (s: Sticker, i: number) => {
  const o = { a: 0 };
  return { o, set: () => s.setHot(i, o.a) };
};

/** Letters drop in one by one from big and see-through, squash on landing, flash hot. */
export function stamp(s: Sticker, { each = L.stamp.each, from = L.stamp.from, at = 0 }: { each?: number; from?: number; at?: number } = {}): gsap.core.Timeline {
  const K = L.stamp;
  const tl = gsap.timeline({ delay: at });
  s.parts.forEach((p, i) => {
    const t = i * each;
    tl.fromTo(p, { alpha: 0 }, { alpha: 1, ...K.drop }, t);
    tl.fromTo(p.scale, { x: from, y: from }, { ...L.rest, ...K.drop }, t);
    tl.fromTo(p.pivot, { y: K.pivotFrom }, { y: 0, ...K.drop }, t);
    tl.to(p.scale, { x: K.squash.x, y: K.squash.y, duration: K.squash.duration, ease: K.squash.ease }, t + K.squash.at);
    tl.to(p.scale, { ...L.rest, duration: K.settle.duration, ease: K.settle.ease }, t + K.settle.at);
    const h = hotProxy(s, i);
    tl.fromTo(h.o, { a: 1 }, { a: 0, duration: K.hot.duration, ease: K.hot.ease, onUpdate: h.set }, t + K.hot.at);
  });
  return tl;
}

/** The whole row slams down from big, letters wobble outward from the centre. */
export function slam(s: Sticker, maxW?: number): gsap.core.Timeline {
  const K = L.slam;
  const tl = gsap.timeline();
  // `maxW`: the row never comes wider than this (it was cut by the screen's sides)
  gsap.killTweensOf(s.scale);
  const from = maxW ? Math.max(1, Math.min(K.rowFrom, (maxW * s.scale.x) / Math.max(1, s.width))) : K.rowFrom;
  tl.fromTo(s.scale, { x: from, y: from }, { ...L.rest, ...K.row }, 0);
  const n = s.parts.length, mid = (n - 1) / 2;
  s.parts.forEach((p, i) => {
    const d = Math.abs(i - mid) * K.letterStep;
    const h = hotProxy(s, i);
    tl.fromTo(h.o, { a: 1 }, { a: 0, duration: K.hot.duration, ease: K.hot.ease, onUpdate: h.set }, K.hot.at + Math.abs(i - mid) * K.hot.step);
    tl.fromTo(p.scale, { ...K.scaleFrom }, { ...L.rest, duration: K.scale.duration, ease: K.scale.ease }, K.scale.at + d);
    tl.fromTo(p.pivot, { y: K.pivotFrom }, { y: 0, duration: K.pivot.duration, ease: K.pivot.ease }, K.pivot.at + d);
  });
  return tl;
}

/** One glint running through the letters: each lifts and flashes. */
export function glint(s: Sticker, { each = L.glint.each, lift = L.glint.lift }: { each?: number; lift?: number } = {}): gsap.core.Timeline {
  const K = L.glint;
  const tl = gsap.timeline();
  s.parts.forEach((p, i) => {
    const t = i * each;
    const h = hotProxy(s, i);
    tl.to(h.o, { ...K.hotUp, onUpdate: h.set }, t);
    tl.to(h.o, { a: K.hotDown.a, duration: K.hotDown.duration, ease: K.hotDown.ease, onUpdate: h.set }, t + K.hotDown.at);
    tl.to(p.pivot, { y: lift, ...K.liftUp }, t);
    tl.to(p.scale, { x: K.grow, y: K.grow, ...K.liftUp }, t);
    tl.to(p.pivot, { y: 0, duration: K.back.duration, ease: K.back.ease }, t + K.back.at);
    tl.to(p.scale, { ...L.rest, duration: K.back.duration, ease: K.back.ease }, t + K.back.at);
  });
  return tl;
}
/** A glint that repeats forever after `rest` seconds. */
export function shine(s: Sticker, { delay = L.shine.delay, rest = L.shine.rest, each = L.shine.each, lift = L.shine.lift }: { delay?: number; rest?: number; each?: number; lift?: number } = {}): gsap.core.Timeline {
  const tl = gsap.timeline({ delay, repeat: -1, repeatDelay: rest });
  tl.add(glint(s, { each, lift }));
  return tl;
}
/** Letters rise in a fast wave, over and over. */
export function surge(s: Sticker): gsap.core.Timeline {
  const K = L.surge;
  const tl = gsap.timeline({ repeat: -1, repeatDelay: K.repeatDelay });
  s.parts.forEach((p, i) => {
    const t = i * K.each;
    const h = hotProxy(s, i);
    tl.to(p.pivot, { y: K.rise, ...K.up }, t);
    tl.to(p.scale, { x: K.grow, y: K.grow, ...K.up }, t);
    tl.to(p.pivot, { y: 0, duration: K.down.duration, ease: K.down.ease }, t + K.down.at);
    tl.to(p.scale, { ...L.rest, duration: K.down.duration, ease: K.down.ease }, t + K.down.at);
    tl.to(h.o, { a: K.hotUp.a, duration: K.hotUp.duration, onUpdate: h.set }, t);
    tl.to(h.o, { a: K.hotDown.a, duration: K.hotDown.duration, onUpdate: h.set }, t + K.hotDown.at);
  });
  return tl;
}
/** Letters float up and down with a slight rock, out of step with each other. */
export function live(s: Sticker, { amp = L.live.amp, rot = L.live.rot, dur = L.live.dur, phase = L.live.phase }: { amp?: number; rot?: number; dur?: number; phase?: number } = {}): gsap.core.Timeline {
  const tl = gsap.timeline();
  const h = s.textHeight;
  s.parts.forEach((p, i) => {
    tl.fromTo(p.pivot, { y: (-amp * 0.5 * h) / 100 }, { y: (amp * 0.5 * h) / 100, duration: dur, ease: L.live.ease, yoyo: true, repeat: -1 }, i * phase);
    tl.fromTo(p, { angle: -rot * 0.5 }, { angle: rot * 0.5, duration: dur, ease: L.live.ease, yoyo: true, repeat: -1 }, i * phase);
  });
  return tl;
}
