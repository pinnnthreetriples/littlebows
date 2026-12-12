// The opening scene: the closed chest falls onto the prize, gathers light, hops, bursts open and throws the videos out as
// cards that hang in a fan over it; then the fan is dealt into the spread (spread.js).
import { D, E } from "../../ds/tokens.js";
import { LIVE } from "../../ds/env.js";
import { pic } from "../../ds/webp.js";
import "../../ds/motion.js";
import { burst } from "../../ds/dom-burst.js";
import { gsap, $, $$, put, rig, rigHTML, sfx } from "../kit.js";
import { A, FRAMED, N, app, top, chd, mk } from "./page.js";
import { tell, whenGo } from "./embed.js";
import { spread } from "./spread.js";
import { deck } from "./deck.js";
import { SECRET } from "../../room/keys.js";

// OPENING IN THE WIN WINDOW. The wheel page shows this page see-through over its win window and says where the prize hangs.
// The scene, beat by beat: the closed chest falls onto the prize -> it lands, dust and coins fly -> light gathers into it, it hops
// higher and higher, the lid chatters -> it rises into the air, beams break out of the seam -> the lock flies off -> it bursts open:
// flash, two rings, a pillar of light, three waves of sparks -> the videos fly out as cards and hang in a fan over it, their number
// slams in -> the cards are dealt into the spread, the chest bows out
export function opening() {
  if (FRAMED) document.documentElement.classList.add("over");
  gsap.set(app, { opacity: 0 });
  $(".bk", top.el).target = FRAMED ? "_parent" : "_self";
  chd.style.visibility = "hidden";
  const parts =
    ["dark", "ry"].map((c) => `<div class="${c}"></div>`).join("") +
    ["beams", "lite", "pillar", "shd", "dustr", "ringo", "ringo r2"].map((c) => `<i class="${c}"></i>`).join("");
  const d = mk("drop auto", `${parts}<span class="cw"></span><div class="fan"></div><div class="cnt3"></div><div class="fx"></div>`);
  d.style.visibility = "hidden";
  document.body.appendChild(d);
  const size = Math.min(230, innerHeight * 0.32),
    cw = $(".cw", d),
    fx = $(".fx", d),
    dark = $(".dark", d),
    ry = $(".ry", d),
    lite = $(".lite", d),
    shd = $(".shd", d),
    ringo = $(".ringo", d),
    ring2 = $(".r2", d),
    beams = $(".beams", d),
    pillar = $(".pillar", d),
    dustr = $(".dustr", d),
    fan = $(".fan", d),
    cnt = $(".cnt3", d);
  gsap.set(cw, { y: -9999 });
  cw.appendChild(rig("chest", size));
  const rg = $(".rg", cw),
    K = Math.min(N, 5);
  for (let k = 0; k < K; k++)
    fan.insertAdjacentHTML("beforeend", `<div class="fcard"><span class="v">${rigHTML("vid", 74)}</span><i class="gt"></i></div>`);
  put(cnt, `${N} ВИДЕО`, "gold", 38);
  gsap.set([...fan.children, cnt], { opacity: 0 });
  // every picture the burst will show is decoded now, while the page waits, not in the middle of the burst
  for (const i of $$("img", d)) i.decode().catch(() => {});
  for (const n of ["fx_star", "fx_coin", "fx_glint", "ic_video"]) {
    const i = new Image();
    i.src = pic(A, n);
    i.decode().catch(() => {});
  }
  // pieces thrown up out of a point; the videos are larger than the sparks
  const pieces = (n, what, power, x, y) =>
    burst(fx, {
      image: pic(A, what),
      count: n,
      power,
      origin: { x, y },
      size: [what === "ic_video" ? 30 : 16, 18],
      speed: [140, 220],
      time: [1, 0.6],
      fall: 360,
    });
  // light flies in from all around and sinks into the chest
  const gather = (n, x, y, span) => {
    for (let k = 0; k < n; k++) {
      const i = document.createElement("img"),
        an = Math.random() * 6.283,
        R = 200 + Math.random() * 170;
      i.src = pic(A, "fx_glint");
      i.style.width = `${14 + Math.random() * 16}px`;
      fx.appendChild(i);
      gsap.fromTo(
        i,
        { x: x + Math.cos(an) * R, y: y + Math.sin(an) * R, scale: 1.2, opacity: 0, rotation: 0 },
        {
          x: x - 10,
          y: y - 10,
          scale: 0.2,
          opacity: 1,
          rotation: 200,
          duration: D.long2 + Math.random() * 0.3,
          delay: Math.random() * span,
          ease: E.in,
          onComplete: () => i.remove(),
        },
      );
    }
  };
  const go = ({ x, y }) => {
    const gy = y - size / 2,
      DY = Math.max(0, innerHeight * 0.5 - y); // DY: the camera sinks so the chest ends up mid-screen and the fan of cards has room above it
    for (const n of [lite, ringo, ring2, beams, ry]) {
      n.style.left = `${x}px`;
      n.style.top = `${y}px`;
    }
    dustr.style.left = `${x}px`;
    dustr.style.top = `${y + size * 0.42}px`;
    gsap.set(pillar, { x, height: y + 10, scaleX: 0 });
    gsap.set(shd, { x: x - 110, y: y + size * 0.4 });
    gsap.set(cnt, { y: y + size * 0.5 + 6 });
    gsap.set(cw, { x: x - size / 2, y: -size * 1.4, rotation: -16, scaleX: 0.9, scaleY: 1.2, transformOrigin: "50% 100%" });
    gsap.set(d, { transformOrigin: `${x}px ${y}px` });
    // the cards end up as a spread to pick from, or (the new path) as a deck that shows them one at a time
    const deal = (SECRET ? deck : spread)({ x, y, DY, cw, fan, cnt, ry, lite, shd, beams, pillar, ringo, ring2, dustr, pieces });
    const hop = (t, hgt) =>
      tl
        .to(cw, { y: gy - hgt, scaleX: 0.94, scaleY: 1.08, duration: D.short3, ease: E.out }, t)
        .to(cw, { y: gy, scaleX: 1, scaleY: 1, duration: D.short4, ease: E.in }, t + 0.13)
        .squash(cw, { x: 1.1, y: 0.9, duration: D.short4, ease: E.out, immediateRender: false }, t + 0.28)
        .add(() => sfx.chip(), t + 0.28)
        .fromTo(lite, { opacity: 0.95 }, { opacity: 0.45, duration: D.medium2, immediateRender: false }, t + 0.05);
    const RX = Math.min(size * 0.5 + 100, (innerWidth / 2 - 54) / 0.81),
      RY = Math.min(size * 0.5 + 96, y + DY - size * 0.08 - 64),
      tl = gsap.timeline();
    // 1. the fall and the landing
    tl.to(cw, { y: gy, rotation: 0, duration: D.long1, ease: E.in }, 0)
      .popIn(shd, { from: 0.2, duration: D.long1, ease: E.in }, 0)
      .add(() => {
        sfx.slam();
        pieces(16, "fx_coin", 1, x, y);
      }, 0.42)
      .squash(cw, { x: 1.28, y: 0.68, duration: D.long3, immediateRender: false }, 0.42)
      .ringOut(dustr, { from: 0.3, to: 1.9, opacity: 0.9, duration: D.xlong1, immediateRender: false }, 0.42)
      .fromTo(d, { x: -8, y: 6 }, { x: 0, y: 0, duration: D.long2, ease: E.springMax, immediateRender: false }, 0.42)
      .to(dark, { opacity: 1, duration: D.medium3, ease: E.out }, 0.42)
      .add(() => tell("chest-cover"), 0.76) // the dark now hides the page below: it may stop drawing
      .fromTo(ry, { scale: 0.2, opacity: 0 }, { scale: 1, opacity: 0.8, duration: D.xlong2, ease: E.pop }, 0.5)
      // 2. light gathers, the chest hops higher and higher, the camera leans in
      .add(() => {
        rg.classList.add("tense");
        sfx.charge();
        gather(22, x, y, 1.1);
      }, 0.95)
      .fromTo(lite, { scale: 0.3, opacity: 0 }, { scale: 0.8, opacity: 0.45, duration: D.long1 }, 0.95)
      .to(d, { scale: 1.09, duration: D.loop3, ease: E.in }, 0.95);
    hop(1.05, 12);
    hop(1.42, 20);
    hop(1.79, 30);
    // 3. it rises, beams break out of the seam, the lock flies off
    tl.to(cw, { y: gy - 34, duration: D.long3, ease: E.out }, 2.16)
      .to(d, { y: DY, duration: D.xlong1, ease: E.inOut }, 2.16)
      .to(cw, { rotation: 3.5, duration: D.short1, repeat: 13, yoyo: true, ease: E.wave }, 2.16)
      .to(shd, { scale: 0.55, opacity: 0.5, duration: D.long3 }, 2.16)
      .fromTo(beams, { scale: 0.2, opacity: 0, rotation: 0 }, { scale: 1, opacity: 0.95, rotation: 50, duration: D.xlong1, ease: E.in }, 2.16)
      .to(lite, { scale: 1.25, opacity: 1, duration: D.xlong1, ease: E.in }, 2.16)
      .add(() => {
        rg.classList.add("unlk");
        sfx.chip();
        pieces(6, "fx_glint", 0.5, x, y);
      }, 2.42)
      // 4. the burst
      .add(() => {
        rg.classList.remove("tense");
        rg.classList.add("open", "born");
        sfx.win(3);
        pieces(28, "fx_star", 1.35, x, y);
      }, 2.78)
      .add(() => pieces(18, "fx_coin", 1.15, x, y), 2.9)
      .add(() => pieces(14, "fx_star", 1.6, x, y), 3.08)
      .set(cw, { rotation: 0 }, 2.78)
      .fromTo("#flash", { opacity: 1 }, { opacity: 0, duration: D.xlong2, immediateRender: false }, 2.78)
      .ringOut(ringo, { from: 0.3, to: 5, opacity: 1, duration: D.xlong3, immediateRender: false }, 2.78)
      .ringOut(ring2, { from: 0.2, to: 3.6, opacity: 1, duration: D.xlong3, immediateRender: false }, 2.92)
      .fromTo(pillar, { scaleX: 0, opacity: 1 }, { scaleX: 1.5, duration: D.medium1, ease: E.outStrong, immediateRender: false }, 2.78)
      .to(pillar, { scaleX: 0.55, opacity: 0.5, duration: D.xlong2, ease: E.out }, 2.96)
      .to(d, { scale: 1, duration: D.xlong1, ease: E.spring }, 2.78)
      .fromTo(d, { x: 10 }, { x: 0, duration: D.long3, ease: E.springMax, immediateRender: false }, 2.78)
      .to(cw, { y: gy, duration: D.long3, ease: E.bounce }, 2.8)
      .squash(cw, { x: 1.4, y: 1.4, immediateRender: false }, 2.78)
      .to(shd, { scale: 1, opacity: 1, duration: D.long1 }, 2.8)
      .to(beams, { scale: 1.5, opacity: 0.35, rotation: 140, duration: D.loop2, ease: E.out }, 2.78)
      .to(ry, { opacity: 1, duration: D.medium3 }, 2.78)
      .to(lite, { scale: 1.7, opacity: 0.6, duration: D.long3 }, 2.78);
    // 5. the videos fly out as cards and hang in a fan; their number slams in under the chest
    [...fan.children].forEach((c, k) => {
      const o = k - (K - 1) / 2,
        an = ((-90 + o * 27) * Math.PI) / 180,
        t = 2.98 + k * 0.08,
        to = { x: x + Math.cos(an) * RX - 46, y: y - size * 0.08 + Math.sin(an) * RY - 48 };
      tl.fromTo(
        c,
        { x: x - 46, y: y - 60, scale: 0.1, rotation: o * 40 - 180, opacity: 1 },
        { ...to, scale: 0.92, rotation: o * 13, duration: D.long4, ease: E.pop, immediateRender: false },
        t,
      )
        .add(() => sfx.chip(), t + 0.3)
        .to(c, { y: "-=7", duration: D.long3 + k * 0.05, yoyo: true, repeat: 1, ease: E.wave }, t + 0.56);
    });
    tl.slamIn(cnt, { from: 3, duration: D.medium3 }, 3.45)
      .add(() => sfx.slam(), 3.75)
      .bump(cnt, { from: 1.18, duration: D.long1, immediateRender: false }, 3.75)
      .add(deal, 4.3);
    // reduced motion or a still: the scene stands at its end at once, silent, and the cards are dealt
    if (!LIVE) {
      tl.progress(1, true);
      deal();
    }
  };
  whenGo(d, go);
}
