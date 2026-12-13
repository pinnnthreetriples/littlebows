// The two hints: the tap hint during the cruise ("ТАПАЙ — РАЗГОНЯЙ!", a hand poking a ring) and, on touch screens, the
// swipe hint while the wheel waits (a hand dragging along the rim). Both stop moving while nobody can see them.
import { D, E } from "../ds/tokens.js";
import { gsap, REDUCED } from "../ds/env.js";
import { dev } from "../net/mode.js";
import "../ds/motion.js"; // the timeline effects used below (ringOut, fadeOut)
import { W, CX, CY0, RO } from "./config.js";
import { S, V, ROOT, hand, hintEl, stageEl, TX } from "./state.js";

// HINT: the fingertip must press exactly the centre of the tap ring. The hand art and its CSS keyframes are measured, not guessed:
// a hidden copy of the hand is frozen at several moments of the poke, the moment where the tip is pushed furthest is taken,
// and the real hand is shifted (CSS `translate`, which sits outside its rotation and animation) so that tip lands on the ring.
let hintTip = null,
  hintAimed = false;
// the hands are fetched after the first picture: their <img> tags wait with data-src until then
export function loadHands() {
  for (const i of document.querySelectorAll("img[data-src]")) i.src = i.dataset.src;

  const im = new Image();
  im.src = "art/hd_hand.webp";
  // Reading the pixels of the hand (a full scan of a large picture) is not needed until the hint first shows, and it used to run right after
  // the wheel page was built: on the home screen that is while the game's way back plays. It waits for an idle moment, later still on the home.
  const measure = () => {
    try {
      scan();
    } catch {
      /* the hint is simply not aimed */
    }
  };
  const scan = () => {
    const c = document.createElement("canvas");
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let best = 1e9,
      bx = 0,
      by = 0;
    // the finger points up and to the left in the art: the tip is the opaque pixel furthest that way; step back a little to the pad
    for (let y = 0; y < c.height; y += 2)
      for (let i = 0; i < c.width; i += 2)
        if (d[(y * c.width + i) * 4 + 3] > 160) {
          const v = y + 0.35 * i;
          if (v < best) {
            best = v;
            bx = i;
            by = y;
          }
        }
    hintTip = { x: (bx + 10) / c.width, y: (by + 16) / c.height };
  };
  // automated captures and reduced motion keep the old timing: read at once
  const now = navigator.webdriver || dev("still") || REDUCED;
  im.decode()
    .then(() =>
      now
        ? measure()
        : setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(measure, { timeout: 6000 }) : measure()), ROOT.contains("home") ? 4000 : 800),
    )
    .catch(() => {});
}
export function aimHint() {
  if (hintAimed || !hintTip) return;
  const hd = hintEl.querySelector(".hd"),
    hn = hd && hd.querySelector(".hn"),
    ring = hintEl.querySelector("u");
  if (!hn || !ring || !hn.complete || !hn.naturalWidth) return;
  hintAimed = true;
  const k = W / stageEl.getBoundingClientRect().width,
    cl = hd.cloneNode(true);
  cl.style.visibility = "hidden";
  hintEl.appendChild(cl);
  const cn = cl.querySelector(".hn"),
    probe = document.createElement("i"),
    dot = document.createElement("i");
  probe.style.cssText = `position:absolute;left:${cn.offsetLeft}px;top:${cn.offsetTop}px;width:${cn.offsetWidth}px;height:${cn.offsetHeight}px;`;
  dot.style.cssText = `position:absolute;left:${hintTip.x * 100}%;top:${hintTip.y * 100}%;width:0;height:0;`;
  probe.appendChild(dot);
  cl.appendChild(probe);
  const anims = cl.getAnimations({ subtree: true }),
    dur = Math.max(...anims.map((a) => a.effect.getComputedTiming().duration || 0), 1);
  const tipAt = (f) => {
    for (const a of anims) {
      a.pause();
      a.currentTime = f * dur;
    }
    const cs = getComputedStyle(cn);
    probe.style.transform = cs.transform;
    probe.style.transformOrigin = cs.transformOrigin;
    const r = dot.getBoundingClientRect();
    return [r.left, r.top];
  };
  const rest = tipAt(0);
  let far = rest,
    fd = -1;
  for (let f = 0; f < 1; f += 0.025) {
    const p = tipAt(f),
      dd = Math.hypot(p[0] - rest[0], p[1] - rest[1]);
    if (dd > fd) {
      fd = dd;
      far = p;
    }
  }
  const rr = ring.getBoundingClientRect(),
    dx = (rr.left + rr.width / 2 - far[0]) * k,
    dy = (rr.top + rr.height / 2 - far[1]) * k;
  cl.remove();
  const old = (getComputedStyle(hd).translate || "0px 0px").split(" ").map(parseFloat);
  hd.style.translate = `${((old[0] || 0) + dx).toFixed(1)}px ${((old[1] || 0) + dy).toFixed(1)}px`;
}

// the hint's word, with its surge; the surge stands still while the hint is out (after its .3 s fade)
let hintSurge = null,
  hintOffT = 0;
