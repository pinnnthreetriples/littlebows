// The game stands upright only (owner 2026-12-25). Telegram is asked to hold the screen (lockOrientation, 8.0): it holds the way the
// device is at the call, so it is asked while the device stands and let go while it lies, or a tablet opened on its side would stay so.
// An older Telegram holds nothing, and any of them may open the game on its side: then this screen covers everything, takes every
// touch and asks to turn the device; the game under it keeps the upright shape it has (core/viewport.ts). Only for a finger: a wide
// window on a computer is no device on its side. Written into index.html (tools/boot-page.ts), so it is there from the first moment;
// window.lbTurn() is called once more when Telegram's own script has come (index.html). Plain old JavaScript, as loader.js, whose
// `tongue` tells the language.
function standUp(root, say) {
  var finger = matchMedia("(pointer: coarse)"), turns = screen.orientation, held = null;
  root.querySelector("p").textContent = say;
  function check() {
    var wide = innerWidth > innerHeight;
    // the keyboard or a split screen makes the window of a standing phone wide too: the device itself knows how it is
    var lies = turns && turns.type ? turns.type.indexOf("landscape") === 0 : wide;
    root.hidden = !(finger.matches && lies && wide);
    var tg = window.Telegram && window.Telegram.WebApp;
    if (!tg || !finger.matches || held === !lies || !tg.isVersionAtLeast("8.0")) return;
    held = !lies;
    try { if (held) tg.lockOrientation(); else tg.unlockOrientation(); } catch (e) { /* the screen above does without it */ }
  }
  addEventListener("resize", check);
  // (some phones name the new way only after the window has its new size)
  if (turns && turns.addEventListener) turns.addEventListener("change", check);
  check();
  window.lbTurn = check;
}
