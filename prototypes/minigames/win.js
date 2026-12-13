// Win screen of the prototype: rendered art + choreography. Texts are plain DOM (the app will pass them through T()).
// This file wires the parts in win/: the words (content), the DOM (markup), the canvas show (light), the ribbon, the
// prize's show by rarity (reveal), the words' entrance (entrance, count), the discount variant and the way out (close).
import { gsap } from "./ds/env.js";
import { makeText } from "./ds/text.js";
import { GRADE } from "./ds/shows.js";
import { makeState } from "./win/state.js";
import { content } from "./win/content.js";
import { makeLight } from "./win/light.js";
import { makeRibbon, ribbonArt } from "./ds/ribbon.js";
import { build, buttons } from "./win/markup.js";
import { value } from "./win/count.js";
import { discount, timer } from "./win/discount.js";
import { reveal } from "./win/reveal.js";
import { entrance } from "./win/entrance.js";
import { wireClose } from "./win/close.js";
import { pic } from "./ds/webp.js";

// The window's own pictures (the ribbon cloth of every tone, the glints, the badge) are decoded at an idle moment a few seconds after the
// page is up. Without it the first window of a session decodes them while it opens: the ribbon stands empty for a few frames and the entrance
// stutters once. Only the decoding is moved; the window is built and played exactly as before. The images are kept so the decoded copies live.
const KEEP = [];
function warmPictures() {
  if (navigator.webdriver) return;
  const names = new Set(["fx_star", "ui_check", "sw_flame", "sw_btn", "sw_case", "sw_hand"]);
  for (const t of ["", "common", "rare", "epic", "empty"]) for (const n of ribbonArt(t)) names.add(n);
  setTimeout(() => {
    for (const n of names) {
      const im = new Image();
      im.src = pic("art/", n);
      im.decode().catch(() => 0);
      KEEP.push(im);
    }
  }, 3000);
}

export function makeWin(stage, art, DPR, REDUCED, TDPR = DPR) {
  warmPictures();
  const w = makeState(stage, art, DPR, REDUCED, makeText(TDPR));
  const light = makeLight(w);
  let ribbon = null; // the ds ribbon of the window that is open

  let accMs = 0; // on 120 Hz screens the window is painted 60 times a second: half the work, same look
  function frame(time, deltaMs) {
    accMs += deltaMs;
    if (accMs < 15.5) return;
    const dt = Math.min(0.05, accMs / 1000);
    accMs = 0;
    w.t += dt;
    if (w.hidden) return;
    ribbon?.draw(dt);
    light.draw(dt);
  }
  const remove = () => {
    gsap.ticker.remove(frame);
    w.el.remove();
    w.el = null;
  };

  function show(res, from, onClose, opener, onLeave) {
    const c = content(res);
    if (res.again && c.acts[0][1] === "КРУТИТЬ ЕЩЁ") {
      c.acts = [["b1", `ЕЩЁ ЗА ${res.again.cost}`]];
      c.star = true;
    }
    if (res.last && c.acts[0][1] === "КРУТИТЬ ЕЩЁ") c.acts = [["b1", "ДАЛЬШЕ"]];
    const won = res.kind !== "empty",
      tier = won ? res.rarity : -1;
    // the scene: what this one window is made of; the parts add to it as they build it
    const s = {
      res,
      c,
      from,
      won,
      tier,
      G: GRADE[Math.max(0, tier)],
      q: (sel) => w.el.querySelector(sel),
      all: (sel) => w.el.querySelectorAll(sel),
    };
    light.reset(res, c.tone, from);
    build(w, s);
    gsap.ticker.add(frame);
    ribbon = makeRibbon(s.q(".rib canvas"), { DPR, tone: c.tone === "legend" ? "" : c.tone, base: "art/", still: REDUCED });
    ribbon.ride(s.title);
    value(w, s);
    s.playPrice = c.qty ? discount(w, s) : null;
    buttons(w, s);
    if (s.q("#wtm")) timer(w, s);
    reveal(w, s, light.burst);
    if (!REDUCED) entrance(w, s, ribbon.RB);
    wireClose(w, s, onClose, opener, remove, onLeave);
  }
  // does the window's dark cover the whole stage right now (fully faded in, the window itself not fading)?
  const covers = () =>
    !!w.el && !w.el.classList.contains("out") && gsap.getProperty(w.el, "opacity") === 1 && gsap.getProperty(w.el.firstChild, "opacity") === 1;
  return {
    show,
    covers,
    open: () => !!w.el,
    cover: (v) => {
      w.hidden = v;
    },
  };
}
