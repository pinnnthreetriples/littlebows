// Pure clip-timeline arithmetic for the owner's video preview editor (screens/editor/peekStudio.ts).
// Lives under services/ so it is unit-tested directly without DOM and keeps clip validation in sync with peek_cut.py.
import type { PeekClip, PeekLimits } from "./admin";

export const DEFAULT_LIMITS: PeekLimits = {
  max_clips: 6,
  min_clip: 0.2,
  min_total: 0.5,
  max_total: 12.0,
  blur_min: 0.0,
  blur_max: 8.0,
  blur_default: 3.0,
  fps: 10,
};

const round2 = (n: number): number => Math.round(n * 100) / 100;
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Total duration of all clips in seconds. */
export const totalDuration = (clips: readonly PeekClip[]): number =>
  round2(clips.reduce((acc, c) => acc + Math.max(0, c.end - c.start), 0));

/** Formats seconds as `m:ss.t` (e.g. `0:04.2` or `1:12.5`). */
export function formatSec(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10 + 1e-6);
  return `${m}:${String(whole).padStart(2, "0")}.${tenths}`;
}

/** Initial clips for a video that has no manual cut yet: three 0.8 s picks at 25 / 50 / 75 % (or one full clip if short). */
export function defaultClips(duration: number, limits: PeekLimits = DEFAULT_LIMITS): PeekClip[] {
  const d = Math.max(limits.min_total, duration);
  if (d <= 3.5) return [{ start: 0, end: round2(Math.min(d, limits.max_total)) }];
  const span = Math.min(1.2, Math.max(0.8, d * 0.08));
  return [0.25, 0.5, 0.75].map((p) => {
    const start = round2(clamp(d * p, 0, Math.max(0, d - span)));
    return { start, end: round2(Math.min(d, start + span)) };
  });
}

/** Normalizes saved clips against the current video duration. */
export function sanitizeClips(raw: readonly PeekClip[], duration: number, limits: PeekLimits = DEFAULT_LIMITS): PeekClip[] {
  const out = raw
    .map((c) => {
      const start = round2(clamp(c.start, 0, Math.max(0, duration - limits.min_clip)));
      const end = round2(clamp(c.end, start + limits.min_clip, duration));
      return { start, end };
    })
    .filter((c) => c.end - c.start >= limits.min_clip - 1e-6);
  return out.length ? out.slice(0, limits.max_clips) : defaultClips(duration, limits);
}

/** Trims one edge of clip `index` to `time`, keeping `min_clip` and video bounds `[0, duration]`. */
export function trimClip(
  clips: readonly PeekClip[],
  index: number,
  edge: "start" | "end",
  time: number,
  duration: number,
  limits: PeekLimits = DEFAULT_LIMITS,
): PeekClip[] {
  const cur = clips[index];
  if (!cur) return [...clips];
  const next =
    edge === "start"
      ? { start: round2(clamp(time, 0, cur.end - limits.min_clip)), end: cur.end }
      : { start: cur.start, end: round2(clamp(time, cur.start + limits.min_clip, duration)) };
  return clips.map((c, i) => (i === index ? next : c));
}

/** Moves an entire clip preserving its length, clamped to `[0, duration]`. */
export function moveClip(clips: readonly PeekClip[], index: number, delta: number, duration: number): PeekClip[] {
  const cur = clips[index];
  if (!cur) return [...clips];
  const len = cur.end - cur.start;
  const start = round2(clamp(cur.start + delta, 0, Math.max(0, duration - len)));
  return clips.map((c, i) => (i === index ? { start, end: round2(start + len) } : c));
}

/** Adds a new segment near `at` (or after the last clip), respecting `max_clips` and remaining budget. */
export function addClip(
  clips: readonly PeekClip[],
  at: number,
  duration: number,
  limits: PeekLimits = DEFAULT_LIMITS,
): { clips: PeekClip[]; active: number } | null {
  if (clips.length >= limits.max_clips) return null;
  const budget = Math.max(limits.min_clip, Math.min(2.0, limits.max_total - totalDuration(clips)));
  const len = Math.min(budget, duration);
  if (len < limits.min_clip) return null;
  const inside = clips.some((c) => at >= c.start && at <= c.end);
  const anchor = inside ? Math.min(duration - len, (clips[clips.length - 1]?.end ?? 0) + 0.5) : at;
  const start = round2(clamp(anchor, 0, Math.max(0, duration - len)));
  const end = round2(Math.min(duration, start + len));
  if (end - start < limits.min_clip - 1e-6) return null;
  const next = [...clips, { start, end }];
  return { clips: next, active: next.length - 1 };
}

/** Splits clip `index` at `playhead` into two clips (so the owner can delete or move either half). */
export function splitClip(
  clips: readonly PeekClip[],
  index: number,
  playhead: number,
  limits: PeekLimits = DEFAULT_LIMITS,
): { clips: PeekClip[]; active: number } | null {
  if (clips.length >= limits.max_clips) return null;
  const cur = clips[index];
  if (!cur) return null;
  const cut = round2(playhead);
  if (cut - cur.start < limits.min_clip || cur.end - cut < limits.min_clip) return null;
  const next = [...clips.slice(0, index), { start: cur.start, end: cut }, { start: cut, end: cur.end }, ...clips.slice(index + 1)];
  return { clips: next, active: index + 1 };
}

/** Removes clip `index` when more than one clip exists. */
export function removeClip(clips: readonly PeekClip[], index: number): { clips: PeekClip[]; active: number } | null {
  if (clips.length <= 1 || index < 0 || index >= clips.length) return null;
  const next = clips.filter((_, i) => i !== index);
  return { clips: next, active: Math.min(index, next.length - 1) };
}

/** Returns a problem kind when clips cannot be saved yet, or null when valid. */
export function clipProblem(clips: readonly PeekClip[], limits: PeekLimits = DEFAULT_LIMITS): "short" | "long" | null {
  const total = totalDuration(clips);
  if (total < limits.min_total - 1e-6) return "short";
  if (total > limits.max_total + 1e-6) return "long";
  return null;
}

/** Given current playback time while previewing the spliced clips, returns the next time to jump to (or null to keep playing). */
export function spliceNext(clips: readonly PeekClip[], idx: number, time: number): { index: number; seek: number } | null {
  if (!clips.length) return null;
  const cur = clips[idx] ?? clips[0];
  if (time < cur.start - 0.08) return { index: idx, seek: cur.start };
  if (time >= cur.end - 0.04) {
    const nextIdx = (idx + 1) % clips.length;
    return { index: nextIdx, seek: clips[nextIdx].start };
  }
  return null;
}
