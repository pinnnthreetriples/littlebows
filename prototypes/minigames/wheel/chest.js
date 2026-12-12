// Hand-off to the chest page and onward: the chest iframe that opens right in the win window, and the screens the chest
// and the star try lead to.
import { REDUCED } from "../ds/env.js";
import { motion } from "../ds/motion.js";
import { ROOT, COVER, win } from "./state.js";
import { WAL, hudEl } from "./wallet.js";
import { NIGHT } from "./config.js";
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
// the win window's opener for prize p: null when its prize has no chest scene
export function opener(p) {
  const u = chestUrl(p);
  if (!u || REDUCED) return null;
  chestDrop();
  chestReady = false;
  chestGo = null;
  chestFr = document.createElement("iframe");
  chestFr.id = "chestfr";
  chestFr.src = u;
  document.body.appendChild(chestFr);
  return (o) => {
    chestEnd = o.end;
    const go = () => {
      chestFr.classList.add("on");
      chestFr.contentWindow.postMessage({ type: "chest-go", x: o.x, y: o.y }, "*");
      o.swallow(0.34);
    };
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
  if (t === "chest-cover") {
    COVER.chest = true;
    win.cover(true);
    ROOT.add("chest");
  }
  if (t === "chest-in") {
    if (chestEnd) chestEnd();
    hudEl.classList.add("off");
    const mb = document.querySelector('[title="Выбор музыки"]');
    if (mb) (mb.parentElement && mb.parentElement !== document.body ? mb.parentElement : mb).style.visibility = "hidden";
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
      location.href = to;
    },
  });
  return true;
}
