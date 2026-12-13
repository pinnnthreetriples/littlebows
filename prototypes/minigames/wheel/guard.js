// WHO MAY SPIN THE WHEEL. A spin takes a try or stars, so it starts only from a deliberate press on a spin control (the dome, the bar, a
// throw of the wheel), never from a tap that ended up on the wheel by accident: the tap that left another page and came down on the wheel
// when it appeared, a click on a page that is hidden or not yet settled, or a click whose press began somewhere else. A page the browser
// brings back from its memory is reloaded (net/fresh.js), so it is never a stale wheel that spins.
import { ROOT } from "./state.js";

/** How long a page that has just appeared ignores the wheel's controls (ms). */
export const SETTLE = 400;
let since = performance.now();
const rearm = () => (since = performance.now());
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && rearm());
addEventListener("pageshow", rearm);
// the page counts as appeared when its loading screen goes (ds/ready.js), and again whenever a cover (the chest scene) lets it go
new MutationObserver(() => ROOT.contains("ready") && rearm()).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

/** Is this page the visible, settled wheel right now? */
export const settled = () =>
  document.visibilityState === "visible" && ROOT.contains("ready") && !ROOT.contains("chest") && performance.now() - since > SETTLE;

/** A spin control: `spin()` runs on its click only when the press began on it (a finger or a mouse button that went down on it) or the
 * click comes from the keyboard (detail 0), and the page is settled both when the press began and when it ends. */
export function control(el, spin) {
  let pressed = false;
  el.addEventListener("pointerdown", () => (pressed = settled()), true);
  el.addEventListener("pointercancel", () => (pressed = false));
  el.addEventListener("click", (e) => {
    const ok = e.detail === 0 ? e.isTrusted : pressed;
    pressed = false;
    if (ok && settled()) spin(e);
  });
}
