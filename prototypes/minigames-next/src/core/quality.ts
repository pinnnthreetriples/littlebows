// Quality levels Ultra/High/Low/Lite (SPEC §4). Start from the device class, then follow the real frame intervals
// with hysteresis. Never switches while a decisive animation runs (lock()), never touches readability, sizes,
// mechanic timings or results: only resolution, particle counts, ray layers and art resolution.
import { quality as Q, type Quality } from "../design/tokens";
import { fullPace, onFrame } from "./loop";

const ORDER: Quality[] = ["lite", "low", "high", "ultra"];
type Listener = (q: Quality) => void;
const listeners = new Set<Listener>();
let level: Quality = "high";
let locks = 0;
/** of these, those under which the frames count (`lock(true)`) */
let heeded = 0;
/** the level they have asked for, until nothing decisive runs */
let due: Quality | null = null;
let fixed = false;

/** The device's level, chosen once at boot BEFORE any picture is loaded (the pictures' resolution follows it). */
export function initialQuality(): Quality {
  level = pickInitial();
  return level;
}
function pickInitial(): Quality {
  const p = new URLSearchParams(location.search).get("q");
  if (p && p in Q) {
    fixed = true;
    return p as Quality;
  }
  const ua = navigator.userAgent;
  const mem = (navigator as { deviceMemory?: number }).deviceMemory;
  // Telegram's Android user agent ends with "Telegram-Android/x (… ; LOW|AVERAGE|HIGH)"
  const cls = /Telegram-Android\/[^(]*\([^)]*;\s*(LOW|AVERAGE|HIGH)\)/i.exec(ua)?.[1]?.toUpperCase();
  const gl2 = (() => {
    try {
      return !!document.createElement("canvas").getContext("webgl2");
    } catch {
      return false;
    }
  })();
  // Lite keeps 1x art to stay inside the 32 MiB texture budget (only for phones without WebGL2 or with 2 GB or less),
  // while keeping stage/text resolution at 2 so letters stay sharp. Telegram's LOW class alone is not that: a 4 GB
  // phone with a 720p screen (Realme C51) has room for Low's sharp 2x art (owner's tester, 2026-12-20).
  if (!gl2 || (mem !== undefined && mem <= 2)) return "lite";
  if (cls === "LOW" || cls === "AVERAGE" || (mem !== undefined && mem <= 4)) return "low";
  if (/iPhone|iPad|Macintosh/.test(ua) || cls === "HIGH") return "high";
  return /Android/.test(ua) ? "low" : "high";
}

export const current = (): Quality => level;
export const settings = () => Q[level];
export function onQuality(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function setQuality(q: Quality): void {
  if (q === level) return;
  level = q;
  for (const f of listeners) f(q);
}
/** A decisive moment (spin landing, win reveal) runs: no switching until unlock(). `heed`: its frames count all the same and the switch they ask for waits
 *  for its end: for a game whose every busy frame is such a moment, or a hot phone would never be helped in it. */
export function lock(heed = false): () => void {
  locks++;
  if (heed) heeded++;
  let done = false;
  return () => {
    if (!done) {
      done = true;
      locks--;
      if (heed) heeded--;
    }
  };
}

/** The share of janky frames in a window of frame intervals (ms). A frame is janky when it took half again as long as
 * the window's usual frame (the median), and never below 25 ms: a phone capped at 30 fps draws every frame in 33 ms,
 * which is its steady pace, not jank (at 60 Hz the line stays at 25 ms, as before). */
export function jankShare(dts: ArrayLike<number>): number {
  const n = dts.length;
  if (!n) return 0;
  const sorted = Array.from(dts).sort((a, b) => a - b);
  const median = sorted[Math.floor(n / 2)];
  const line = Math.max(1000 / 60, median) * 1.5;
  let slow = 0;
  for (let i = 0; i < n; i++) if (dts[i] > line) slow++;
  return slow / n;
}

/** The window's usual frame (ms): the median of its intervals. */
export function medianMs(dts: ArrayLike<number>): number {
  if (!dts.length) return 0;
  const sorted = Array.from(dts).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
/** A phone that has throttled itself (heat) draws every frame slowly and evenly: no jank by the median rule, but its
 *  usual frame is slower than this (ms; under 42 fps while the game asks for 60). */
const HOT_MS = 24;

/** Adaptive step: 3 s windows of full-pace frames (the idle and resting paces are the game's choice, not the phone's
 *  trouble); two bad windows in a row step down, ten good ones step up (not above the start). A window is bad when 10 %
 *  of its frames are janky, or when its usual frame is slow (a hot phone). Stepping down never goes below Low: Lite is
 *  only a boot-time choice for <= 2 GB / no-WebGL2 devices, never a runtime fallback from jank. */
export function startAdaptive(start: Quality): void {
  level = start;
  if (fixed) return;
  const ceiling = ORDER.indexOf(start);
  const floor = Math.min(ceiling, ORDER.indexOf("low"));
  let acc = 0, bad = 0, good = 0, was = false;
  const win: number[] = [];
  // from the level it stands at now, once nothing decisive runs
  const step = (by: 1 | -1): void => {
    const to = ORDER[ORDER.indexOf(level) + by];
    if (locks > 0) due = to;
    else setQuality(to);
  };
  onFrame((dt) => {
    if (due && !locks) {
      setQuality(due);
      due = null;
    }
    // a frame after an idle one carries the idle interval: counted from the next one on
    const full = fullPace();
    if (!full || !was) {
      was = full;
      return;
    }
    acc += dt;
    win.push(dt);
    if (acc < 3000) return;
    const share = jankShare(win);
    const slow = medianMs(win) > HOT_MS;
    const hot = slow && ORDER.indexOf(level) > floor;
    acc = 0;
    win.length = 0;
    if (locks > heeded || document.hidden) return;
    if (share > 0.1 || hot) {
      good = 0;
      if (++bad >= 2) {
        bad = 0;
        if (ORDER.indexOf(level) > floor) step(-1);
      }
    } else if (share < 0.01 && !slow) {
      bad = 0;
      if (++good >= 10) {
        good = 0;
        if (ORDER.indexOf(level) < ceiling) step(1);
      }
    } else {
      bad = 0;
      good = 0;
    }
  });
}
