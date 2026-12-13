// THE GAME ON THE HOME SCREEN: the way in (the wheel in the frame flies out to fill the window) and the way back (the home wakes and the
// frame gets a fresh wheel page). The flags are shared with the home page, which reads them (the sleeping loops, the layout).
import { D, E } from "../ds/tokens.js";
import { refreshState, onFresh, tries, ON, free as freeTry } from "../net/live.js";
import { SECRET } from "./door.js";
import { tgBack } from "../net/tg.js";
const gsap = window.gsap,
  $ = (s) => document.querySelector(s);

/** The home counts as covered (under the game or the profile): `.gone` (the loops stand still, nothing can be tapped) and the parts around the hero are
 * `inert` (no focus either). Nothing is hidden: its painted layers stay, so uncovering it draws nothing again. */
export function cover(on) {
  const app = $(".app");
  app.classList.toggle("gone", on);
  for (const el of app.children) if (!el.classList.contains("hero")) el.inert = on;
}

/** in: the game is open over the home; gone: its entrance is over and the home beneath is hidden; waking: the frame's wheel is being built anew. */
export const G = { in: false, gone: false, waking: false };

/** The home lends what the game needs: its numbers (S, state), its layout (fit), its sleep (nap), the frame and its crop. */
export function setupGame({ S, state, fit, nap, syncHold, frame, heroWin, frameSrc, CROP, RM }) {
  // The wheel page in the frame leaves its baked layers here (as ImageBitmaps, which outlive the page that made them), so the page that replaces it
  // after a game starts with them and neither paints parts nor bakes again (wheel/layers.js).
  Object.defineProperty(window, "__lbBakes", { value: {} });
  let touching = false; // a finger on the home: the wheel page is not rebuilt under it
  for (const [t, on] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false]]) addEventListener(t, () => (touching = on), { capture: true, passive: true });
  // in the game the same wheel page fills the whole window, whatever the layout around it does. `g` is the geometry the caller read before it
  // wrote anything ({ left, top, width, cw, ih }): then nothing is read here, which would force a layout in the middle of the tap.
  function place(g) {
    const wr = g || heroWin.getBoundingClientRect(),
      kk = wr.width / 390;
    frame.style.width = `${(g ? g.cw : document.documentElement.clientWidth) / kk}px`;
    frame.style.height = `${(g ? g.ih : innerHeight) / kk}px`;
    frame.style.transform = `translate(${-wr.left / kk}px, ${-wr.top / kk}px)`;
    return wr;
  }
  // The wheel in the frame hands over what the entrance needs (its state, its view, its sparks) when it is asked: a request that
  // carries a `give` function, answered at once by the page in the frame (wheel.js). null while the frame has not started yet.
  function wheelHandle(w) {
    let got = null;
    w.dispatchEvent(new CustomEvent("wheel-handle", { detail: { give: (h) => (got = h) } }));
    return got;
  }
  // ENTERING THE GAME. Nothing reloads: the wheel on the home screen IS the game's wheel. It dips under the finger, then flies to
  // its place in the game with one free whirl while everything else leaves in its own way and the game's stage builds up around it.
  let enter = null; // the entrance timeline while it runs
  // THE STAND-IN. The wheel page is rebuilt on the way back and the hero would stay empty until it is ready. So when the game opens (the wheel
  // is still in its home look) the wheel's canvas is copied into a canvas of the hero's size; on the way back it stands in the hero until the new
  // page is ready, then it is let go with a short fade. It is the canvas part only (the haze and the badge are the page's and the home's own).
  let stand = null;
  function snapshot(d) {
    stand = null;
    try {
      const cv = d.getElementById("wheel"),
        hr = heroWin.getBoundingClientRect(),
        r = cv.getBoundingClientRect(),
        k = hr.width / heroWin.offsetWidth || 1,
        c = document.createElement("canvas");
      c.width = cv.width;
      c.height = cv.height;
      c.getContext("2d").drawImage(cv, 0, 0);
      c.style.cssText = `position:absolute;pointer-events:none;left:${(r.left - hr.left) / k}px;top:${(r.top - hr.top) / k}px;width:${r.width / k}px;height:${r.height / k}px`;
      stand = c;
    } catch {
      stand = null; // not a page of ours: the hero stays empty meanwhile, as it did
    }
  }
  function openWheel() {
    if (G.in || G.waking) return;
    const d = frame.contentDocument,
      w = frame.contentWindow,
      wrap = d && d.getElementById("wrap"),
      WT = RM || !wrap ? null : wheelHandle(w),
      WS = WT && WT.S;
    if (!WS) {
      location.href = SECRET ? "../index.html?secret=1" : "../index.html";
      return;
    }
    // ALL THE READING FIRST. Every geometry the entrance needs is read here, while the layout is clean, before the first write: a read after
    // a write makes the browser lay both pages out in the middle of the tap (that was 100+ ms on a slow phone). The hero's rect is taken as
    // it is scrolled now and moved to where it will stand at scroll 0; if the hero is still shrunk by the press (a transition), it is read
    // again after the classes below, as before.
    const sc = $("#scroll"),
      st = sc.scrollTop,
      root = d.documentElement,
      app = $(".app"),
      r0 = heroWin.getBoundingClientRect(),
      flat = ["none", "1"].includes(getComputedStyle(heroWin.closest(".hero")).scale),
      g0 = { left: r0.left, top: r0.top + st, width: r0.width, cw: document.documentElement.clientWidth, ih: innerHeight },
      k0 = r0.width / 390,
      CYW = WT.CY0,
      KW0 = WT.V.K0,
      old = { x: r0.left + 195 * k0, y: r0.top + st + (CYW - CROP.y) * k0 };
    snapshot(d);
    if (st) sc.scrollTop = 0;
    G.in = true;
    syncHold(); // the frame is the game now: nothing may hold it
    history.pushState({ game: 1 }, "");
    tgBack(() => history.back()); // Telegram's own back button leaves the game the way the phone's back does (popstate -> closeWheel)
    document.documentElement.classList.add("ingame");
    app.classList.add("ingame");
    const wr = place(flat ? g0 : null);
    root.classList.add("enter");
    root.classList.remove("home");
    // the resize handler of the wheel page reads its layout itself: that is the one flush of the whole tap
    w.dispatchEvent(new Event("resize"));
    // where the wheel stood a moment ago, in the units of the game's own stage: it starts there and is let go
    const sr = d.getElementById("stage").getBoundingClientRect(),
      s1 = sr.width / 390,
      kk = wr.width / 390;
    const P = {
      x: (old.x / kk - (sr.left + 195 * s1)) / s1,
      y: (old.y / kk - (sr.top + CYW * s1)) / s1,
      q: ((k0 / (s1 * kk)) * KW0) / WT.V.K0,
      dip: 1,
      turn: 0,
    }; // the wheel may be drawn larger in a wide window: it starts at the size it had on the home screen
    const put = () => {
      const q = P.q * P.dip;
      wrap.style.translate = `${P.x.toFixed(2)}px ${(P.y + (CYW - 300) * (1 - q)).toFixed(2)}px`;
      wrap.style.scale = q.toFixed(4);
    };
    put();
    const th0 = WS.theta,
      q = (sel) => d.querySelector(sel),
      A = [],
      fade = (el, kf, o) => el && A.push(el.animate(kf, { fill: "backwards", ...o }));
    const tl = (enter = gsap.timeline({
      onComplete: () => {
        enter = null;
        wrap.style.translate = wrap.style.scale = "";
        root.classList.remove("enter");
        cover(true);
        G.gone = true;
        nap();
        frame.removeAttribute("aria-hidden");
        frame.removeAttribute("tabindex");
        frame.style.pointerEvents = "auto";
        // the focus moves into the wheel page when the main thread is free, not inside the landing frame (it forces a layout of both pages)
        (window.requestIdleCallback || setTimeout)(() => G.in && frame.focus({ preventScroll: true }));
      },
    }));
    // the wheel: a dip under the finger, the flight with a soft landing, one whirl that dies out as it settles
    tl.to(P, { dip: 0.93, duration: D.short3, ease: E.out, onUpdate: put }, 0)
      .to(P, { dip: 1, duration: D.xlong1, ease: E.popStrong, onUpdate: put }, 0.11)
      .to(P, { x: 0, y: 0, duration: D.xlong3, ease: E.outStrong, onUpdate: put }, 0.11)
      .to(P, { q: 1, duration: D.xlong3, ease: E.outStrong }, 0.11)
      .to(
        P,
        {
          turn: 1,
          duration: D.loop1,
          ease: E.outStrong,
          onUpdate: () => {
            WS.theta = th0 + P.turn * Math.PI * 2;
          },
        },
        0.08,
      )
      .to(WS, { ped: 1, duration: D.long4, ease: E.pop }, 0.5)
      // landing: a flash of light behind the hub and sparks struck off the rim all round
      .call(
        () => {
          WS.fx = 195;
          WS.fy = CYW;
          for (let k = 0; k < 10; k++) {
            const an = k * 0.628 + 0.3;
            WT.sparks(195 + 437 * WT.V.K0 * Math.cos(an), CYW + 437 * WT.V.K0 * Math.sin(an), 2, 0.45);
          }
        },
        null,
        0.56,
      )
      .fromTo(WS, { flash: 0.6 }, { flash: 0, duration: D.long3, ease: E.out }, 0.56);
    // the home screen leaves, every part in its own way
    tl.to(".comp .fb", { x: 190, y: 90, rotation: 70, scale: 0.5, opacity: 0, duration: D.long1, ease: E.windup }, 0)
      .to(".comp .rib", { y: -210, opacity: 0, duration: D.long1, ease: E.windup }, 0.02)
      .to(".top", { y: -110, opacity: 0, duration: D.medium3, ease: E.in }, 0)
      .to(".tick", { y: -150, opacity: 0, duration: D.medium3, ease: E.in }, 0.07)
      .to(".offer", { y: 320, opacity: 0, duration: D.long1, ease: E.windup }, 0.04)
      .to(".game", { y: 340, rotation: (i) => (i ? 7 : -7), opacity: 0, duration: D.long1, ease: E.windup, stagger: 0.07 }, 0.08);
    // the game's own stage builds up inside: light behind the wheel opens, the button springs up from below
    fade(
      q(".burst"),
      [
        { opacity: 0, scale: 0.45 },
        { opacity: 1, scale: 1 },
      ],
      { duration: D.xlong2 * 1000, delay: 220, easing: "cubic-bezier(.2, .9, .3, 1)" },
    );
    // the start button in the middle of the wheel comes last, softly, when everything else has settled
    fade(
      q(".go"),
      [
        { opacity: 0, scale: ".5" },
        { opacity: 1, scale: "1.1", offset: 0.65 },
        { opacity: 1, scale: "1" },
      ],
      { duration: D.xlong1 * 1000, delay: 950, easing: "cubic-bezier(.3, .7, .3, 1)" },
    );
    for (const el of d.querySelectorAll("body > div:not(.screen)"))
      fade(el, [{ opacity: 0 }, { opacity: 1 }], { duration: D.long1 * 1000, delay: 900 });
  }

  // THE WAY BACK. The game is one history step on top of the home: the phone's back, the browser's and the game's own button all land here.
  // The home page never left, it only slept: it wakes, the parts that flew away stand where they stood, the numbers are read again, and only
  // the wheel page in the frame is made anew (it was the game's and has the game's state), shown when it has drawn its first frame.
  function closeWheel() {
    if (!G.in) return;
    enter?.kill();
    enter = null;
    G.in = G.gone = false;
    tgBack(null);
    document.documentElement.classList.remove("ingame");
    $(".app").classList.remove("ingame");
    cover(false);
    // only what the entrance tweened is cleared (not "all": that would wipe the badge's inline filter, and state() would have to build the badge anew)
    gsap.set([".comp .fb", ".comp .rib", ".top", ".tick", ".offer", ".game"], { clearProps: "transform,opacity" });
    // the frame as the page had it at the start
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("tabindex", "-1");
    frame.blur();
    frame.style.pointerEvents = frame.style.width = frame.style.height = "";
    frame.style.transform = `translateY(${-CROP.y}px)`;
    frame.style.opacity = "0";
    if (stand) heroWin.appendChild(stand);
    fit();
    nap();
    $("#scroll").scrollTop = 0;
    // a new wheel page replaces the old one in the same history slot; the frame stays hidden until it says it is ready (class ready), then fades in.
    // The page is built a moment AFTER the home has woken (two frames and a short pause) and once the home stands still (no finger, no scroll, no
    // sheet; at most 2.5 s), not in the same breath: the home's own first frames on the way back, and the numbers' refresh below, have the main
    // thread to themselves. The page does not bake its big layers again: it takes the first page's (wheel/layers.js, a handoff through the home).
    G.waking = true;
    try {
      frame.contentWindow.__lbRest.hold("closing"); // the old page (hidden, it is about to be replaced) stops painting meanwhile
    } catch {
      /* not a page of ours */
    }
    let shown = false;
    const show = () => {
        if (shown) return;
        shown = true;
        G.waking = false;
        syncHold(); // the home is back: a sheet or a scroll position that hides the wheel holds it again
        // Web Animations, not GSAP: GSAP may lift a position:fixed or zero-sized element out of the page to measure it, which reloads an iframe
        const a = frame.animate([{ opacity: 0 }, { opacity: 1 }], { duration: D.medium4 * 1000, easing: "cubic-bezier(0.215, 0.61, 0.355, 1)", fill: "both" });
        a.onfinish = () => {
          frame.style.opacity = "";
          a.cancel();
          const gone = stand;
          stand = null;
          // the frame is whole beneath it now: the stand-in melts away
          gone?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: D.short4 * 1000, fill: "forwards" }).addEventListener("finish", () => gone.remove());
        };
      },
      poll = (t0) => {
        let ok;
        try {
          ok = frame.contentDocument.documentElement.classList.contains("ready");
        } catch (e) {
          ok = true;
        }
        if (ok || performance.now() - t0 > 6000) show();
        else setTimeout(poll, 60, t0);
      };
    setTimeout(show, 9000 + D.short4 * 1000); // a page that never reports in must not leave the wheel hidden for ever
    const rebuild = () => {
      if (G.in || shown) return; // the game was entered again at once, or the wait is over
      frame.addEventListener("load", () => poll(performance.now()), { once: true });
      try {
        frame.contentWindow.location.replace(frameSrc);
      } catch (e) {
        frame.src = frameSrc;
      }
    };
    // 900 ms at least after the way back, then at an idle moment with no finger down and nothing of the home moving; 3 s at most (the hero is
    // empty until the new page is ready, so it must not wait long). The page's own start-up is light: its layers and labels come from the old one.
    const t0 = performance.now(),
      still = () => {
        if (G.in || shown) return;
        const late = performance.now() - t0 > 3000;
        if (!late && (touching || !window.__lbQuiet?.(true))) return void setTimeout(still, 150);
        if (late || !window.requestIdleCallback) return rebuild();
        requestIdleCallback(() => (touching ? still() : rebuild()), { timeout: 400 });
      };
    setTimeout(still, 900);
    reread();
  }
  // the game (or the profile) may have spent or won tries and stars: the home shows the numbers as they are now (the old ones stay if the server does not answer)
  function reread() {
    if (ON) refreshState().then(apply).catch(() => {});
  }
  function apply(now) {
    const next = { free: !!freeTry, balance: now.tries - (freeTry ? 1 : 0), stars: now.stars };
    // the same numbers: the badge and the chips are left as they are (state() builds their rows and pictures anew)
    if (Object.keys(next).every((k) => S[k] === next[k])) return;
    Object.assign(S, next);
    state();
  }
  // The page was painted from the copy the last page kept and the server says the numbers have moved (net/live.js): they are put in place, not by
  // loading the page again, and only at a calm moment of the home (never in the middle of a slide or a tween).
  const calmly = (fn) => (window.__lbQuiet?.() === false ? setTimeout(calmly, 400, fn) : (window.requestIdleCallback || setTimeout)(fn));
  onFresh((s) => calmly(() => apply({ stars: s.stars ?? 0, tries: tries(s.tries?.balance ?? 0) })));
  return { place, openWheel, closeWheel, reread };
}
