// Hand-off to the chest page and onward: the chest iframe that opens right in the win window, and the screens the chest
// and the star try lead to.
import { REDUCED } from "../ds/env.js";
import { motion } from "../ds/motion.js";
import { ROOT, COVER, win, S } from "./state.js";
import { WAL, hudEl } from "./wallet.js";
import { NIGHT, PRIZES, REAL } from "./config.js";
import { onAnswer } from "../net/live.js";
import { SECRET } from "../room/keys.js";

// the new path: the videos come as a deck; a chest won inside the secret room is an ordinary one and leads back to the room
const FLAG = SECRET ? `&secret=1${NIGHT ? "&room=1" : ""}` : "",
  CHEST = `funnel/chest.html?${NIGHT ? "kind=normal&v=ll&" : ""}`;

// won videos come in a chest too, with as many videos as the sector gave
const videosUrl = (p) => `funnel/chest.html?kind=normal&from=shop&bal=${WAL.stars}&v=${"l".repeat(parseInt(p.num.replace("×", ""), 10) || 1)}${FLAG}`;

// the chest and the star try lead on: the screen dims out and the opened chest / the star wheel comes
// THE CHEST OPENS RIGHT IN THE WIN WINDOW. The chest page is loaded ahead, see-through, on top of the window; on "Открыть" it drops
// its chest onto the prize, opens it and then turns into the list of videos, so there is no cut between the two screens
let chestFr = null,
  chestFor = "",
  chestReady = false,
  chestGo = null,
  chestEnd = null;
const chestUrl = (p) => (p.kind === "chest" ? `${CHEST}st=open${FLAG}` : p.kind === "video" ? `${videosUrl(p)}&st=open` : "");
export function chestDrop() {
  if (chestFr && !chestFr.classList.contains("on")) {
    chestFr.remove();
    chestFr = null;
    COVER.chest = false;
    win.cover(false);
    ROOT.remove("chest");
  }
}
// the chest page of url u as a see-through frame over the window (one is kept: what was loaded ahead is the one that is used)
function frame(u) {
  if (chestFr?.isConnected && chestFor === u && !chestFr.classList.contains("on")) return;
  chestDrop();
  chestReady = false;
  chestGo = null;
  chestFor = u;
  chestFr = document.createElement("iframe");
  chestFr.id = "chestfr";
  chestFr.src = u;
  document.body.appendChild(chestFr);
}
// THE CHEST PAGE LOADS EARLY IN THE SPIN, NOT AT ITS END. The page is heavy (its own GSAP, ~30 modules, styles, API calls) and loading it while
// the wheel slows down could stall the last turns, where a hitch is seen. The server's answer already says the prize, so the page starts
// loading a moment after the spin begins (the wheel is at speed then and its blur hides a stall), and it then sleeps unseen ("hold"). The delay lets
// the spin's own start (pay() has taken the price, the launch) go first; a spin that did not start (refused) loads nothing.
if (REAL)
  onAnswer((res) =>
    setTimeout(() => {
      if (S.spinning) prepare(PRIZES[res.index]);
    }, 700),
  );
/** The prize is known (the wheel has begun to slow down): if it has a chest scene, its page starts loading now, not when the window opens. */
export function prepare(p) {
  const u = chestUrl(p);
  if (u) frame(u);
}
// the win window's opener for prize p: null when its prize has no chest scene.
// A player who asked for less motion gets the same hand-off: the chest page stands at the end of its scene, the cards are dealt at once.
export function opener(p) {
  const u = chestUrl(p);
  if (!u) return null;
  frame(u);
  return (o) => {
    chestEnd = o.end;
    const go = () => {
      clearTimeout(giveUp);
      ROOT.remove("wait");
      chestFr.classList.add("on");
      chestFr.contentWindow.postMessage({ type: "chest-go", x: o.x, y: o.y }, "*");
      o.swallow(0.34);
    };
    // the chest page is not here yet (a slow line): the loading screen of the design system stands over the empty window until it comes,
    // and if it has not come in 12 s it is asked for once more
    let giveUp = 0;
    if (!chestReady) {
      setTimeout(() => !chestReady && ROOT.add("wait"), 250);
      giveUp = setTimeout(() => !chestReady && (chestFr.src = u), 12000);
    }
    if (chestReady) go();
    else chestGo = go;
  };
}
addEventListener("message", (e) => {
  const t = e.data && e.data.type;
  if (t === "chest-ready") {
    chestReady = true;
    if (chestGo) chestGo();
  }
  // the chest page over this one is done: this page goes where it says (it replaces itself in the history)
  if (t === "leave" && e.origin === location.origin && e.source === chestFr?.contentWindow) location.replace(e.data.url);
  if (t === "chest-cover") {
    COVER.chest = true;
    win.cover(true);
    ROOT.add("chest");
  }
  if (t === "chest-in") {
    if (chestEnd) chestEnd();
    hudEl.classList.add("off");
  }
});
// the chest and the star try lead on to their own page; false when the prize stays on the wheel
const target = (p) =>
  p.kind === "chest" ? `${CHEST}st=open${FLAG}` : p.kind === "video" ? videosUrl(p) : p.kind === "startry" ? "index.html?set=star" : "";
export const leads = (p) => !!target(p);
export function lead(p) {
  const to = target(p);
  if (!to) return false;
  motion.fadeOut(document.body, {
    duration: REDUCED ? 0 : 0.28,
    onComplete: () => {
      location.replace(to); // replaces the wheel in the history: back from the deck or the room never returns to a win that has been played
    },
  });
  return true;
}
