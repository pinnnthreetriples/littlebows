// THE "NO CONNECTION" SCREEN, one for every page. When what a page must have from the server (its state, the held play of a deck)
// does not come, the page stops here: a full-screen backdrop, the title, one line and the button that asks again. The page goes on by
// itself the moment the answer comes. It is never replaced by demo numbers: the demo is only for ?demo (net/mode.js).
// Built from the design system's own parts: sprite letters (ds/text.js), the lamp button (ds/fx.js), the loading screen's backdrop.
// A page that lies in the home screen's frame does not draw its own: it tells the home page, which draws it over everything.
import { makeText } from "../ds/text.js";
import { layerBtn, pressable } from "../ds/fx.js";
import { TDPR } from "../ds/env.js";
import { OURS } from "./frame.js";

const TITLE = "Нет связи",
  LINE = "Проверьте интернет и попробуйте ещё раз",
  GO = "ПОВТОРИТЬ";
const root = document.documentElement;
const fonts = () => Promise.race([document.fonts?.load("900 40px Unbounded", "ЖыAb1").catch(() => null), new Promise((ok) => setTimeout(ok, 1500))]);

// the frame (the wheel on the home screen) is not a screen of its own: the page that holds it speaks for it
const hero = new URLSearchParams(location.search).has("home") && OURS;

async function build(retry) {
  await fonts();
  const TX = makeText(TDPR);
  const el = document.createElement("div");
  el.className = "netdown";
  el.setAttribute("role", "alert");
  // the loading screen's own backdrop (ds/components/page.css), full screen, above everything
  el.style.cssText =
    "position:fixed;inset:0;z-index:var(--z-flash);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;text-align:center;" +
    "background:radial-gradient(120% 80% at 50% 42%, rgb(var(--pink-2)) 0, rgb(var(--violet-10)) 58%, rgb(var(--violet-13)) 100%)";
  const title = document.createElement("div");
  title.className = "netdown-title";
  title.appendChild(TX.row(TITLE, "gold", { fit: 300 }).el);
  const line = document.createElement("p");
  line.className = "netdown-line";
  line.textContent = LINE;
  line.style.cssText = "margin:0;max-width:280px;color:rgb(var(--text));font:600 15px/1.35 Manrope,sans-serif";
  const btn = document.createElement("button");
  btn.className = "netdown-go cta";
  btn.style.cssText = "position:relative;display:block;width:240px;aspect-ratio:700/261;margin-top:10px;padding:0;border:0;background:none";
  const label = document.createElement("span");
  label.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;z-index:3";
  btn.appendChild(label);
  el.append(title, line, btn);
  document.body.appendChild(el);
  layerBtn(btn);
  label.replaceChildren(TX.row(GO, "btnGreen", { fit: 240 * 0.64 }).el);
  pressable(btn);
  let busy = false;
  btn.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    btn.style.opacity = "0.6";
    await retry();
    busy = false;
    btn.style.opacity = "";
  });
  return el;
}

let screen = null;
const lost = new Set(); // the windows of frames that reported "no connection" while this page was waiting
/** Shows the screen; `retry()` runs when the button is pressed and takes the screen away itself (by `hide`) when it worked. */
function show(retry) {
  if (screen) return;
  screen = build(retry);
  root.classList.add("ready"); // the loading screen's spinner gives way to ours
}
function hide() {
  // a frame of ours that gave up while this page had no answer either starts again now that the answer has come
  for (const w of lost) w.location.reload();
  lost.clear();
  const s = screen;
  screen = null;
  root.classList.remove("ready"); // the page goes on loading behind the loading screen, which melts away when it is ready
  s?.then((el) => el.remove());
}

/** Runs `get` (a call the page cannot live without; it rejects when it fails). When it fails the "no connection" screen stands
 * until the player presses ПОВТОРИТЬ and `get` has worked; resolves with its answer. */
export async function needed(get) {
  try {
    return await get();
  } catch {
    if (hero) {
      parent.postMessage({ type: "net-down" }, location.origin);
      return new Promise(() => {}); // this frame waits; the page above reloads everything
    }
    return new Promise((ok) => {
      const again = async () => {
        try {
          const v = await get();
          hide();
          ok(v);
        } catch {
          /* still no answer: the screen stays */
        }
      };
      show(again);
    });
  }
}
// a frame of ours told us it has no connection: nothing can be shown without it, so we ask again by loading everything again
addEventListener("message", (e) => {
  if (e.origin !== location.origin || e.data?.type !== "net-down") return;
  if (screen)
    lost.add(e.source); // our own screen is up already: the frame is asked again when it goes
  else show(async () => location.reload());
});
