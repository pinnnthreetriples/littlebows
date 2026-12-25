// THE HOME'S SCROLL: a finger or the mouse drags the page, the mouse's wheel turns it, a drag let go glides on. It holds only the numbers:
// the home puts the page by them in its frame (scenes/home.ts).
import type { Container } from "pixi.js";
import { app } from "../core/app";
import { homeLook as H } from "../design/parts/home";

const SC = H.more.scroll;

export interface ScrollHost {
  /** nothing stands over the home and nothing goes on in it */
  can(): boolean;
  /** a horizontal swipe has taken the finger (the second slide's) */
  claimed(): boolean;
}

export class PageScroll {
  /** where, how fast it glides (px/s), how far it can go */
  y = 0;
  v = 0;
  private max = 0;
  dragging = false;

  constructor(private page: Container, private host: ScrollHost) {}

  /** The page as it is laid out now goes `max` px: it stands at the same share of its way as before, so the turned phone shows the same part
   *  of it, the end at the end. */
  reach(max: number): void {
    this.y = this.max ? (this.y / this.max) * max : 0;
    this.max = max;
  }
  toEnd(): void {
    this.y = this.max;
  }

  stepScroll(dt: number): void {
    const S = this;
    if (this.dragging) return;
    if (Math.abs(S.v) < SC.stopV) {
      S.v = 0;
      return;
    }
    const sec = Math.min(dt / 1000, SC.maxDt);
    S.y = Math.max(0, Math.min(S.max, S.y + S.v * sec));
    S.v *= Math.exp(-SC.friction * sec);
    if (S.y <= 0 || S.y >= S.max) S.v = 0;
  }

  /** a finger or the mouse drags the page; the wheel scrolls it. Only on the home itself, only on the canvas (sheets are DOM above it). */
  listenScroll(): () => void {
    const cv = app.canvas as HTMLCanvasElement;
    const S = this;
    let down: { id: number; y0: number; at0: number; moved: boolean } | null = null;
    const samples: { y: number; t: number }[] = [];
    const can = () => this.host.can() && S.max > 0;
    const onDown = (e: PointerEvent) => {
      if (!can()) return;
      down = { id: e.pointerId, y0: e.clientY, at0: S.y, moved: false };
      samples.length = 0;
      S.v = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      // a horizontal swipe is the slide's: this finger does not scroll
      if (this.host.claimed()) {
        down = null;
        return;
      }
      if (!down.moved && Math.abs(e.clientY - down.y0) > SC.slop) {
        down.moved = true;
        this.dragging = true;
        // a drag is not a tap: the buttons under the finger stop listening until it lifts
        this.page.interactiveChildren = false;
      }
      if (!down.moved) return;
      S.y = Math.max(0, Math.min(S.max, down.at0 + down.y0 - e.clientY));
      const now = performance.now();
      samples.push({ y: e.clientY, t: now });
      while (samples.length > 1 && now - samples[0].t > SC.window * 1000) samples.shift();
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const was = down.moved;
      down = null;
      this.dragging = false;
      if (was && samples.length > 1) {
        const a = samples[0], b = samples[samples.length - 1];
        S.v = b.t > a.t ? ((a.y - b.y) / (b.t - a.t)) * 1000 : 0;
      }
      setTimeout(() => (this.page.interactiveChildren = true), 0);
    };
    const onWheel = (e: WheelEvent) => {
      if (!can() || e.target !== cv) return;
      S.v = 0;
      S.y = Math.max(0, Math.min(S.max, S.y + e.deltaY * (e.deltaMode === 1 ? 16 : 1)));
    };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("wheel", onWheel, { passive: true });
    addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onUp);
    return () => {
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("wheel", onWheel);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onUp);
    };
  }
}
