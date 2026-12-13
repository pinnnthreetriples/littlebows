// THE PHONE RESTS WHEN NOBODY TOUCHES IT. After 25 s without a finger (and with nothing busy) the page stops its clock and its CSS loops
// until the next touch; the screen looks the same, the battery does not drain. Only the outermost page of ours keeps the time: when it
// rests it rests every page of ours in its frames too (the wheel in the home, the chest in the wheel), and a touch in any of them wakes all.
// A page above can also hold a page in a frame (hold/release: covered, scrolled out) without touching the rest.
// It is also the one place that puts the GSAP clock to sleep: each reason (the app in the background, a page on hold, the rest) is kept
// apart, and the clock runs only when none of them is left, so one sleeper never wakes what another keeps asleep.
import { gsap, STILL } from "./env.js";
import { OURS, payBusy } from "../net/frame.js";

const root = document.documentElement,
  IDLE = 25000,
  reasons = new Set(),
  busyFns = [payBusy];

/** The GSAP clock sleeps for `reason` (any name); it stays asleep while any reason is left. */
export function sleepFor(reason) {
  if (reasons.has(reason)) return;
  reasons.add(reason);
  if (reasons.size === 1) gsap.ticker.sleep();
}
/** This reason is over; the clock wakes when it was the last one. */
export function wakeFor(reason) {
  if (reasons.delete(reason) && !reasons.size) gsap.ticker.wake();
}
/** `fn()` true = this page is doing something on its own (a spin, a show, a sheet) and must not be put to rest. */
export const restBusy = (fn) => busyFns.push(fn);

// the rest handles of the pages of ours in this page's frames (a frame that is not ours or not loaded yet has none)
const framed = () => {
  const out = [];
  for (const f of document.querySelectorAll("iframe"))
    try {
      const r = f.contentWindow.__lbRest;
      if (r) out.push(r);
    } catch {
      /* not a page of ours */
    }
  return out;
};
let resting = false,
  lastIn = performance.now();
// holds: this page is covered or scrolled out of view, so the page above asks it to stand still, apart from the rest (which belongs to the idle timer)
const holds = new Set();
const me = {
  sleep() {
    resting = true;
    root.dataset.rest = ""; // an attribute, not a class: a class change re-arms the spin guard (wheel/guard.js) and the waking tap would be lost
    sleepFor("rest");
    for (const r of framed()) r.sleep();
  },
  wake() {
    resting = false;
    delete root.dataset.rest;
    wakeFor("rest");
    for (const r of framed()) r.wake();
  },
  // a named hold (covered by a sheet, scrolled out): the clock and the CSS loops of this page stand still until the last hold is released.
  // An attribute, not a class, for the same reason as data-rest; the rest and the holds never wake each other (separate reasons).
  hold(reason) {
    holds.add(reason);
    root.dataset.held = "";
    sleepFor(`hold:${reason}`);
  },
  release(reason) {
    holds.delete(reason);
    if (!holds.size) delete root.dataset.held;
    wakeFor(`hold:${reason}`);
  },
  state: () => [resting ? "rest" : "", ...[...holds].map((r) => `hold:${r}`)].filter(Boolean).join(" "),
  busy: () => busyFns.some((fn) => fn()) || framed().some((r) => r.busy()),
  touch() {
    lastIn = performance.now();
    if (resting) me.wake();
  },
};
// a handle for the pages of ours around this one (not a debug hook: nothing but this file reads it)
Object.defineProperty(window, "__lbRest", { value: me });

// the outermost page of ours: walk up while the page above is ours and has the handle (in Telegram Web the page above is Telegram's and closed to us)
const outer = () => {
  let w = window;
  try {
    while (w.parent !== w && w.parent.__lbRest) w = w.parent;
  } catch {
    /* a page that is not ours above */
  }
  return w.__lbRest;
};

// automated frame captures (webdriver, ?still) must never see a page at rest
if (!navigator.webdriver && !STILL) {
  const hit = () => outer().touch(),
    on = (type, fn) => addEventListener(type, fn, { capture: true, passive: true });
  for (const type of ["pointerdown", "touchstart", "keydown", "wheel", "scroll", "visibilitychange"]) on(type, hit);
  on("pointermove", (e) => e.buttons && hit());
  // no idle timer: the owner wants the screen alive for as long as it is looked at (2026-12-13). The page still sleeps in the
  // background (hidden app) and under a cover (hold); sleep()/wake() stay for those.
}
