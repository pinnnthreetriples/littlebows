// Arc wheel prototype: every visible thing is rendered art, the code only moves and lights it.
// This file only wires the parts in wheel/ together: buttons, the frame loop, the demo buttons and the URL states.
import { gsap, Q } from "./ds/env.js";
import { ready } from "./ds/ready.js";
import { late } from "./wheel/art.js";
import { sfx, pressable } from "./ds/fx.js";
import { CX, CY0, PRIZES, REAL, randomPrize } from "./wheel/config.js";
import { S, V, btn, go, sparks, win } from "./wheel/state.js";
import { setBtn, setupBar } from "./wheel/bar.js";
import { tap } from "./wheel/turbo.js";
import { spin } from "./wheel/spin.js";
import { hud, prizeRes } from "./wheel/wallet.js";
import { reopenDeck } from "./net/live.js";
import { chestDrop, opener, lead } from "./wheel/chest.js";
import { setupTapHint, setupSwipe, loadHands } from "./wheel/hints.js";
import { setupInput } from "./wheel/input.js";
import { tick } from "./wheel/tick.js";
import "./wheel/night.js";

setupInput();
setBtn("КРУТИТЬ", "idle");
setupTapHint();
setupBar();
btn.addEventListener("click", () => spin(randomPrize()));
// THE START BUTTON lives in the middle of the wheel: a green glass dome with its own word, light sweep and breathing.
// The long bar below is no longer the start: it comes up only for the spin, as the tap-to-boost meter.
hud();
pressable(go, { weight: "medium" });
setupSwipe();
go.addEventListener("click", () => {
  if (go.classList.contains("out")) return;
  sparks(CX, CY0, 10, 0.7);
  spin(randomPrize());
});
gsap.ticker.add(tick);
// the first picture is up: now the win window's pictures and the hand of the hints come
ready().then(() => {
  late();
  loadHands();
});
// a deck of videos the player left in the middle (the page was closed) opens again
if (REAL && !Q.has("home")) reopenDeck("funnel/chest.html?kind=normal&from=shop&secret=1&st=open");

// the win window of sector i on its own, without a spin (demo buttons under the stage, ?show=)
const demo = (i) => {
  sfx.unlock();
  late().then(() =>
    win.show(
      prizeRes(PRIZES[i]),
      { x: CX, y: 330, s: 0.72 },
      (act) => {
        chestDrop();
        if (!lead(PRIZES[i]) && act) spin(randomPrize());
      },
      opener(PRIZES[i]),
    ),
  );
};
document.querySelectorAll("[data-demo]").forEach((b) => b.addEventListener("click", () => demo(+b.dataset.demo)));
// direct states for the contents page: ?show=<sector> opens its win screen, ?to=<sector> spins to it
if (Q.has("show")) setTimeout(() => demo(+Q.get("show")), 900);
if (Q.has("to")) setTimeout(() => spin(+Q.get("to")), 1200);
// the one handle for tests, the sound demo and the home page that embeds the wheel and drives its entrance: the state,
// the view, the home position, sparks, and the ways to start a spin, a tap and a win window
window.lbTest = { S, V, CY0, sparks, spin, tap, demo };
