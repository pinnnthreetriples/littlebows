// The taps on nothing of a sampled session, for the owner's numbers (events.ts, which fetches this piece only for one).
import type { Application, Container, FederatedPointerEvent } from "pixi.js";
import { track, whereNow } from "./events";

/** a tap: the finger moved less than this (px) and was up within TAP_MS */
const TAP_PX = 12;
const TAP_MS = 500;
/** dead taps a session sends at most */
const DEAD_MAX = 20;

/** A tap on nothing that answers (where the player expected a button), as % of the screen. Pixi's boundary reports every
 *  pointer event, the ones that hit nothing too (target null or the stage); a drag is not a tap. `inert`: the surfaces that
 *  take every finger and where they do nothing with it (events.ts `inertWhen`). */
export function watchTaps(app: Application, inert: ReadonlyMap<Container, (x: number, y: number) => boolean>): void {
  let armed = false, id = 0, x = 0, y = 0, at = 0, left = DEAD_MAX;
  const d = app.renderer.events.rootBoundary.dispatch;
  d.on("pointerdown", (e: FederatedPointerEvent) => {
    const t = e.target as Container | null;
    armed = !t || t === app.stage || inert.get(t)?.(e.global.x, e.global.y) === true;
    id = e.pointerId;
    x = e.global.x;
    y = e.global.y;
    at = performance.now();
  });
  d.on("pointerup", (e: FederatedPointerEvent) => {
    if (!armed || !left || e.pointerId !== id) return;
    const still = Math.abs(e.global.x - x) + Math.abs(e.global.y - y) < TAP_PX && performance.now() - at < TAP_MS;
    if (still) {
      left--;
      const s = app.screen;
      track("dead_tap", { scene: whereNow(), x: Math.round((x / s.width) * 100), y: Math.round((y / s.height) * 100) });
    }
    armed = false;
  });
}
