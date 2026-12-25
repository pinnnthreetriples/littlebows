// Pixi 8 listens for the page's pointerup but never for pointercancel (events/EventSystem: only touchcancel is mapped,
// and only without pointer events), so a drag the browser takes away (a system gesture, a call, the app sent to the
// background) never ends on its own. Each drag asks for the cancel of its own finger here.

/** Calls `fn` once if the browser cancels pointer `id`; forgets it when that pointer lifts normally. Returns the stop. */
export function onCancel(id: number, fn: () => void): () => void {
  const cancel = (e: PointerEvent): void => {
    if (e.pointerId !== id) return;
    stop();
    fn();
  };
  const lift = (e: PointerEvent): void => {
    if (e.pointerId === id) stop();
  };
  function stop(): void {
    removeEventListener("pointercancel", cancel, true);
    removeEventListener("pointerup", lift, true);
  }
  addEventListener("pointercancel", cancel, true);
  addEventListener("pointerup", lift, true);
  return stop;
}

/** Calls `fn` once when the finger of `e`, now down, has gone more than `slop` px from here in any direction: from then on it drags. */
export function onDrag(e: { pointerId: number; clientX: number; clientY: number }, slop: number, fn: () => void): void {
  // (Pixi's events are used again: what is asked of this one is taken now)
  const { pointerId: id, clientX: x, clientY: y } = e;
  const move = (m: PointerEvent): void => {
    if (m.pointerId !== id || Math.hypot(m.clientX - x, m.clientY - y) <= slop) return;
    stop();
    fn();
  };
  const lift = (m: PointerEvent): void => {
    if (m.pointerId === id) stop();
  };
  function stop(): void {
    removeEventListener("pointermove", move, true);
    removeEventListener("pointerup", lift, true);
    removeEventListener("pointercancel", lift, true);
  }
  addEventListener("pointermove", move, true);
  addEventListener("pointerup", lift, true);
  addEventListener("pointercancel", lift, true);
}
