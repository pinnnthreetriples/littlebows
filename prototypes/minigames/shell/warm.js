// WARMING WHAT HAS NEVER BEEN SHOWN. A sheet (or the profile's frame) that has never been on screen has never been painted: its pictures are
// not uploaded to the GPU, its text rows and canvases are not rasterised, its layers do not exist. All of that would land on the first frame
// of the slide-in and the slide would stutter once. So, once the home is calm, each of them is put in its open place for three frames at
// 1 % opacity (a 1 % veil over a dark scene cannot be seen), with the same layer promotion (will-change) the real slide uses, and then put
// back exactly as it was. What is veiled must be `visible` and inside the window: a hidden or translated-away element is not painted at all.
// Nothing runs while a finger is down, a sheet is open, the game is in or a tween of the home is going (window.__lbQuiet says so).
const frames = (n) => new Promise((ok) => (n ? requestAnimationFrame(() => frames(n - 1).then(ok)) : ok()));
const VEIL = "0.01";
let down = false;
for (const [type, on] of [
  ["pointerdown", true],
  ["pointerup", false],
  ["pointercancel", false],
])
  addEventListener(type, () => (down = on), { capture: true, passive: true });

// resolves at an idle moment when `busy()` is false, no finger is down and the home says nothing moves; it waits as long as that takes
const calm = (busy) => !busy() && !down && (window.__lbQuiet ? window.__lbQuiet() : true);
const whenCalm = (busy) =>
  new Promise((ok) => {
    const poll = () => {
      if (!calm(busy)) return void setTimeout(poll, 300);
      if (window.requestIdleCallback) requestIdleCallback(() => (calm(busy) ? ok() : poll()), { timeout: 1500 });
      else ok();
    };
    poll();
  });

/** Decode the pictures of each sheet, then paint it where it opens; waits for a calm moment before each and goes on after an interruption. */
async function warmSheets(els, busy) {
  const dim = document.getElementById("dim");
  for (const el of els) {
    await Promise.all([...el.querySelectorAll("img")].map((i) => i.decode().catch(() => 0)));
    await whenCalm(busy);
    // the very layers the real slide makes: the sheet, its ribbon and its close button
    const parts = [el, el.querySelector(".rib"), el.querySelector(".x")].filter(Boolean),
      st = el.style;
    st.visibility = "visible";
    st.opacity = VEIL;
    st.pointerEvents = "none";
    for (const p of parts) p.style.willChange = "transform";
    if (dim) dim.style.willChange = "opacity"; // the dim's layer is made here too, not on the first tap
    await frames(3);
    if (dim) dim.style.willChange = "";
    // a sheet opened meanwhile is owned by its tween now (it has set its own opacity): leave its styles alone
    if (st.opacity !== VEIL) continue;
    st.visibility = st.opacity = st.pointerEvents = "";
    for (const p of parts) p.style.willChange = "";
  }
}

/** The page in a frame that sleeps hidden (the profile): shown for three frames at 1 % so that its first picture is painted and uploaded
 * before the player's tap. `deep` may paint the page's own sheets meanwhile (the profile's top-up). `busy()` true stops it before it begins. */
export async function warmFrame(frame, busy, deep) {
  await whenCalm(busy);
  const st = frame.style;
  st.visibility = "visible";
  st.opacity = VEIL;
  st.pointerEvents = "none";
  st.willChange = "transform, opacity"; // as the slide has it
  try {
    await Promise.race([deep?.(), new Promise((ok) => setTimeout(ok, 1500))]);
  } catch {
    /* the page has no handle: the three frames below still paint it */
  }
  await frames(3);
  if (st.opacity !== VEIL) return; // the tap came: the slide owns the frame now
  st.visibility = st.opacity = st.pointerEvents = st.willChange = "";
}

/** After the first screen has been calm for a moment, at idle time: run the builders (`tasks`), then warm the sheets. */
export function primeSheets(tasks, els, busy) {
  if (navigator.webdriver) return;
  setTimeout(async () => {
    await whenCalm(busy);
    for (const t of tasks) t();
    warmSheets(els, busy);
  }, 1600);
}
