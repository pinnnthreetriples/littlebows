// The 390×700 stage is scaled to fit any phone (whole stage visible, inside the safe area); the background art fills the
// rest of the screen around it, so there are no dark strips and no dead band.
(() => {
  const sc = document.getElementById("screen"),
    st = document.getElementById("stage"),
    pr = document.createElement("i");
  pr.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)";
  document.body.appendChild(pr);
  let seen = "";
  const fit = () => {
    const vw = sc.clientWidth,
      vh = sc.clientHeight,
      cs = getComputedStyle(pr),
      sT = parseFloat(cs.paddingTop) || 0,
      sB = parseFloat(cs.paddingBottom) || 0,
      ah = vh - sT - sB;
    // The same window as the last call (the home sends a resize by hand when the game opens, and the real one follows it): nothing is
    // written, so the second call does not dirty the style of the whole page again.
    const now = `${vw}|${vh}|${sT}|${sB}`;
    if (now === seen) return;
    seen = now;
    const s = Math.min(vw / 390, ah / 700),
      L = (vw - 390 * s) / 2,
      T = sT + (ah - 700 * s) / 2;
    st.style.transform = `translate(${L}px, ${T}px) scale(${s})`;
    // bg2.jpg sits on the stage at height 790, centred, 90 above it; it is enlarged around the wheel until it covers the screen
    const x0 = -68.33,
      y0 = -22,
      iw = 526.67,
      ih = 790,
      cx = 195,
      cy = 278;
    const f = Math.max(
      1,
      (cx + L / s) / (cx - x0),
      ((vw - L) / s - cx) / (x0 + iw - cx),
      (cy + T / s) / (cy - y0),
      ((vh - T) / s - cy) / (y0 + ih - cy),
    );
    sc.style.setProperty("--bs", `${iw * f * s}px ${ih * f * s}px`);
    sc.style.setProperty("--bp", `${L + (cx + (x0 - cx) * f) * s}px ${T + (cy + (y0 - cy) * f) * s}px`);
  };
  fit();
  // the window can change without a resize event (a browser bar sliding away, the page coming back from the background):
  // the screen itself is watched, so the backdrop always covers it
  new ResizeObserver(fit).observe(sc);
  addEventListener("resize", fit);
  addEventListener("pageshow", fit);
  if (window.visualViewport) visualViewport.addEventListener("resize", fit);
})();
