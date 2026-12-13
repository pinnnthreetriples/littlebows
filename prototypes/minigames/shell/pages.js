// THE PROFILE OVER THE HOME. Like the game, the profile is not a page the player travels to: the home stays alive and the profile lies over it.
// Once the home is calm (a few seconds after its first picture) the profile page is built in a hidden full-window frame, finishes its first
// picture there, and is put to sleep (held: its clock and loops stand still, nothing is painted). A tap on the player's button then only shows
// the frame with a short slide, and the home goes to sleep beneath it, the same way it does for the game (G.gone). Closing runs it backwards:
// the home wakes first, the frame slides away and sleeps again. Neither page reloads, so both ways are as fast as a transition can be.
// What stays as it was: the automated checks (webdriver, ?still) and reduced motion never build the frame and take the profile the old way
// (a page of its own); a tap before the frame is ready does the same.
// HISTORY. The profile is one step on top of the home (state { page: "profile" }), the game another (state { game: 1 }, shell/game.js): the
// phone's back, the browser's, Telegram's button (the home owns it; pages in frames never touch it, net/tg.js) and the profile's own arrow
// (it asks the handle below) all end in `popstate`, and only the overlay whose state is no longer the current one closes.
import { D, E } from "../ds/tokens.js";
import { G } from "./game.js";
import { SECRET } from "./door.js";
import { tgBack } from "../net/tg.js";
const gsap = window.gsap,
  $ = (s) => document.querySelector(s),
  SLIDE = 36; // px the layer travels on its way in and out, with the fade

