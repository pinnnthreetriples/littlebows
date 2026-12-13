// THE HIDDEN METER: a small readout for the owner's own phone (frames per second, long frames, wheel paints, rest and hold state), so the heat of
// the page can be measured where it happens. It costs nothing while it is off: no loop, no timer, only one tap listener on the outermost page.
// On with ?meter=1, with localStorage.lbMeter = "1", or by tapping 5 times within 2 s in the top-left 60x60 px corner (the flag is then kept).
// It counts the ticks of the GSAP clock, which is the page's real frame loop: a page that sleeps (rest, hold, background) shows 0 here.
// The box is drawn only by the outermost page; a page of ours in a frame only answers the readings (a handle, like __lbRest), when asked.
import { gsap, STILL } from "./env.js";
import { OURS } from "../net/frame.js";

const KEY = "lbMeter",
  // automated captures never see the box unless ?meter=1 asks for it; the flag and the gesture are for real hands only
  AUTO = !!navigator.webdriver || STILL;
let paints = 0;
/** The wheel painted its canvases once (called by wheel/tick.js on every real paint). */
export const painted = () => paints++;

const store = (v) => {
  try {
    if (v === undefined) return localStorage.getItem(KEY) === "1";
    v ? localStorage.setItem(KEY, "1") : localStorage.removeItem(KEY);
  } catch {
    /* storage closed (private mode, a sandboxed frame): the flag just does not stay */
  }
  return false;
};

// ---- the counting of this document (runs only while someone asked for it)
const st = { fps: 0, max: 0, paint: 0, at: 0 };
let sampling = false,
  frames = 0,
  p0 = 0,
  t0 = 0,
  last = 0,
  longs = [];
function step() {
  const now = performance.now(),
    gap = now - last;
  last = now;
  frames++;
  // a gap after the clock slept is not a slow frame: only 50 ms to 1 s counts
  if (gap > 50 && gap < 1000) longs.push(now);
  if (now - t0 >= 1000) {
    st.fps = (frames * 1000) / (now - t0);
    st.paint = ((paints - p0) * 1000) / (now - t0);
    st.max = Math.max(st.max, st.fps);
    frames = 0;
    p0 = paints;
    t0 = now;
    st.at = now;
    while (longs.length && now - longs[0] > 10000) longs.shift();
  }
}
function sample(on) {
  if (on === sampling) return;
  sampling = on;
  if (on) {
    last = t0 = performance.now();
    frames = 0;
    p0 = paints;
    longs = [];
    gsap.ticker.add(step);
  } else gsap.ticker.remove(step);
}
// a sleeping clock sends no ticks: a reading older than 1.5 s is a page standing still
const read = () => {
  const stale = performance.now() - st.at > 1500;
  return {
    fps: stale ? 0 : st.fps,
    paint: stale ? 0 : st.paint,
    max: st.max,
    long: longs.filter((t) => performance.now() - t < 10000).length,
    rest: window.__lbRest?.state() || "",
  };
};
// for the page above (the home reads the wheel in its frame)
Object.defineProperty(window, "__lbMeter", { value: { sample, read } });

// ---- the box (outermost page only)
let box = null,
  timer = 0;
const n = (v) => Math.round(v);
function render() {
  const a = read(),
    lines = [`fps ${n(a.fps)} max ${n(a.max)} long ${a.long}`, `paint ${n(a.paint)} dpr ${window.devicePixelRatio}`, `rest ${a.rest || "-"}`];
  for (const f of document.querySelectorAll("iframe"))
    try {
      const m = f.contentWindow.__lbMeter;
      if (!m) continue;
      m.sample(true); // asks again every second: a frame that was rebuilt starts counting at once
      const b = m.read();
      lines.push(`frame fps ${n(b.fps)} paint ${n(b.paint)} long ${b.long}`, `frame rest ${b.rest || "-"}`);
    } catch {
      /* not a page of ours */
    }
  box.textContent = lines.join("\n");
}
function show(on) {
  if (on === !!box) return;
  if (!on) {
    sample(false);
    clearInterval(timer);
    box.remove();
    box = null;
    for (const f of document.querySelectorAll("iframe"))
      try {
        f.contentWindow.__lbMeter?.sample(false);
      } catch {
        /* not a page of ours */
      }
    return;
  }
  box = document.createElement("div");
  box.style.cssText =
    "position:fixed;left:2px;top:2px;padding:3px 5px;border-radius:4px;white-space:pre;pointer-events:none;font:10px/1.25 ui-monospace,Menlo,Consolas,monospace;" +
    "color:var(--text);background:rgb(var(--ink-6) / .72);z-index:var(--z-flash)";
  document.body.append(box);
  sample(true);
  render();
  timer = setInterval(render, 1000);
}

if (!OURS) {
  const flag = new URLSearchParams(location.search).get("meter") === "1" || (!AUTO && store());
  if (flag) show(true);
  if (!AUTO) {
    let taps = [];
    addEventListener(
      "pointerdown",
      (e) => {
        if (e.clientX > 60 || e.clientY > 60) return;
        const now = performance.now();
        taps = [...taps.filter((t) => now - t < 2000), now];
        if (taps.length < 5) return;
        taps = [];
        show(!box);
        store(!!box);
      },
      { capture: true, passive: true },
    );
  }
}
