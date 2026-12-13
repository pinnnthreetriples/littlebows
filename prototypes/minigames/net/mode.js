// REAL OR DEMO, decided once for every page. The game is real by default: it plays against the bot's server and shows only what
// the server says. The demo (invented prizes, local tries, free "purchases", the developer switches) exists only
//   - when the page is opened with ?demo (or lies inside a page of ours that was), or
//   - on a developer's own computer: the address is localhost and there is no Telegram sign-in data at all.
// Inside Telegram (sign-in data present) there is no way into the demo except ?demo; a server that does not answer is an error
// screen (net/down.js), never a demo.
const Q = new URLSearchParams(location.search);
const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) || location.hostname.endsWith(".localhost");

// walks this page and every page of ours above it (the wheel lies in the home screen's frame, the chest in the win window).
// In Telegram Web the page above ours is Telegram's own and closed to us.
function up(read) {
  for (let w = window; ; w = w.parent) {
    try {
      const v = read(w);
      if (v) return v;
    } catch {
      return ""; // a foreign page above us
    }
    if (w === w.parent) return "";
  }
}
const asked = !!up((w) => new URLSearchParams(w.location.search).has("demo"));
if (asked) sessionStorage.setItem("lbDemo", "1");

/** Telegram's signed sign-in string: from Telegram's own script or the address Telegram opened us with, kept for this tab. */
function findInitData() {
  const tg = up((w) => w.Telegram?.WebApp?.initData || new URLSearchParams(w.location.hash.slice(1)).get("tgWebAppData"));
  if (tg) sessionStorage.setItem("lbTma", tg);
  return tg || sessionStorage.getItem("lbTma") || "";
}
/** The sign-in string the server wants in every call ("" in the demo). */
export const TMA = asked ? "" : findInitData();
/** The demo: asked for with ?demo, or no sign-in at all on a developer's computer (a page of ours opened by ?demo keeps its tab in the demo). */
export const DEMO = asked || (!TMA && (LOCAL || sessionStorage.getItem("lbDemo") === "1"));
/** Developer switches (?still, ?tp, ?empty, ?touch, ?fresh, ?keys, ?found, ?show, ?to, ?set=reg ...): read only in the demo. */
export const dev = (name) => DEMO && Q.has(name);
