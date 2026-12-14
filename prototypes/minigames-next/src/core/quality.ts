// Quality levels Ultra/High/Low/Lite (SPEC §4). Start from the device class, then follow the real frame intervals
// with hysteresis. Never switches while a decisive animation runs (lock()), never touches readability, sizes,
// mechanic timings or results: only resolution, particle counts, ray layers and art resolution.
import { quality as Q, type Quality } from "../design/tokens";
import { onFrame } from "./loop";

const ORDER: Quality[] = ["lite", "low", "high", "ultra"];
type Listener = (q: Quality) => void;
const listeners = new Set<Listener>();
let level: Quality = "high";
let locks = 0;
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
  if (!gl2 || cls === "LOW" || (mem !== undefined && mem <= 2)) return "lite";
  if (cls === "AVERAGE" || (mem !== undefined && mem <= 4)) return "low";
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
/** A decisive moment (spin landing, win reveal) runs: no switching until unlock(). */
export function lock(): () => void {
  locks++;
  let done = false;
  return () => {
    if (!done) {
      done = true;
      locks--;
    }
  };
}

/** Adaptive step: 3 s windows; two bad windows in a row step down, ten good ones step up (not above the start). */
export function startAdaptive(start: Quality): void {
  level = start;
  if (fixed) return;
  const ceiling = ORDER.indexOf(start);
  let acc = 0, n = 0, slow = 0, bad = 0, good = 0;
  onFrame((dt) => {
    acc += dt;
    n++;
    if (dt > 25) slow++;
    if (acc < 3000) return;
    const share = slow / n;
    acc = 0; n = 0; slow = 0;
    if (locks > 0 || document.hidden) return;
    if (share > 0.1) {
      good = 0;
      if (++bad >= 2) {
        bad = 0;
        const i = ORDER.indexOf(level);
        if (i > 0) setQuality(ORDER[i - 1]);
      }
    } else if (share < 0.01) {
      bad = 0;
      if (++good >= 10) {
        good = 0;
        const i = ORDER.indexOf(level);
        if (i < ceiling) setQuality(ORDER[i + 1]);
      }
    } else {
      bad = 0;
      good = 0;
    }
  });
}
