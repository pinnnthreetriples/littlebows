// only the "a key is needed" sheet, on a clear page: the secret room and the home screen show it over themselves in a frame.
// ?home: opened from the home screen, where the wheel is one tap away, so the button only closes the sheet.
import { $, Q, sheet } from "./kit.js";
import { OURS } from "../net/frame.js";
import { keyHTML } from "../room/door.js";
const HOME = Q.has("home"),
  el = sheet({
    title: "НУЖЕН КЛЮЧ",
    tn: "epic",
    cta: HOME ? "ПОНЯТНО" : "К КОЛЕСУ",
    violet: HOME,
    html:
      `<div class="nokey" data-in><i class="halo"></i><span class="dkey">${keyHTML("../art/")}</span><i class="gt g1"></i><i class="gt g2"></i></div>` +
      '<p class="sub" data-in>Ключ открывает секретную комнату.<br><b>Продай видео</b> из колоды — за каждое получишь <b>ключ</b>.</p>',
  });
// made ahead (?hold): the sheet is built and waits unseen until the page that holds it says «nokeys-show»; on its own it shows at once
if (OURS && Q.has("hold")) {
  addEventListener("message", (e) => e.origin === location.origin && e.data === "nokeys-show" && el.show());
  parent.postMessage({ type: "nokeys-loaded" }, location.origin);
} else el.show();
let exit = false;
if (!HOME)
  $(".cta", el).addEventListener("click", () => {
    exit = true;
  });
const dim = document.querySelector(".dim");
new MutationObserver(() => {
  if (!dim.classList.contains("on")) setTimeout(() => parent.postMessage(exit ? "nokeys-exit" : "nokeys-closed", location.origin), 320);
}).observe(dim, { attributes: true, attributeFilter: ["class"] });
