// THE DOOR OF THE SECRET ROOM, IN PARTS: the frame, two leaves that swing into the room, the seam of light between them,
// the star keyhole with its glow, the night seen through the doorway. And the key: its body, its gem, a glint.
// One door for every place it stands in: full size in the scene after the deck, small on the home screen.
import { D, E } from "../ds/tokens.js";
import { pic } from "../ds/webp.js";

/** The key's parts. a = the path to the art folder; xl = "_xl" for the large picture (the scene where the key fills the screen). */
export const keyHTML = (a, xl = "") =>
  `<span class="fl"><img src="${pic(a, `nt_key${xl}`)}" alt=""><img class="g" src="${pic(a, `nt_key_gem${xl}`)}" alt=""><i class="gt"></i></span>`;

/** Build the door (300 x 374 in its own box, the keyhole's centre at 150, 198). */
export function makeDoor(a) {
  const door = document.createElement("div");
  let stars = "";
  for (let k = 0; k < 7; k++) stars += `<i style="left:${10 + ((k * 37) % 76)}%;top:${10 + ((k * 23) % 60)}%"></i>`;
  door.className = "door";
  door.setAttribute("aria-hidden", "true");
  door.innerHTML =
    `<span class="leaves"><span class="dsky">${stars}<b></b></span><span class="leaf l"><img src="${pic(a, "dr_leaf")}" alt=""></span>` +
    `<span class="leaf r"><img src="${pic(a, "dr_leaf")}" alt=""></span></span>` +
    `<i class="seam"></i><img class="dframe" src="${pic(a, "dr_frame")}" alt="">` +
    `<span class="dhole"><i></i><img src="${pic(a, "dr_hole")}" alt=""></span>` +
    '<i class="gt g1"></i><i class="gt g2"></i><i class="gt g3"></i>';
  return door;
}

/** The door opens, on timeline tl at time or label `at`: the seam flares, the keyhole goes, the leaves swing into the room. */
export function swing(tl, door, at) {
  const q = (s) => door.querySelector(s);
  return tl
    .to(q(".dhole"), { scale: 0.2, opacity: 0, duration: D.medium2, ease: E.in }, at)
    .to(q(".seam"), { scaleX: 6, opacity: 1, duration: D.medium4, ease: E.in }, "<")
    .to(door.querySelectorAll(".gt"), { scale: 0, duration: D.medium1, ease: E.in }, "<")
    .addLabel("open", ">")
    .to(q(".leaf.l"), { rotationY: 104, duration: D.xlong2, ease: E.inOut }, "open")
    .to(q(".leaf.r"), { rotationY: -104, duration: D.xlong2, ease: E.inOut }, "open")
    .to(q(".dsky b"), { opacity: 1, scale: 1.5, duration: D.xlong2, ease: E.out }, "open")
    .to(q(".seam"), { opacity: 0, duration: D.medium4, ease: E.out }, "open+=0.2");
}
