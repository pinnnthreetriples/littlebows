// Emoji drawn by Telegram's stickers: Premium's custom emoji (a button's icon, an emoji in a
// text) and every ordinary emoji, animated as Telegram moves an emoji sent alone (animated.py).
// Each is a small picture the server drew once (/w/emoji/..., render.py): the browser plays it
// off the main thread and keeps it, so after a reload it is there at the first paint. Its box
// has its size from the start; the plain emoji shows in it until the picture loads, and stays
// if there is none. A few custom emoji are WEBM videos.

import { session } from "./api.js";

const ID = /^\d{1,20}$/;
// A grapheme that may be an emoji (Telegram draws 🏵 as one even without U+FE0F); only those the
// server knows an animation of are drawn, so © or ™ stay letters.
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const SIZE = 48; // px: the pictures' size (render.py)
const DRAWN = "/w/emoji/v2"; // render.py's VERSION: new pictures, new addresses
const KEYS_RETRY = 60000; // ms before the list of animated emoji is asked again after it failed
const KEYS_SAVED = "wc-anim-keys"; // the last list: after a reload the emoji are drawn at once
const VIDEOS_SAVED = "wc-video-emoji"; // the addresses that turned out to be videos
const VIDEOS_KEEP = 200;

function savedList(name) {
  try {
    const list = JSON.parse(localStorage.getItem(name) || "null");
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

const videos = new Set(savedList(VIDEOS_SAVED) || []);

function glyph(text) {
  const span = document.createElement("span");
  span.className = "g";
  span.textContent = text;
  return span;
}

// The picture is in: it shows and the plain emoji goes (a fade, unless it was there at once).
const shown = (box) => box.classList.add("drawn");

// No picture at all: the plain emoji stays; an icon, which has none, goes with its box.
function gone(box, element) {
  element.remove();
  if (box.classList.contains("bi")) box.remove();
}

function drawVideo(box, url) {
  const video = document.createElement("video");
  video.className = "pic";
  video.muted = true;
  video.loop = true;
  video.autoplay = true;
  video.playsInline = true;
  video.disablePictureInPicture = true;
  video.setAttribute("aria-hidden", "true");
  video.onloadeddata = () => {
    shown(box);
    if (videos.has(url)) return;
    videos.add(url);
    localStorage.setItem(VIDEOS_SAVED, JSON.stringify([...videos].slice(-VIDEOS_KEEP)));
  };
  video.onerror = () => gone(box, video);
  video.src = url;
  box.append(video);
}

// Whether the server refused `url` (no picture at all, the plain emoji stays): then it is not
// asked again as a video. Where the browser does not tell the status (Safari), it is.
function refused(url) {
  const entry = performance.getEntriesByName(url, "resource").at(-1);
  return (entry?.responseStatus ?? 0) >= 400;
}

function drawImage(box, url) {
  const img = new Image(SIZE, SIZE);
  img.className = "pic";
  img.alt = "";
  img.draggable = false;
  img.decoding = "async";
  img.loading = "lazy"; // a long chat's emoji far from sight are not fetched
  img.onload = () => shown(box);
  img.onerror = () => {
    if (refused(img.src)) return gone(box, img);
    img.remove();
    drawVideo(box, url); // a WEBM is no picture
  };
  img.src = url;
  if (img.complete && img.naturalWidth) shown(box); // already on the page: no fade
  box.append(img);
}

function draw(box, url) {
  if (videos.has(url)) drawVideo(box, url);
  else drawImage(box, url);
}

// An element for the custom emoji `id`, of class `className`, showing `plain` (its emoji) until
// the sticker is drawn. Null for an id that is no id.
export function customEmoji(id, className, plain = "") {
  if (!ID.test(String(id || ""))) return null;
  const box = document.createElement("span");
  box.className = className;
  if (plain) box.append(glyph(plain));
  draw(box, `${DRAWN}/custom/${id}.webp`);
  return box;
}

// Ordinary emoji. The server says which have an animation; the list this browser got last is
// used at once and the server's is asked meanwhile: the emoji it adds are drawn when it comes.
let known = new Set(savedList(KEYS_SAVED) || []);
let asking = false;
let keysUntil = 0; // when a failed list may be asked again

const keyOf = (emoji) => [...emoji].filter((c) => c !== "️").map((c) => c.codePointAt(0).toString(16)).join("-");

function animate(box, key) {
  box.classList.add("sized");
  draw(box, `${DRAWN}/anim/${key}.webp`);
}

async function askKeys() {
  asking = true;
  try {
    const response = await fetch("/w/api/anim", { headers: { Authorization: `wcs ${session.get()}` } });
    if (!response.ok) throw new Error(String(response.status)); // 503: Telegram gave none
    const list = (await response.json()).keys;
    known = new Set(list);
    keysUntil = Infinity;
    localStorage.setItem(KEYS_SAVED, JSON.stringify(list));
    for (const box of document.querySelectorAll(".ae:not(.sized)")) {
      const key = keyOf(box.textContent);
      if (known.has(key)) animate(box, key);
    }
  } catch {
    keysUntil = Date.now() + KEYS_RETRY;
  }
  asking = false;
}

function emojiBox(segment) {
  const box = document.createElement("span");
  box.className = "ae";
  box.append(glyph(segment));
  const key = keyOf(segment);
  if (known.has(key)) animate(box, key);
  return box;
}

// `text` with each emoji in a box of its own, where its animation is drawn: nodes to append.
export function emojified(text) {
  if (!EMOJI.test(text)) return [text];
  if (!asking && Date.now() > keysUntil && session.get()) askKeys();
  const out = [];
  let plain = "";
  for (const { segment } of GRAPHEMES.segment(text)) {
    if (!EMOJI.test(segment)) {
      plain += segment;
      continue;
    }
    if (plain) out.push(plain);
    plain = "";
    out.push(emojiBox(segment));
  }
  if (plain) out.push(plain);
  return out;
}

// Resolves when the pictures of `root` that are in sight have loaded (or failed), or after
// `wait` ms: what a reveal waits for, so it shows them drawn.
export function pictures(root, wait) {
  const height = innerHeight;
  const pending = [...root.querySelectorAll("img")].filter((img) => {
    if (img.complete) return false;
    const { top, bottom } = img.getBoundingClientRect();
    return bottom > 0 && top < height;
  });
  if (!pending.length) return Promise.resolve();
  const loaded = pending.map((img) => img.decode().catch(() => {}));
  return Promise.race([Promise.all(loaded), new Promise((done) => setTimeout(done, wait))]);
}
