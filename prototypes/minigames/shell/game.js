// THE GAME ON THE HOME SCREEN: the way in (the wheel in the frame flies out to fill the window) and the way back (the home wakes and the
// frame gets a fresh wheel page). The flags are shared with the home page, which reads them (the sleeping loops, the layout).
import { D, E } from "../ds/tokens.js";
import { refreshState, ON, free as freeTry } from "../net/live.js";
import { SECRET } from "./door.js";
import { tgBack } from "../net/tg.js";
const gsap = window.gsap,
  $ = (s) => document.querySelector(s);

/** in: the game is open over the home; gone: its entrance is over and the home beneath is hidden; waking: the frame's wheel is being built anew. */
export const G = { in: false, gone: false, waking: false };

/** The home lends what the game needs: its numbers (S, state), its layout (fit), its sleep (nap), the frame and its crop. */
export function setupGame({ S, state, fit, nap, syncHold, frame, heroWin, frameSrc, CROP, RM }) {
  // in the game the same wheel page fills the whole window, whatever the layout around it does
  function place() {
    const wr = heroWin.getBoundingClientRect(),
      kk = wr.width / 390;
    frame.style.width = `${document.documentElement.clientWidth / kk}px`;
    frame.style.height = `${innerHeight / kk}px`;
    frame.style.transform = `translate(${-wr.left / kk}px, ${-wr.top / kk}px)`;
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
  function openWheel() {
    $("#scroll").scrollTop = 0;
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
    G.in = true;
    syncHold(); // the frame is the game now: nothing may hold it
    history.pushState({ game: 1 }, "");
    tgBack(() => history.back()); // Telegram's own back button leaves the game the way the phone's back does (popstate -> closeWheel)
    const root = d.documentElement,
      app = $(".app"),
      wr0 = heroWin.getBoundingClientRect(),
      k0 = wr0.width / 390,
      CYW = WT.CY0,
      KW0 = WT.V.K0,
      old = { x: wr0.left + 195 * k0, y: wr0.top + (CYW - CROP.y) * k0 };
    document.documentElement.classList.add("ingame");
    app.classList.add("ingame");
    place();
    root.classList.add("enter");
    root.classList.remove("home");
    void root.clientWidth;
    w.dispatchEvent(new Event("resize"));
    // where the wheel stood a moment ago, in the units of the game's own stage: it starts there and is let go
    const sr = d.getElementById("stage").getBoundingClientRect(),
      s1 = sr.width / 390,
      kk = heroWin.getBoundingClientRect().width / 390;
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
        app.classList.add("gone");
        G.gone = true;
        nap();
        frame.removeAttribute("aria-hidden");
        frame.removeAttribute("tabindex");
        frame.style.pointerEvents = "auto";
        w.focus();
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
    $(".app").classList.remove("ingame", "gone");
    gsap.set([".comp .fb", ".comp .rib", ".top", ".tick", ".offer", ".game"], { clearProps: "all" });
    state(); // clearProps wiped the badge's inline filter too
    // the frame as the page had it at the start
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("tabindex", "-1");
    frame.blur();
    frame.style.pointerEvents = frame.style.width = frame.style.height = "";
    frame.style.transform = `translateY(${-CROP.y}px)`;
    frame.style.opacity = "0";
    fit();
    nap();
    $("#scroll").scrollTop = 0;
    // a new wheel page replaces the old one in the same history slot; the frame stays hidden until it says it is ready (class ready), then fades in
    G.waking = true;
    const t0 = performance.now();
    let shown = false;
    const show = () => {
        if (shown) return;
        shown = true;
        G.waking = false;
        syncHold(); // the home is back: a sheet or a scroll position that hides the wheel holds it again
        gsap.to(frame, { opacity: 1, duration: D.medium4, ease: E.out, onComplete: () => gsap.set(frame, { clearProps: "opacity" }) });
      },
      poll = () => {
        let ok;
        try {
          ok = frame.contentDocument.documentElement.classList.contains("ready");
        } catch (e) {
          ok = true;
        }
        if (ok || performance.now() - t0 > 6000) show();
        else setTimeout(poll, 60);
      };
    frame.addEventListener("load", poll, { once: true });
    setTimeout(show, 9000); // a page that never reports in must not leave the wheel hidden for ever
    try {
      frame.contentWindow.location.replace(frameSrc);
    } catch (e) {
      frame.src = frameSrc;
    }
    // the game may have spent or won tries: the home shows the numbers as they are now (the old ones stay if the server does not answer)
    if (ON)
      refreshState()
        .then((now) => {
          Object.assign(S, { free: !!freeTry, balance: now.tries - (freeTry ? 1 : 0), stars: now.stars });
          state();
        })
        .catch(() => {});
  }
  return { place, openWheel, closeWheel };
}
