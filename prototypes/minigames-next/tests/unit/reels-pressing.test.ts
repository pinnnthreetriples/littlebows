// Gesture-level regression tests for pressing() in games/reels/knobs.ts:
// disabled-at-pointerdown, intent invalidation across mode change, multi-touch isolation,
// pointercancel, visibilitychange (backgrounding), blur, pointerupoutside, and external cancel().
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Container, FederatedPointerEvent } from "pixi.js";

vi.mock("../../src/core/telegram", () => ({ haptic: vi.fn() }));
vi.mock("../../src/games/reels/parts", () => ({ spr: vi.fn() }));

import { pressing } from "../../src/games/reels/knobs";

type Handler = (e: FederatedPointerEvent) => void;

class FakeTarget {
  destroyed = false;
  private readonly handlers = new Map<string, Set<Handler>>();
  on(event: string, fn: Handler): void {
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(fn);
  }
  once(event: string, fn: Handler): void {
    const wrap: Handler = (e) => {
      this.handlers.get(event)?.delete(wrap);
      fn(e);
    };
    this.on(event, wrap);
  }
  emit(event: string, pointerId = 1): void {
    const ev = { pointerId } as FederatedPointerEvent;
    for (const fn of [...(this.handlers.get(event) ?? [])]) fn(ev);
  }
}

describe("pressing() gesture guard", () => {
  const winListeners = new Map<string, Set<EventListener>>();
  const docListeners = new Map<string, Set<EventListener>>();
  let hidden = false;

  beforeEach(() => {
    winListeners.clear();
    docListeners.clear();
    hidden = false;
    vi.stubGlobal("addEventListener", (type: string, fn: EventListener) => {
      let s = winListeners.get(type);
      if (!s) winListeners.set(type, (s = new Set()));
      s.add(fn);
    });
    vi.stubGlobal("removeEventListener", (type: string, fn: EventListener) => {
      winListeners.get(type)?.delete(fn);
    });
    vi.stubGlobal("document", {
      get hidden() {
        return hidden;
      },
      addEventListener: (type: string, fn: EventListener) => {
        let s = docListeners.get(type);
        if (!s) docListeners.set(type, (s = new Set()));
        s.add(fn);
      },
      removeEventListener: (type: string, fn: EventListener) => {
        docListeners.get(type)?.delete(fn);
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const fireWindow = (type: string, extra: Record<string, unknown> = {}): void => {
    for (const fn of [...(winListeners.get(type) ?? [])]) fn(extra as unknown as Event);
  };
  const fireDocument = (type: string): void => {
    for (const fn of [...(docListeners.get(type) ?? [])]) fn({} as Event);
  };

  it("never activates a button that was disabled at pointerdown even if enabled before lift", () => {
    const target = new FakeTarget();
    let enabled = false;
    const look = vi.fn(), act = vi.fn(), no = vi.fn();
    pressing(target as unknown as Container, () => enabled, look, act, no);

    target.emit("pointerdown", 1);
    expect(no).toHaveBeenCalledTimes(1);
    expect(look).not.toHaveBeenCalled();

    enabled = true;
    target.emit("pointerup", 1);
    target.emit("pointertap", 1);
    expect(act).not.toHaveBeenCalled();
  });

  it("cancels gesture when guard detects mode/spend condition change before pointertap", () => {
    const target = new FakeTarget();
    let dry = true;
    const look = vi.fn(), act = vi.fn();
    pressing(target as unknown as Container, () => true, look, act, undefined, () => {
      const wasDry = dry;
      return () => dry === wasDry;
    });

    target.emit("pointerdown", 1);
    expect(look).toHaveBeenCalledWith(true);

    dry = false;
    target.emit("pointerup", 1);
    target.emit("pointertap", 1);
    expect(look).toHaveBeenCalledWith(false);
    expect(act).not.toHaveBeenCalled();

    // Fresh conscious gesture in the new mode succeeds
    target.emit("pointerdown", 2);
    target.emit("pointerup", 2);
    target.emit("pointertap", 2);
    expect(act).toHaveBeenCalledTimes(1);
  });

  it("handle.cancel() visually releases and disarms held gesture", () => {
    const target = new FakeTarget();
    const look = vi.fn(), act = vi.fn();
    const handle = pressing(target as unknown as Container, () => true, look, act);

    target.emit("pointerdown", 1);
    expect(look).toHaveBeenLastCalledWith(true);

    handle.cancel();
    expect(look).toHaveBeenLastCalledWith(false);

    target.emit("pointerup", 1);
    target.emit("pointertap", 1);
    expect(act).not.toHaveBeenCalled();
  });

  it("isolates multi-touch pointers and ignores second finger while first holds", () => {
    const target = new FakeTarget();
    const look = vi.fn(), act = vi.fn();
    pressing(target as unknown as Container, () => true, look, act);

    target.emit("pointerdown", 1);
    target.emit("pointerdown", 2);
    target.emit("pointerup", 2);
    target.emit("pointertap", 2);
    expect(act).not.toHaveBeenCalled();
    expect(look).toHaveBeenCalledTimes(1);

    target.emit("pointerup", 1);
    target.emit("pointertap", 1);
    expect(act).toHaveBeenCalledTimes(1);
  });

  it("cancels held gesture on pointercancel, visibilitychange hidden, blur, and pointerupoutside", () => {
    for (const reason of ["pointercancel", "hidden", "blur", "outside"] as const) {
      const target = new FakeTarget();
      const look = vi.fn(), act = vi.fn();
      pressing(target as unknown as Container, () => true, look, act);

      target.emit("pointerdown", 7);
      expect(look).toHaveBeenLastCalledWith(true);

      if (reason === "pointercancel") fireWindow("pointercancel", { pointerId: 7 });
      else if (reason === "hidden") {
        hidden = true;
        fireDocument("visibilitychange");
      } else if (reason === "blur") fireWindow("blur");
      else target.emit("pointerupoutside", 7);

      expect(look).toHaveBeenLastCalledWith(false);
      target.emit("pointerup", 7);
      target.emit("pointertap", 7);
      expect(act, reason).not.toHaveBeenCalled();
      hidden = false;
    }
  });
});
