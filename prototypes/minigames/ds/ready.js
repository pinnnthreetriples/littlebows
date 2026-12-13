// The screen is ready: two frames have been painted and every picture on the page has come (or `cap` ms have passed, 6 s unless the page
// asks for less: a screen of rows need not wait for every icon; a lost file never leaves the loading screen up).
// Adds .ready to <html>: ds/components/page.css melts the loader away.
export function ready(cap = 6000) {
  const done = () => {
      document.documentElement.classList.add("ready");
      document.documentElement.style.background = ""; // the page's own background has come (a page sets one inline until its stylesheets are here)
    },
    pics = [...document.images].filter((i) => !i.complete).map((i) => i.decode().catch(() => 0));
  const late = new Promise((ok) => setTimeout(ok, cap)),
    frames = new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  return Promise.race([Promise.all([frames, ...pics]), late]).then(done);
}
