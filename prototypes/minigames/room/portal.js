// THE PASSAGE INTO THE SECRET ROOM. One picture for both ends of the way: at the door the light of the room rises over
// the doorway until it is everything, hoops of light rush past and stars streak by; the room's page carries the same
// picture in its own markup (index.html), so it is there before any script runs, and lets it go once the room is ready.
// The motion itself is CSS (room/portal.css): scripts here only build the markup and switch its classes.
import { D } from "../ds/tokens.js";

const hoops = [0, 1, 2].map((i) => `<i class="hoop" style="--i:${i}"></i>`).join(""),
  stars = Array.from({ length: 12 }, (_, i) => `<i class="star" style="--i:${(i * 5) % 12};--a:${i * 30 + 11}deg"></i>`).join("");
/** The passage's markup; index.html holds a copy of it for the room's side. */
export const PORTAL = `<i class="bg"></i><div class="far"><i class="core"></i><div class="hoops">${hoops}</div><div class="stars">${stars}</div></div>`;

/** The door's side. Returns the passage's element and enter(tl, at): on timeline tl at `at` the light grows until it is everything. */
export function makePortal() {
  const el = document.createElement("div");
  el.className = "ptl";
  el.innerHTML = PORTAL;
  return {
    el,
    enter: (tl, at) =>
      tl
        .add(() => el.classList.add("on", "full"), at)
        // the light takes its time to grow, then a breath inside the passage before the room's page is asked for
        .to({}, { duration: D.xlong3 + D.long2 }, at),
  };
}
/** The room's side: the passage that came with the page lets go — its light sinks into the point (x, y) of the screen. */
export function leavePortal(x, y) {
  const el = document.querySelector(".ptl.here");
  if (!el) return;
  const far = el.querySelector(".far").getBoundingClientRect();
  el.style.setProperty("--tx", `${(x - far.left).toFixed(1)}px`);
  el.style.setProperty("--ty", `${(y - far.top).toFixed(1)}px`);
  el.classList.add("out");
  setTimeout(() => el.remove(), 1500);
}
