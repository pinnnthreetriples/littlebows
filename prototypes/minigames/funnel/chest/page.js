// The chest page itself: what the URL asks for, the page every scene lies on (backdrop, top bar, ribbon, the chest),
// and the few helpers and layers all scenes share.
import { D, E } from "../../ds/tokens.js";
import { LIVE } from "../../ds/env.js";
import { gsap, $, Q, backdrop, topbar, ribbon, rig } from "../kit.js";
import { why } from "../sheets.js";
import { pic } from "../../ds/webp.js";
import { lastPlay, DEMO } from "../../net/live.js";

/** The pictures, as the page (funnel/chest.html) sees them. */
export const A = "../art/";
/** The page lies inside the wheel's iframe. */
export { OURS as FRAMED } from "../../net/frame.js";
// opening in the win window: the page under the scene stays invisible until the cards are dealt, so it is not painted and its dust does not fly
document.documentElement.classList.add("cine");
/** The welcome chest (one video only may be taken), or an ordinary one (?kind=normal). */
export const WEL = Q.get("kind") !== "normal";
export const HOMEW = Q.get("from") === "shop" ? "../index.html" : "../index.html?set=reg";
/** On the real server the videos are the held play's cards (their ids and names), as the server keeps them; null only in the demo. */
export const HELD = await lastPlay(true).then((p) => (p?.held && p.cards?.length ? p : null));
// a real deck has a held play behind it: with none (it was decided already) there is nothing to open, and the page does not invent cards
if (!DEMO && !HELD) {
  location.replace(HOMEW);
  await new Promise(() => {});
}
/** What became of each video: l locked (undecided), g taken, s sold. ?v=lll (on the real server: one per card of the held play) */
export const st = HELD ? HELD.cards.map(() => "l") : (Q.get("v") || (WEL ? "ll" : "lll")).split("");
export const N = st.length;

export const app = $("#app");
backdrop(app, 0);
export const top = topbar(app, { stars: +(Q.get("bal") || 0), tries: +(Q.get("tr") || 0), stt: true, back: HOMEW });
app.appendChild(ribbon(WEL ? "ПЕРВЫЙ СУНДУК" : "ТВОЙ СУНДУК", "", 0.62));
export const chd = document.createElement("div");
chd.className = "chd";
chd.innerHTML = '<i class="halo"></i>';
app.appendChild(chd);
// THE WHOLE SCREEN IS DRAWN FOR 390 WIDE and scaled to the phone
export let Z = 1;
const fitPage = () => {
  Z = Math.min(1.2, innerWidth / 390, innerHeight / 748);
  app.style.zoom = Z.toFixed(3);
  app.style.height = `${innerHeight / Z}px`;
  app.style.width = `${Math.min(430, innerWidth / Z)}px`;
};
fitPage();
addEventListener("resize", fitPage); // the window of Telegram on a computer can be dragged to any size
app.style.maxWidth = "none";
app.classList.add("v2");
chd.classList.add("sm");
chd.style.height = "116px";
chd.appendChild(rig("chest", 138, "open"));

export const mk = (c, h = "") => {
  const e = document.createElement("div");
  e.className = c;
  e.innerHTML = h;
  return e;
};
/** The row of buttons under the cards: the stage keeps it in the page, the spread moves it into its own layer. */
export const acts = mk("acts3");
/** The layer for sparks and the flying ticket: over the page and not scaled with it. */
export const fxl = mk("fxl");
document.body.appendChild(fxl);
// the "why tries" sheet is made when the player asks for it (it holds a dozen prize pictures that no other screen of this page needs)
let why1 = null;
export const whySheet = { show: () => (why1 ??= why()).show() };
// ...but it is made ahead, at an idle moment a few seconds in, so that the tap only starts the slide (building it is a dozen pictures and
// canvases, decoding them is more). Not for captures (they would find an extra hidden dialog) and not when the player was quicker.
if (LIVE && !navigator.webdriver)
  setTimeout(() => (window.requestIdleCallback ? requestIdleCallback : setTimeout)(() => (why1 ??= why()), { timeout: 3000 }), 4000);

/** A motion the player asked not to see (reduced motion, ?still) stands at its end at once, without its sounds. */
export const settle = (t) => (LIVE ? t : t.progress(1, true));

// sparks thrown from a point of the screen (the layer lies over the page and is not scaled with it)
export function spray(n, what, at, pw = 1) {
  if (!LIVE) return;
  for (let k = 0; k < n; k++) {
    const i = document.createElement("img");
    i.src = pic(A, what);
    i.style.width = `${14 + Math.random() * 16}px`;
    fxl.appendChild(i);
    const an = Math.random() * 6.283,
      v0 = (70 + Math.random() * 150) * pw,
      t = 0.7 + Math.random() * 0.5;
    gsap
      .timeline({ onComplete: () => i.remove() })
      .fromTo(
        i,
        { x: at.x - 10, y: at.y - 10, scale: 0.2, rotation: 0 },
        {
          x: at.x - 10 + Math.cos(an) * v0,
          y: at.y - 10 + Math.sin(an) * v0 + 40,
          scale: 1,
          rotation: (Math.random() - 0.5) * 540,
          duration: t,
          ease: E.out,
        },
      )
      .to(i, { opacity: 0, duration: D.medium2 }, t - 0.25);
  }
}
