// THE SECRET ROOM ON THE HOME SCREEN (?secret). A newcomer sees nothing of it: the room is found in the game, after the
// first sold video. From then on a small door stands by the wheel with the count of keys beside it. With a key a tap brings
// the door to the middle of the screen, its leaves swing open and the player is in the room; without one a sheet says
// where keys come from. For checks: ?found=1&keys=2 (see room/keys.js).
import { D, E } from "../ds/tokens.js";
import { room, SECRET } from "../room/keys.js";
import { makeDoor, keyHTML, swing } from "../room/door.js";
import { makePortal } from "../room/portal.js";
import { prepare as prepareNoKeys, prepareLater as prepareNoKeysLater, show as showNoKeys } from "../room/nokeys.js";

const gsap = window.gsap,
  A = "../art/",
  $ = (s) => document.querySelector(s),
  RM = matchMedia("(prefers-reduced-motion: reduce)").matches,
  ROOM = "../index.html?set=star&night=1&arrive=1&from=home";
export { SECRET };
const el = (tag, cls, html = "") => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};
let small = null,
  busy = false;

// THE WAY IN: the small door flies to the middle and grows to full size over the rising night, the leaves swing into the
// room, the frame rushes past and the passage of light (room/portal.js) takes the player there
function enter() {
  if (busy) return;
  busy = true;
  if (RM) return void (location.href = ROOM);
  const r = small.querySelector(".door").getBoundingClientRect(),
    k = Math.min(1.25, innerWidth / 390, innerHeight / 700) * 1.08,
    go = el("div", "sgo", '<i class="sky"></i>'),
    portal = makePortal(),
    door = makeDoor(A),
    // the door is moved by the middle of its doorway (150, 232 in its own box), so it grows and rushes past around that point
    at = (x, y) => ({ x: x - 150, y: y - 232 });
  go.appendChild(door);
  document.body.append(go, portal.el);
  small.style.visibility = "hidden";
  gsap.set(door, { ...at(r.left + r.width / 2, r.top + r.height * 0.62), scale: r.width / 300 });
  const tl = gsap
    .timeline({ onComplete: () => (location.href = ROOM) })
    .to(go.querySelector(".sky"), { opacity: 1, duration: D.medium4, ease: E.out }, 0)
    .to(door, { ...at(innerWidth / 2, innerHeight * 0.5 + 30 * k), scale: k, duration: D.long3, ease: E.pop }, 0)
    .fromTo(door.querySelector(".dhole i"), { scale: 1 }, { scale: 2.6, opacity: 1, duration: D.medium3, ease: E.out }, 0.3);
  swing(tl, door, 0.45).to(door, { scale: k * 4.4, opacity: 0, duration: D.xlong1, ease: E.in }, "open+=0.4");
  portal.enter(tl, "open+=0.25");
  tl.add(() => (go.style.display = "none"), "open+=1.45");
}
// no key: the door is tried, it shakes, and the sheet says where keys come from
function knock() {
  if (!RM) gsap.fromTo(small, { x: -6 }, { x: 0, duration: D.long3, ease: E.springMax });
  showNoKeys(NOKEYS);
}
const NOKEYS = "../funnel/nokeys.html?home=1";

/** home: what the home screen lends — put(), its sprite-text writer. Returns the door's own taps, or null while the room is not found. */
export function setupDoor({ put }) {
  // the room's own "back" button: the night fades and the home screen comes back, now with the small door
  addEventListener("message", (e) => {
    if (e.origin !== location.origin) return;
    if (e.data?.type === "room-exit")
      gsap.to("#heroWin iframe", {
        opacity: 0,
        duration: D.medium2,
        ease: E.in,
        onComplete: () => (location.href = `${location.pathname}?secret=1`),
      });
    if (/^nokeys-/.test(e.data)) {
      $("#nokeys")?.remove();
      if (room.keys <= 0) setTimeout(() => prepareNoKeys(NOKEYS), 1500); // the next time it is needed it is ready again
    }
  });
  if (!room.found) return null;
  small = el(
    "div",
    "sdoor",
    `<i class="sglow"></i><span class="dbox"></span><span class="kc"><span class="dkey flat">${keyHTML(A)}</span><span class="kn"></span></span>`,
  );
  small.querySelector(".dbox").append(makeDoor(A));
  $("#comp").append(small);
  put(small.querySelector(".kn"), String(room.keys), "gold", { tone: { size: 15, sw: 3, depth: 2 } });
  // without a key the sheet is made ahead, once the home screen has loaded, so the tap on the door finds it ready
  if (room.keys <= 0) prepareNoKeysLater(NOKEYS);
  if (!RM) gsap.from(small, { scale: 0, duration: D.long3, delay: 1.1, ease: E.popStrong });
  return {
    // is this tap of the hero on the small door?
    hit: (e) => {
      const r = small.getBoundingClientRect();
      return e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 8 && e.clientY <= r.bottom + 8;
    },
    tap: () => (room.keys > 0 ? enter() : knock()),
  };
}
