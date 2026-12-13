// MOVING FROM PAGE TO PAGE OF OURS (home, profile, wheel, deck). Two jobs, both only about speed:
//  1. LEAVING: every top page leaves a timestamp when it goes (pagehide). The next page's inline script in its <head> reads it (or a
//     same-origin referrer) and puts .warm on <html>: the loading screen then waits 350 ms before it shows (ds/components/page.css).
//     One listener here covers every way of leaving (links, location.href, location.replace, leaveTo) without touching them.
//  2. WARMING UP: once the page is ready and the phone idle, the pages the player can go to next are fetched into the HTTP cache (the
//     document, and the module and style files it names) and their first pictures decoded, so the hop finds everything at hand.
// The state of the server and the held play are handed over in net/live.js. Nothing here runs in a frame, in the automated checks
// (navigator.webdriver, ?still) or when the player saved data.
import { dev } from "./mode.js";
import { OURS } from "./frame.js";
import { pic } from "../ds/webp.js";

const KEY = "lbHop",
  TOP = !OURS && !navigator.webdriver;
if (TOP)
  addEventListener("pagehide", () => {
    try {
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* storage closed: the next page just shows its loading screen as it always did */
    }
  });

// WHERE THE PLAYER CAN GO NEXT, by page (the file name). `docs` are relative to this page, `art` is the picture folder as the next page sees it,
// `pics` its first pictures (the frames its stylesheets and first screen draw with). Keep it short: every entry is a download on the player's line.
const SEC = new URLSearchParams(location.search).has("secret") ? "?secret=1" : "",
  FRAMES = ["button2", "bt_glass", "panel", "cx_base", "rd_green", "tk_cross", "bt_on"];
const NEXT = {
  "v3.html": [
    { doc: `profile.html${SEC}`, art: "../art/", pics: ["rb_star"] },
    { doc: `../index.html${SEC}`, art: "../art/", pics: [] },
  ],
  "profile.html": [{ doc: `v3.html${SEC}`, art: "../art/", pics: FRAMES }],
  "index.html": [
    { doc: "funnel/chest.html", art: "art/", pics: ["ch_box", "ch_lid", "ch_front"] },
    { doc: `shell/v3.html${SEC}`, art: "art/", pics: FRAMES },
  ],
  "chest.html": [
    { doc: "../index.html", art: "../art/", pics: [] },
    { doc: `../shell/v3.html${SEC}`, art: "../art/", pics: FRAMES },
  ],
};

const same = (u) => u.origin === location.origin;
// a page's document is fetched, then the module scripts and stylesheets it names (found in its text, so a built page with new file names works too)
async function fetchDoc(url) {
  const r = await fetch(url);
  if (!r.ok) return;
  const html = await r.text(),
    files = [
      ...[...html.matchAll(/<script[^>]*type="module"[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]),
      ...[...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]),
    ];
  for (const f of files) {
    const u = new URL(f, r.url);
    if (same(u)) fetch(u).catch(() => {});
  }
}
function warmUp() {
  for (const { doc, art, pics } of NEXT[location.pathname.split("/").pop() || "index.html"] ?? []) {
    const at = new URL(doc, location.href);
    fetchDoc(at).catch(() => {});
    for (const n of pics) {
      const i = new Image();
      i.src = new URL(pic(art, n), at).href;
      i.decode().catch(() => {}); // decoded now, so the next page's first paint does not wait for it
    }
  }
}

const root = document.documentElement,
  later = () =>
    setTimeout(() => (self.requestIdleCallback ? requestIdleCallback(warmUp, { timeout: 5000 }) : warmUp()), 2000);
if (TOP && !dev("still") && !navigator.connection?.saveData && NEXT[location.pathname.split("/").pop() || "index.html"]) {
  if (root.classList.contains("ready")) later();
  else
    new MutationObserver((_, o) => {
      if (!root.classList.contains("ready")) return;
      o.disconnect();
      later();
    }).observe(root, { attributes: true, attributeFilter: ["class"] });
}