export function setupTapHint() {
  const r = TX.row("ТАПАЙ — РАЗГОНЯЙ!", "hint", { fit: 330 });
  const b = hintEl.querySelector("b");
  b.replaceChildren(r.el);
  if (!REDUCED) hintSurge = TX.surge(r);
}
export function hintLoop() {
  if (!hintSurge) return;
  const on = hintEl.classList.contains("on");
  if (on) hintOffT = S.t;
  if (on && hintSurge.paused()) hintSurge.paused(false);
  else if (!on && !hintSurge.paused() && S.t - hintOffT > 0.4) hintSurge.paused(true);
}

// THE SWIPE HINT (touch screens): a hand comes down on the upper right of the wheel, drags along the rim clockwise and lets go;
// a lit arrow arc runs ahead of it. It shows while the wheel waits, hides on the first touch and comes back after a quiet while.
const swipeEl = document.querySelector(".swipe"),
  TOUCH = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0 || dev("touch");
let swipeQuiet = 1.4,
  swipeTl = null;
export function swipeSeen() {
  swipeQuiet = S.t + 7;
  swipeEl.classList.remove("on");
}
// once a frame: the hint plays only while the wheel waits untouched
export function swipeLoop() {
  if (!swipeTl) return;
  const want =
      S.mode === "idle" &&
      !S.spinning &&
      !hand.grab &&
      S.z < 0.02 &&
      S.ped > 0.99 &&
      S.t > swipeQuiet &&
      ROOT.contains("ready") &&
      !ROOT.contains("home") &&
      !ROOT.contains("enter"),
    on = swipeEl.classList.contains("on");
  if (want && !on) {
    swipeEl.classList.add("on");
    swipeTl.restart();
  } else if (!want && on) {
    swipeEl.classList.remove("on");
    swipeTl.pause();
    swipeQuiet = Math.max(swipeQuiet, S.t + 2.5);
  }
}
export function setupSwipe() {
  if (!TOUCH || REDUCED) return;
  const hd = swipeEl.querySelector(".hd"),
    trails = [...swipeEl.querySelectorAll("path")],
    ring = swipeEl.querySelector("u"),
    P = { a: -58, press: 0, tail: 0, glow: 0 },
    A0 = -58,
    A1 = 46,
    SPAN = A1 - A0;
  // the trail is a soft see-through streak that is born under the finger and stretches behind it; it has no life of its own
  const put = () => {
    const R = RO * V.K0 * 0.7,
      an = (P.a * Math.PI) / 180,
      x = CX + R * Math.cos(an),
      y = CY0 + R * Math.sin(an),
      hx = (x - 13).toFixed(1),
      hy = (y - 9 + 16 * (1 - P.press)).toFixed(1);
    hd.style.transform = `translate(${hx}px, ${hy}px) rotate(${(-20 + (P.a - A0) * 0.22).toFixed(1)}deg) scale(${(1.06 - 0.1 * P.press).toFixed(3)})`;
    ring.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const f = ((P.a - A0) / SPAN) * 100,
      t0 = Math.max(0, f - P.tail);
    trails.forEach((el, k) => {
      const cut = k * 5,
        len = Math.max(0, f - t0 - cut);
      el.style.strokeDasharray = `${len.toFixed(2)} 300`;
      el.style.strokeDashoffset = (-(t0 + cut)).toFixed(2);
      el.style.opacity = len > 0.3 ? P.glow : 0;
    });
  };
  const layout = () => {
    const R = RO * V.K0 * 0.7,
      p = (d) => [CX + R * Math.cos((d * Math.PI) / 180), CY0 + R * Math.sin((d * Math.PI) / 180)],
      [x0, y0] = p(A0),
      [x1, y1] = p(A1);
    for (const el of trails)
      el.setAttribute("d", `M${x0.toFixed(1)} ${y0.toFixed(1)} A${R.toFixed(1)} ${R.toFixed(1)} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`);
    put();
  };
  layout();
  addEventListener("resize", layout);
  swipeTl = gsap
    .timeline({ repeat: -1, repeatDelay: 0.6, paused: true })
    .set(P, { a: A0, press: 0, tail: 0, glow: 0 })
    .set(hd, { opacity: 0 })
    .set(ring, { opacity: 0, scale: 0.4 })
    .call(put)
    .to(hd, { opacity: 1, duration: D.medium2, ease: E.out }, 0)
    .to(P, { press: 1, duration: D.medium1, ease: E.in, onUpdate: put }, 0.08)
    .ringOut(ring, {}, 0.3)
    .to(P, { a: A1, duration: D.xlong3, ease: E.inOut, onUpdate: put }, 0.36)
    .to(P, { tail: 62, duration: D.xlong2, ease: E.out }, 0.36)
    .to(P, { glow: 1, duration: D.medium1, ease: E.out }, 0.36)
    .to(P, { press: 0, duration: D.medium2, ease: E.out, onUpdate: put }, 1.13)
    .fadeOut(hd, { duration: D.medium3 }, 1.2)
    .to(P, { tail: 0, glow: 0, duration: D.long3, ease: E.in, onUpdate: put }, 1.2);
}
