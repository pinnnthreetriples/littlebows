// THE «A KEY IS NEEDED» SHEET lies in a frame over the page (funnel/nokeys.html). The frame is a whole page that loads its own styles,
// scripts, fonts and pictures, so it is made ahead, unseen (prepare), while the player is still looking at something else, and only
// shown (show) when a tap needs it: nothing is left to load at that moment. A frame opened without the head start behaves as before.
const frame = () => document.getElementById("nokeys");
let loaded = false, // the held frame's page has said it is ready to be shown
  want = false; // a tap asked for the sheet before that

const make = (src, hold) => {
  const f = document.createElement("iframe");
  f.id = "nokeys";
  f.title = "Нужен ключ";
  f.src = hold ? `${src}${src.includes("?") ? "&" : "?"}hold=1` : src;
  if (hold) f.classList.add("hold");
  loaded = want = false;
  document.body.appendChild(f);
};
const go = () => frame()?.contentWindow.postMessage("nokeys-show", location.origin);

/** Make the frame ahead (src = the page's address), unseen. Does nothing when a frame already stands. */
export function prepare(src) {
  if (!frame()) make(src, true);
}
/** Make it ahead once the page has finished loading (and a moment more), so it does not take the page's own pictures' place in the queue. */
export function prepareLater(src) {
  const go = () => setTimeout(() => prepare(src), 2500);
  if (document.readyState === "complete") go();
  else addEventListener("load", go);
}
/** Show the sheet: the frame made ahead comes up at once (or as soon as its page is ready); without one it is made now. */
export function show(src) {
  const f = frame();
  if (!f) return make(src, false);
  if (!f.classList.contains("hold")) return;
  f.classList.remove("hold");
  if (loaded) go();
  else want = true;
}
addEventListener("message", (e) => {
  if (e.origin !== location.origin || e.data?.type !== "nokeys-loaded") return;
  loaded = true;
  if (want) go();
});
