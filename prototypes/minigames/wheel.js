// Arc wheel prototype: every visible thing is rendered art, the code only moves and lights it.
// This file only wires the parts in wheel/ together: buttons, the frame loop, the demo buttons and the URL states.
import { gsap, Q } from "./ds/env.js";
import { ready } from "./ds/ready.js";
import "./ds/webp.js"; // a WebP picture that fails to show is asked for again as its PNG
import { late } from "./wheel/art.js";
import { sfx, pressable } from "./ds/fx.js";
import { CX, CY0, PRIZES, REAL, randomPrize } from "./wheel/config.js";
import { S, V, btn, go, sparks, win } from "./wheel/state.js";
import { setBtn, setupBar } from "./wheel/bar.js";
import { spin } from "./wheel/spin.js";
import { hud, prizeRes } from "./wheel/wallet.js";
import { reopenDeck, DEMO } from "./net/live.js";
import { dev } from "./net/mode.js";
import { chestDrop, opener, lead } from "./wheel/chest.js";
import { setupTapHint, setupSwipe, loadHands } from "./wheel/hints.js";
import { setupInput } from "./wheel/input.js";
import { control } from "./wheel/guard.js";
import { tick } from "./wheel/tick.js";
import { tgAwake } from "./net/tg.js";
import { restBusy, sleepFor, wakeFor } from "./ds/rest.js";
import "./wheel/night.js";
import "./ds/meter.js"; // the hidden frame meter (off unless asked for)

setupInput();
setBtn("КРУТИТЬ", "idle");
// in the home's frame the hint's word (needed only during a spin) is built when the main thread is idle, not in the first frames
if (document.documentElement.classList.contains("home") && !navigator.webdriver && window.requestIdleCallback) requestIdleCallback(setupTapHint, { timeout: 1500 });
else setupTapHint();
setupBar();
control(btn, () => spin(randomPrize()));
// THE START BUTTON lives in the middle of the wheel: a green glass dome with its own word, light sweep and breathing.
// The long bar below is no longer the start: it comes up only for the spin, as the tap-to-boost meter.
hud();
pressable(go, { weight: "medium" });
setupSwipe();
control(go, () => {
  if (go.classList.contains("out")) return;
  sparks(CX, CY0, 10, 0.7);
  spin(randomPrize());
});
gsap.ticker.add(tick);
// the app sent to the background: the clock stops
tgAwake(
  () => sleepFor("away"),
  () => wakeFor("away"),
);
// not at rest while the wheel spins, lands or returns, the win window is up, or a sheet lies over it (the chest page in its frame says its own)
restBusy(() => S.spinning || S.mode !== "idle" || S.phase !== "" || win.open() || !!document.querySelector("#almost, #nokeys"));
// the first picture is up: now the win window's pictures and the hand of the hints come
// Inside the home screen the win window never opens, so its pictures (rays, 1000px winrays) wait until the game opens (html loses `home`
// without a reload) and then come a little after the entrance. Nothing is lost: land.js and the demo ask late() themselves and wait for it.
const afterHome = (fn) => {
  const root = document.documentElement;
  if (!root.classList.contains("home")) return fn();
  const watch = new MutationObserver(() => {
    if (root.classList.contains("home")) return;
    watch.disconnect();
    setTimeout(fn, 2000);
  });
  watch.observe(root, { attributes: true, attributeFilter: ["class"] });
};
ready().then(() => {
  afterHome(late);
  loadHands();
});
// a deck of videos the player left in the middle (the page was closed) opens again
if (REAL && !Q.has("home")) reopenDeck("funnel/chest.html?kind=normal&from=shop&secret=1&st=open");

// the win window of sector i on its own, without a spin (the demo's buttons under the stage, ?show=)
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
// the demo's row of buttons under the stage: it is built only in the demo (?demo), a signed-in player never has it
if (DEMO) {
  const row = document.createElement("div");
  row.className = "demo";
  row.append("Экран выигрыша: ");
  for (const [i, name] of [
    [0, "1 видео"],
    [4, "5 видео"],
    [7, "10 видео"],
    [1, "попытки"],
    [2, "скидка"],
    [3, "пусто"],
  ]) {
    const b = document.createElement("button");
    b.textContent = name;
    b.addEventListener("click", () => demo(i));
    row.append(b);
  }
  document.body.append(row);
}
// the demo's direct states: ?show=<sector> opens its win screen, ?to=<sector> spins to it
if (dev("show")) setTimeout(() => demo(+Q.get("show")), 900);
if (dev("to")) setTimeout(() => spin(+Q.get("to")), 1200);
// the home screen that holds this wheel in its frame asks for what its entrance animates: the state, the view and the sparks
addEventListener("wheel-handle", (e) => e.detail.give({ S, V, CY0, sparks }));
// exists only under browser automation, for the frame-comparison tool (_tools/visual); never for players, nothing in the game reads it
if (navigator.webdriver) window.lbTest = { S, V, CY0, sparks };
