// only the "almost enough" sheet, on a clear page: our home screen shows it over itself in a frame and takes it away when it closes
import { Q } from "./kit.js";
import { dev } from "../net/mode.js";
import { almost } from "./sheets.js";
almost({ have: Q.has("have") ? +Q.get("have") : undefined, order: dev("ord") ? Q.get("ord") : "video" }).show();
const dim = document.querySelector(".dim");
new MutationObserver(() => {
  if (!dim.classList.contains("on")) setTimeout(() => parent.postMessage("almost-closed", location.origin), 320);
}).observe(dim, { attributes: true, attributeFilter: ["class"] });
