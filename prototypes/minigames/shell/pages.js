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
import { D } from "../ds/tokens.js";
import { G, cover } from "./game.js";
import { SECRET } from "./door.js";
import { tgBack } from "../net/tg.js";
import { warmFrame } from "./warm.js";
const $ = (s) => document.querySelector(s),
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
    lastMove = 0,
    settling = false, // the layer has left and the home is waking in steps (see close)
    warmed = false; // the frame's first picture has been painted ahead (shell/warm.js)
  // THE SLIDE IS NOT A GSAP TWEEN. GSAP measures the transform of an element that has no offsetParent (every position:fixed one, this frame
  // among them) by putting it into <html> for a moment, and putting an <iframe> into the document again loads its page anew. So the frame is
  // moved with the Web Animations API: the same time, the same curves (power2 out / in as cubic-béziers), only transform and opacity.
  const EASE = { out: "cubic-bezier(0.215, 0.61, 0.355, 1)", in: "cubic-bezier(0.55, 0.055, 0.675, 0.19)" };
  let anim = null;
  function slide(x0, o0, x1, o1, easing, done) {
    if (anim) {
      // interrupted (opened in the middle of closing, or the other way): it goes on from where it stands, not from a jump
      const cs = getComputedStyle(frame);
      x0 = new DOMMatrixReadOnly(cs.transform).m41;
      o0 = +cs.opacity;
      anim.cancel();
    }
    const a = (anim = frame.animate(
      [
        { transform: `translate3d(${x0}px, 0, 0)`, opacity: o0 },
        { transform: `translate3d(${x1}px, 0, 0)`, opacity: o1 },
      ],
      { duration: D.medium1 * 1000, easing, fill: "both" },
    ));
    a.onfinish = () => {
      if (anim !== a) return;
      anim = null;
      a.cancel(); // the resting look is the stylesheet's own (visible and in place, or hidden again by the caller)
      done();
    };
  }
  // two frames on: what is started from a frame callback lands in the frame after it, not in the same task as the tap or the end of a slide
  const after = (f) => requestAnimationFrame(() => requestAnimationFrame(f));
  const idle = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 50));

  // WHEN IS THE HOME CALM? The pages below (the profile frame, the wheel's layers in its frame, wheel/layers.js asks through this handle) do their
  // heavy building only then: no entrance or return of the game, no slide of this layer, no sheet, no scroll in the last moments, the tab in view.
  $("#scroll").addEventListener("scroll", () => (lastMove = performance.now()), { passive: true });
  // `waking`: the question comes from the game's own way back, which holds G.waking itself (shell/game.js waits for a still home before it rebuilds the wheel)
  const quiet = (waking) =>
    !(G.in && !G.gone) && (waking === true || !G.waking) && !moving && !settling && !isOpen && !document.hidden && !$("#dim.on") && performance.now() - lastMove > 600;
  Object.defineProperty(window, "__lbQuiet", { value: quiet });

  const plain = () => (location.href = SECRET ? "profile.html?secret=1" : "profile.html");

  // the frame sleeps when nobody sees it, once the entrance tweens of its own page (about a second) have played
  function park() {
    if (isOpen || parked || !ready) return;
    parked = true;
    restOf(frame)?.hold("hidden");
    // once: the first picture of the held page is painted and uploaded now, at a calm moment, not on the first frame of the slide
    if (!warmed) {
      warmed = true;
      warmFrame(
        frame,
        () => isOpen || moving,
        () => frame.contentWindow.__lbProfile?.warm?.(),
      );
    }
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
    ready = parked = warmed = false;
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
    frame.addEventListener("load", () => (frame.dataset.loads = String((+frame.dataset.loads || 0) + 1), watch())); // loads > 1 means the page reloaded itself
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
    // never builds anything: the frame was inserted once by build() and is only shown here. A frame that is not whole (still loading, or reloading
    // by itself) takes the plain way instead of being waited for.
    if (!live || !ready || G.in || G.waking || !frame.isConnected || !restOf(frame) || !frame.contentWindow.__lbProfile) return plain();
    isOpen = moving = true;
    settling = false;
    // the page stays held (its clock and loops stand still, its picture is painted) while the layer slides: waking it is work, and the slide
    // has the frame to itself; it wakes in landed()
    clearTimeout(parkT);
    history.pushState({ page: "profile" }, "");
    tgBack(() => history.back()); // Telegram's button is the phone's back (popstate -> close)
    frame.removeAttribute("aria-hidden");
    frame.style.visibility = "visible";
    frame.style.pointerEvents = "auto";
    frame.style.willChange = "transform, opacity";
    slide(SLIDE, 0, 0, 1, EASE.out, landed);
  }
  // The layer is in place. The work comes one step per frame, never all in the landing frame: the home goes to sleep beneath it, then the
  // page wakes, then (at idle) it shows the numbers as they are now. The frame keeps its layer (will-change) while it is open: dropping it
  // here would paint the whole window again.
  function landed() {
    moving = false;
    if (!isOpen) return;
    after(() => {
      if (!isOpen) return;
      G.gone = true; // the home counts as covered, as it does under the game: its loops pause (nap), the stylesheet hides the parts (.app.gone)
      cover(true);
      nap();
      holdUnder(true);
      after(() => {
        if (!isOpen) return;
        unpark();
        idle(() => {
          try {
            if (isOpen) frame.contentWindow.__lbProfile.update();
          } catch {
            /* the page has no handle yet: its numbers are as fresh as its start */
          }
        });
      });
    });
  }
  // CLOSING. The slide-out starts in the tap's own task and the home is shown as it was (.gone off: a class, nothing is drawn again). What
  // wakes comes after the slide, one step per frame: the loops and the wheel's frame, then, at idle, the numbers and the profile's reset.
  function close() {
    if (!isOpen) return;
    isOpen = false;
    moving = settling = true;
    cover(false);
    tgBack(null);
    frame.style.willChange = "transform, opacity";
    slide(0, 1, SLIDE, 0, EASE.in, () => {
      moving = false;
      if (isOpen) return; // opened again meanwhile
      frame.style.willChange = frame.style.visibility = frame.style.pointerEvents = "";
      frame.setAttribute("aria-hidden", "true");
      after(() => {
        if (isOpen) return;
        G.gone = false;
        nap();
        holdUnder(false);
        idle(() => {
          settling = false;
          if (isOpen) return;
          reread(); // the profile may have changed the stars (a top-up): the home shows the server's numbers, in place and only if they differ
          try {
            frame.contentWindow.__lbProfile.reset(); // a top-up sheet left open must not wait there at the next opening
          } catch {
            /* not there */
          }
          parkT = setTimeout(park, 600);
        });
      });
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
