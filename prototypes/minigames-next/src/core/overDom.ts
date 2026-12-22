// A DOM screen (the profile, «Пробники») covers the canvas and the canvas rests. A sheet or a message shown over such a screen
// brings the canvas over it for its time, transparent. Several may stand at once: the canvas goes back with the last of them.
import { app } from "./app";
import { setRenderPaused } from "./loop";
import { activeScene } from "./nav";

/** what stands over the DOM now: its layer, and whether it takes taps (a message lets them through to the page) */
const standing = new Set<{ z: number; taps: boolean }>();

function apply(): void {
  const host = app.canvas.parentElement, on = standing.size > 0;
  let z = 0, taps = false;
  for (const s of standing) {
    z = Math.max(z, s.z);
    taps ||= s.taps;
  }
  if (host) {
    host.style.zIndex = on ? String(z) : "";
    host.style.pointerEvents = on && !taps ? "none" : "";
  }
  app.renderer.background.alpha = on ? 0 : 1;
  const s = activeScene();
  setRenderPaused(!on && !!s?.dom && !s.root);
}

/** The canvas stands over the DOM screen at layer `z`; returns its release. Over a Pixi scene nothing happens. */
export function overDom(z: number, taps: boolean): () => void {
  if (!activeScene()?.dom) return () => undefined;
  const me = { z, taps };
  standing.add(me);
  apply();
  return () => {
    if (standing.delete(me)) apply();
  };
}
