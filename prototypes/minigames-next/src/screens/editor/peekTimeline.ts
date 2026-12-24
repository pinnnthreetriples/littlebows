// Interactive multi-segment timeline scrubber for the owner's video preview studio (peekStudio.ts).
// Supports scrubbing the playhead, tapping a clip to select it, dragging a clip body, and trimming left/right edges.
import type { PeekClip, PeekLimits } from "../../services/admin";
import { clamp, moveClip, trimClip } from "../../services/peekClips";
import { el } from "../../ui/dom/parts";

export interface TimelineCallbacks {
  onClips(clips: PeekClip[], active: number): void;
  onSeek(time: number): void;
}

export interface TimelineHandle {
  el: HTMLElement;
  setStrip(url: string | null): void;
  update(duration: number, clips: PeekClip[], active: number, limits: PeekLimits): void;
  setPlayhead(time: number): void;
}

export function createTimeline(cb: TimelineCallbacks): TimelineHandle {
  const track = el("div", "pk-track");
  const dim = el("div", "pk-dim");
  const clipsLayer = el("div");
  const head = el("div", "pk-head");
  track.append(dim, clipsLayer, head);

  let duration = 0;
  let clips: PeekClip[] = [];
  let active = 0;
  let limits!: PeekLimits;

  const pct = (t: number): string => `${duration > 0 ? clamp((t / duration) * 100, 0, 100) : 0}%`;
  const timeAt = (clientX: number): number => {
    const r = track.getBoundingClientRect();
    return r.width > 0 && duration > 0 ? clamp(((clientX - r.left) / r.width) * duration, 0, duration) : 0;
  };

  type DragMode =
    | { kind: "seek" }
    | { kind: "trim"; index: number; edge: "start" | "end" }
    | { kind: "move"; index: number; originX: number; base: PeekClip[] };

  let drag: DragMode | null = null;

  const startDrag = (e: PointerEvent, mode: DragMode): void => {
    if (duration <= 0) return;
    e.stopPropagation();
    drag = mode;
    track.setPointerCapture(e.pointerId);
    if (mode.kind === "seek") {
      const t = timeAt(e.clientX);
      head.style.left = pct(t);
      cb.onSeek(t);
    } else {
      active = mode.index;
      cb.onClips(clips, active);
    }
  };

  track.addEventListener("pointerdown", (e) => startDrag(e, { kind: "seek" }));
  track.addEventListener("pointermove", (e) => {
    if (!drag || duration <= 0) return;
    if (drag.kind === "seek") {
      const t = timeAt(e.clientX);
      head.style.left = pct(t);
      cb.onSeek(t);
      return;
    }
    if (drag.kind === "trim") {
      const t = timeAt(e.clientX);
      clips = trimClip(clips, drag.index, drag.edge, t, duration, limits);
      cb.onClips(clips, drag.index);
      cb.onSeek(drag.edge === "start" ? clips[drag.index].start : clips[drag.index].end);
      return;
    }
    const r = track.getBoundingClientRect();
    if (r.width <= 0) return;
    const dt = ((e.clientX - drag.originX) / r.width) * duration;
    clips = moveClip(drag.base, drag.index, dt, duration);
    cb.onClips(clips, drag.index);
    cb.onSeek(clips[drag.index].start);
  });
  const endDrag = (): void => void (drag = null);
  track.addEventListener("pointerup", endDrag);
  track.addEventListener("pointercancel", endDrag);

  function render(): void {
    clipsLayer.replaceChildren();
    if (duration <= 0) return;
    clips.forEach((c, i) => {
      const box = el("div", `pk-clip${i === active ? " on" : ""}`);
      box.style.left = pct(c.start);
      box.style.width = `${clamp(((c.end - c.start) / duration) * 100, 1, 100)}%`;
      box.addEventListener("pointerdown", (e) => startDrag(e, { kind: "move", index: i, originX: e.clientX, base: clips.map((x) => ({ ...x })) }));
      if (i === active) {
        const left = el("div", "pk-handle l", "|");
        const right = el("div", "pk-handle r", "|");
        left.addEventListener("pointerdown", (e) => startDrag(e, { kind: "trim", index: i, edge: "start" }));
        right.addEventListener("pointerdown", (e) => startDrag(e, { kind: "trim", index: i, edge: "end" }));
        box.append(left, right);
      }
      clipsLayer.append(box);
    });
  }

  return {
    el: track,
    setStrip(url) {
      track.style.backgroundImage = url ? `url("${url}")` : "none";
    },
    update(dur, nextClips, nextActive, nextLimits) {
      duration = dur;
      clips = nextClips;
      active = nextActive;
      limits = nextLimits;
      render();
    },
    setPlayhead(time) {
      head.style.left = pct(time);
    },
  };
}
