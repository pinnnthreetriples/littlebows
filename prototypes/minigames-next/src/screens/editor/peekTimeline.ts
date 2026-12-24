// Interactive multi-segment timeline scrubber for the owner's video preview studio (peekStudio.ts).
// External left/right handles sit outside the clip bounds so even narrow 1 s clips on 60 s+ videos stay easy to trim.
// Dragging updates the active clip's CSS position in place without rebuilding DOM nodes on every pointermove.
import type { PeekClip, PeekLimits } from "../../services/admin";
import { clamp, moveClip, trimClip } from "../../services/peekClips";
import { el } from "../../ui/dom/parts";

export interface TimelineCallbacks {
  onSelect(clips: PeekClip[], active: number): void;
  onDrag(clips: PeekClip[], active: number): void;
  onSeek(time: number): void;
}

export interface TimelineHandle {
  el: HTMLElement;
  setStrip(url: string | null): void;
  update(duration: number, clips: PeekClip[], active: number, limits: PeekLimits): void;
  setPlayhead(time: number): void;
}

export function createTimeline(cb: TimelineCallbacks): TimelineHandle {
  const wrap = el("div", "pk-track-wrap");
  const track = el("div", "pk-track");
  const dim = el("div", "pk-dim");
  const clipsLayer = el("div", "pk-clips");
  const head = el("div", "pk-head");
  track.append(dim, clipsLayer, head);
  wrap.append(track);

  let duration = 0;
  let clips: PeekClip[] = [];
  let active = 0;
  let limits!: PeekLimits;
  let boxes: HTMLElement[] = [];

  const pct = (t: number): string => `${duration > 0 ? clamp((t / duration) * 100, 0, 100) : 0}%`;
  const widthPct = (c: PeekClip): string => `${duration > 0 ? clamp(((c.end - c.start) / duration) * 100, 1, 100) : 0}%`;
  const timeAt = (clientX: number): number => {
    const r = track.getBoundingClientRect();
    return r.width > 0 && duration > 0 ? clamp(((clientX - r.left) / r.width) * duration, 0, duration) : 0;
  };

  type DragMode =
    | { kind: "seek" }
    | { kind: "trim"; index: number; edge: "start" | "end" }
    | { kind: "move"; index: number; originX: number; base: PeekClip[] };

  let drag: DragMode | null = null;

  const paintBox = (i: number): void => {
    const box = boxes[i], c = clips[i];
    if (!box || !c) return;
    box.style.left = pct(c.start);
    box.style.width = widthPct(c);
  };

  const startDrag = (e: PointerEvent, mode: DragMode): void => {
    if (duration <= 0) return;
    e.stopPropagation();
    drag = mode;
    try {
      track.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic or already-released pointer */
    }
    if (mode.kind === "seek") {
      const t = timeAt(e.clientX);
      head.style.left = pct(t);
      cb.onSeek(t);
    } else if (active !== mode.index) {
      active = mode.index;
      render();
      cb.onSelect(clips, active);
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
      paintBox(drag.index);
      cb.onDrag(clips, drag.index);
      cb.onSeek(drag.edge === "start" ? clips[drag.index].start : clips[drag.index].end);
      return;
    }
    const r = track.getBoundingClientRect();
    if (r.width <= 0) return;
    const dt = ((e.clientX - drag.originX) / r.width) * duration;
    clips = moveClip(drag.base, drag.index, dt, duration);
    paintBox(drag.index);
    cb.onDrag(clips, drag.index);
    cb.onSeek(clips[drag.index].start);
  });
  const endDrag = (): void => {
    if (!drag) return;
    const was = drag;
    drag = null;
    if (was.kind !== "seek") cb.onSelect(clips, active);
  };
  track.addEventListener("pointerup", endDrag);
  track.addEventListener("pointercancel", endDrag);

  function render(): void {
    clipsLayer.replaceChildren();
    boxes = [];
    if (duration <= 0) return;
    clips.forEach((c, i) => {
      const box = el("div", `pk-clip${i === active ? " on" : ""}`);
      box.style.left = pct(c.start);
      box.style.width = widthPct(c);
      box.addEventListener("pointerdown", (e) => startDrag(e, { kind: "move", index: i, originX: e.clientX, base: clips.map((x) => ({ ...x })) }));
      if (i === active) {
        const left = el("div", "pk-handle l", "|");
        const right = el("div", "pk-handle r", "|");
        left.addEventListener("pointerdown", (e) => startDrag(e, { kind: "trim", index: i, edge: "start" }));
        right.addEventListener("pointerdown", (e) => startDrag(e, { kind: "trim", index: i, edge: "end" }));
        box.append(left, right);
      }
      boxes.push(box);
      clipsLayer.append(box);
    });
  }

  return {
    el: wrap,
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
