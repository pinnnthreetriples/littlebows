// WARMING THE SHEETS. A sheet that has never been shown has never been painted: its pictures are not decoded, its text rows are not
// uploaded, its layer is not rasterised. All of that would happen on the first frame of the slide-in and the slide would stutter once.
// So, once the page is calm, each sheet is decoded and painted for two frames at 1 % opacity (a 1 % veil over a dark scene cannot be
// seen), then put back exactly as it was. Nothing is shown to automated captures, to reduced motion or while a sheet or the game is up.
const frames = (n) => new Promise((ok) => (n ? requestAnimationFrame(() => frames(n - 1).then(ok)) : ok()));

/** Decode the pictures of `els`, then paint each once; `busy()` true (a sheet is open, the game is in) stops it. */
async function warmSheets(els, busy) {
  for (const el of els) {
    await Promise.all([...el.querySelectorAll("img")].map((i) => i.decode().catch(() => 0)));
    if (busy()) return;
    const st = el.style;
    st.visibility = "visible";
    st.opacity = "0.01";
    st.pointerEvents = "none";
    await frames(2);
    // a sheet opened meanwhile is owned by its tween now: leave its styles alone
    if (busy()) return;
    st.visibility = st.opacity = st.pointerEvents = "";
  }
}

/** After the first screen has been calm for a moment, at idle time: run the builders (`tasks`), then warm the sheets. */
export function primeSheets(tasks, els, busy) {
  if (navigator.webdriver) return;
  setTimeout(() => {
    const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 2000 }) : (f) => setTimeout(f, 50);
    idle(() => {
      if (busy()) return;
      for (const t of tasks) t();
      warmSheets(els, busy);
    });
  }, 1600);
}
