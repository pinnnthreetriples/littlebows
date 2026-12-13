// The handshake with the wheel page when this page lies in its iframe over the win window: "chest-ready" when loaded,
// "chest-go" with the point the chest falls onto, "chest-cover" and "chest-in" as the scene goes on.
import { gsap } from "../../ds/env.js";
import { restBusy, sleepFor, wakeFor } from "../../ds/rest.js";
import { ready } from "../kit.js";
import { FRAMED } from "./page.js";
import { tgAwake } from "../../net/tg.js";

/** Tell the wheel page how far the scene has got (nothing when the page is on its own). */
export const tell = (type) => {
  if (FRAMED) window.parent.postMessage({ type }, "*");
};

/** Start the scene: inside the wheel on its "chest-go", on its own at once (the chest falls onto the middle). */
export function whenGo(scene, go) {
  // the app sent to the background stops the clock too, but a page on hold (below) sleeps for its own reason: neither side touches the other's
  tgAwake(
    () => sleepFor("away"),
    () => wakeFor("away"),
  );
  // the scene has no flag of its own to ask: the page counts as busy for 20 s after it starts, is woken from hold, or is touched
  let since = performance.now();
  const bump = () => (since = performance.now());
  for (const t of ["pointerdown", "keydown", "touchstart"]) addEventListener(t, bump, { capture: true, passive: true });
  restBusy(() => !document.documentElement.classList.contains("hold") && performance.now() - since < 20000);
  // the page waited hidden, its clock stood still: let two frames pass so the scene starts from a fresh clock and does not jump ahead
  addEventListener("message", (e) => {
    if (e.data && e.data.type === "chest-go") {
      scene.style.visibility = "visible";
      document.documentElement.classList.remove("hold");
      bump();
      wakeFor("hold");
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          gsap.ticker.tick();
          go(e.data);
        }),
      );
    }
  });
  // while it waits unseen under the win window the page does no work at all: the clock and the CSS motion stand still until "chest-go"
  if (FRAMED) {
    document.documentElement.classList.add("hold");
    sleepFor("hold");
    tell("chest-ready");
  } else {
    scene.style.visibility = "visible";
    ready(); // the loading screen of the design system stood over the page until the scene could begin
    requestAnimationFrame(() => requestAnimationFrame(() => go({ x: innerWidth / 2, y: innerHeight * 0.5 })));
  }
}
