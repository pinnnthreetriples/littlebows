// The screen is ready: two frames have been painted and every picture on the page has come (or 6 s have passed, so a
// lost file never leaves the loading screen up). Adds .ready to <html>: ds/components/page.css melts the loader away.
export function ready() {
  const done = () => document.documentElement.classList.add("ready"),
    pics = [...document.images].filter((i) => !i.complete).map((i) => i.decode().catch(() => 0));
  const late = new Promise((ok) => setTimeout(ok, 6000)),
    frames = new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  return Promise.race([Promise.all([frames, ...pics]), late]).then(done);
}