/** The home lends what the layer needs: its sleep (nap), its numbers read again (reread), the switches that keep today's way (STILL, RM). */
export function setupPages({ nap, reread, STILL, RM }) {
  const live = !navigator.webdriver && !STILL && !RM,
    root = document.documentElement,
    restOf = (f) => {
      try {
        return f.contentWindow.__lbRest;
      } catch {
        return null; // not a page of ours, or not there yet
      }
    };
  let frame = null,
    ready = false, // the page in the frame has drawn its first picture
    parked = false, // ... and is held
    isOpen = false,
    moving = false, // the slide in or out is running
    under = false, // the home and its wheel are held beneath the layer
    parkT = 0,
    lastMove = 0;

  // WHEN IS THE HOME CALM? The pages below (the profile frame, the wheel's layers in its frame, wheel/layers.js asks through this handle) do their
  // heavy building only then: no entrance or return of the game, no slide of this layer, no sheet, no scroll in the last moments, the tab in view.
  $("#scroll").addEventListener("scroll", () => (lastMove = performance.now()), { passive: true });
  const quiet = () => !(G.in && !G.gone) && !G.waking && !moving && !isOpen && !document.hidden && !$("#dim.on") && performance.now() - lastMove > 600;
  Object.defineProperty(window, "__lbQuiet", { value: quiet });

  const plain = () => (location.href = SECRET ? "profile.html?secret=1" : "profile.html");

  // the frame sleeps when nobody sees it, once the entrance tweens of its own page (about a second) have played
  function park() {
    if (isOpen || parked || !ready) return;
    parked = true;
    restOf(frame)?.hold("hidden");
  }
  function unpark() {
    clearTimeout(parkT);
    if (!parked) return;
    parked = false;
    restOf(frame)?.release("hidden");
  }
  // the page in the frame says it is ready (class ready on its <html>); a reload of the page (it does that when the numbers it was started with
  // are stale) starts the wait again
  function watch() {
    ready = parked = false;
    clearTimeout(parkT);
    const t0 = performance.now(),
      poll = () => {
        let ok;
        try {
          ok = frame.contentDocument.documentElement.classList.contains("ready");
        } catch {
          return; // not a page of ours: it stays closed to us, and the tap takes the old way
        }
        if (ok) {
          ready = true;
          parkT = setTimeout(park, 1800);
        } else if (performance.now() - t0 < 20000) setTimeout(poll, 150);
      };
    poll();
  }
  function build() {
    if (frame) return;
    if (!quiet()) return void setTimeout(build, 700);
    frame = document.createElement("iframe");
    frame.className = "pf-frame";
    frame.title = "Профиль";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.addEventListener("load", watch);
    // the same query the home was opened with (the secret room), and the mark that says "I lie in the home" (profile.js, profile.html)
    frame.src = `profile.html?${SECRET ? "secret=1&" : ""}in=1`;
    document.body.appendChild(frame);
  }
  if (live) {
    const go = () => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(build, { timeout: 4000 }) : build()), 3500);
    if (root.classList.contains("ready")) go();
    else
      new MutationObserver((_, o) => {
        if (!root.classList.contains("ready")) return;
        o.disconnect();
        go();
      }).observe(root, { attributes: true, attributeFilter: ["class"] });
  }

  // the home and the wheel in its frame stand still while the layer covers them (a hold of their own, apart from the sheets' and the rest's)
  function holdUnder(on) {
    if (on === under) return;
    under = on;
    for (const r of [restOf($("#heroWin iframe")), window.__lbRest]) on ? r?.hold("profile") : r?.release("profile");
  }

  function open() {
    if (isOpen) return;
    if (!live || !ready || G.in || G.waking) return plain();
    isOpen = moving = true;
    unpark();
    history.pushState({ page: "profile" }, "");
    tgBack(() => history.back()); // Telegram's button is the phone's back (popstate -> close)
    frame.removeAttribute("aria-hidden");
    frame.style.visibility = "visible";
    frame.style.pointerEvents = "auto";
    frame.style.willChange = "transform, opacity";
    gsap.fromTo(frame, { x: SLIDE, opacity: 0 }, { x: 0, opacity: 1, duration: D.medium1, ease: E.out, overwrite: true, onComplete: landed });
  }
  // the layer is in place: the home goes to sleep beneath it, the page shows the numbers as they are now
  function landed() {
    moving = false;
    frame.style.willChange = "";
    gsap.set(frame, { clearProps: "transform,opacity" });
    if (!isOpen) return;
    G.gone = true; // the home counts as covered, as it does under the game: its loops pause (nap), the stylesheet hides the parts (.app.gone)
    $(".app").classList.add("gone");
    nap();
    holdUnder(true);
    try {
      frame.contentWindow.__lbProfile.update();
    } catch {
      /* the page has no handle yet: its numbers are as fresh as its start */
    }
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    moving = true;
    // the home wakes first: it is what the layer slides away from
    G.gone = false;
    $(".app").classList.remove("gone");
    holdUnder(false);
    nap();
    tgBack(null);
    try {
      frame.contentWindow.__lbProfile.reset(); // a top-up sheet left open must not wait there at the next opening
    } catch {
      /* not there */
    }
    reread(); // the profile may have changed the stars (a top-up): the home shows the server's numbers, as after the game
    frame.style.willChange = "transform, opacity";
    gsap.to(frame, {
      x: SLIDE,
      opacity: 0,
      duration: D.medium1,
      ease: E.in,
      overwrite: true,
      onComplete: () => {
        moving = false;
        if (isOpen) return; // opened again meanwhile
        frame.style.willChange = frame.style.visibility = frame.style.pointerEvents = "";
        frame.setAttribute("aria-hidden", "true");
        gsap.set(frame, { clearProps: "transform,opacity" });
        parkT = setTimeout(park, 600);
      },
    });
  }
  // the profile's arrow: one step back in the history, which comes back as popstate; if nothing comes (no such step), it closes itself
  function back() {
    if (!isOpen) return;
    if (history.state?.page !== "profile") return close();
    history.back();
    setTimeout(close, 700);
  }
  addEventListener("popstate", () => isOpen && history.state?.page !== "profile" && close());
  Object.defineProperty(window, "__lbPages", { value: { back } });
  return { open };
}
