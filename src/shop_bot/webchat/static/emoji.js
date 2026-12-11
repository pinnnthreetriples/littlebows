// Emoji drawn by Telegram's stickers: Premium's custom emoji (a button's icon, an emoji in a
// text: /w/api/emoji/<id>) and every ordinary emoji, animated as Telegram moves an emoji sent
// alone (/w/api/anim/<key>, animated.py). A sticker is a WebP picture, a WEBM video or a Lottie
// animation (a TGS, unzipped). Until it is drawn, and if it cannot be, the plain emoji stays.

import { session } from "./api.js";

// lottie-web 5.13.0 (MIT, vendor/lottie-web.LICENSE.txt): build/player/lottie_light.min.js of its
// npm tarball, loaded only when an animated emoji is on the page.
const LOTTIE = new URL("./vendor/lottie_light.min.js", import.meta.url).href;
const ID = /^\d{1,20}$/;
// A grapheme that may be an emoji (Telegram draws 🏵 as one even without U+FE0F); only those the
// server knows an animation of are drawn, so © or ™ stay letters.
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const KEYS_RETRY = 60000; // ms before the list of animated emoji is asked again after it failed

const found = new Map(); // address → Promise of {kind, url | data} or null: one request each
const players = new Map(); // element → what moves it: {play(), pause(), stop(), visible}
const still = matchMedia("(prefers-reduced-motion: reduce)");
let lottiePlayer = null;

const asked = () => ({ headers: { Authorization: `wcs ${session.get()}` } });

async function fetchSticker(address) {
  try {
    const response = await fetch(address, asked());
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(String(response.status));
    const type = response.headers.get("Content-Type") || "";
    if (type.startsWith("application/json")) return { kind: "lottie", data: await response.json() };
    const url = URL.createObjectURL(await response.blob());
    return { kind: type.startsWith("video/") ? "video" : "image", url };
  } catch {
    found.delete(address); // too often or offline: the next drawing asks again
    return null;
  }
}

function sticker(address) {
  if (!found.has(address)) found.set(address, fetchSticker(address));
  return found.get(address);
}

function loadLottie() {
  lottiePlayer ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = LOTTIE;
    script.onload = () => resolve(window.lottie);
    script.onerror = () => {
      lottiePlayer = null;
      reject(new Error("lottie"));
    };
    document.head.append(script);
  });
  return lottiePlayer;
}

function sync(player) {
  if (player.visible && !still.matches) player.play();
  else player.pause();
}

const watcher = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const player = players.get(entry.target);
    if (!player) continue;
    player.visible = entry.isIntersecting;
    sync(player);
  }
});

// Players of emoji no longer on the page are let go.
function sweep() {
  for (const [element, player] of players) {
    if (element.isConnected) continue;
    watcher.unobserve(element);
    player.stop();
    players.delete(element);
  }
}

function moving(element, controls) {
  sweep();
  const player = { visible: false, ...controls };
  players.set(element, player);
  watcher.observe(element);
  sync(player);
}

still.addEventListener("change", () => {
  for (const player of players.values()) sync(player);
});

function shown(box, element) {
  const plain = box.textContent;
  if (plain) {
    box.setAttribute("role", "img");
    box.setAttribute("aria-label", plain);
  }
  box.replaceChildren(element);
  box.classList.add("drawn");
}

function drawImage(box, url) {
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  img.onload = () => shown(box, img);
  img.src = url;
}

function drawVideo(box, url) {
  const video = document.createElement("video");
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto"; // its first frame shows even when it does not move
  video.disablePictureInPicture = true;
  video.onloadeddata = () => {
    shown(box, video);
    moving(box, {
      play: () => video.play().catch(() => {}),
      pause() {
        video.pause();
        if (still.matches) video.currentTime = 0;
      },
      stop: () => video.removeAttribute("src"),
    });
  };
  video.src = url;
}

async function drawLottie(box, data) {
  let lottie;
  try {
    lottie = await loadLottie();
  } catch {
    return;
  }
  if (!box.isConnected) return;
  const plain = box.textContent;
  box.replaceChildren();
  const animation = lottie.loadAnimation({
    container: box,
    renderer: "svg",
    loop: true,
    autoplay: false,
    animationData: structuredClone(data), // the player changes what it is given
  });
  if (plain) {
    box.setAttribute("role", "img");
    box.setAttribute("aria-label", plain);
  }
  box.classList.add("drawn");
  moving(box, {
    play: () => animation.play(),
    pause: () => (still.matches ? animation.goToAndStop(0, true) : animation.pause()),
    stop: () => animation.destroy(),
  });
}

function draw(box, address) {
  sticker(address).then((got) => {
    if (!got) return;
    if (got.kind === "image") drawImage(box, got.url);
    else if (got.kind === "video") drawVideo(box, got.url);
    else drawLottie(box, got.data);
  });
}

// An element for the custom emoji `id`, of class `className`; what is put in it (the plain
// emoji) shows until the sticker is drawn in its place. Null for an id that is no id.
export function customEmoji(id, className) {
  if (!ID.test(String(id || ""))) return null;
  const box = document.createElement("span");
  box.className = className;
  draw(box, `/w/api/emoji/${id}`);
  return box;
}

// Ordinary emoji. The server says once which have an animation; each is asked when it first
// comes into sight, so a long history costs nothing until it is scrolled.
let keys = null; // Promise of the Set of keys
let keysUntil = 0; // when a failed list is asked again

async function askKeys() {
  try {
    const response = await fetch("/w/api/anim", asked());
    if (!response.ok) throw new Error(String(response.status));
    const got = new Set((await response.json()).keys);
    if (!got.size) keysUntil = Date.now() + KEYS_RETRY; // Telegram did not answer the server
    return got;
  } catch {
    keysUntil = Date.now() + KEYS_RETRY;
    return new Set();
  }
}

function animatedKeys() {
  if (!keys || Date.now() > keysUntil) {
    keysUntil = Infinity;
    keys = askKeys();
  }
  return keys;
}

const keyOf = (emoji) => [...emoji].filter((c) => c !== "\uFE0F").map((c) => c.codePointAt(0).toString(16)).join("-");

const unseen = new Set(); // emoji waiting to come into sight
const sight = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    sight.unobserve(target);
    unseen.delete(target);
    const key = keyOf(target.textContent);
    animatedKeys().then((known) => {
      if (known.has(key) && target.isConnected) draw(target, `/w/api/anim/${key}`);
    });
  }
});

// Emoji of screens gone before they were seen are let go: a moment later, as a new screen's
// boxes are put on the page only after all of its parts are made.
let sweeping = false;
function forgetGone() {
  if (sweeping) return;
  sweeping = true;
  setTimeout(() => {
    sweeping = false;
    for (const box of unseen) {
      if (box.isConnected) continue;
      sight.unobserve(box);
      unseen.delete(box);
    }
  }, 1000);
}

// `text` with each emoji in a box of its own, where its animation is drawn: nodes to append.
export function emojified(text) {
  if (!EMOJI.test(text)) return [text];
  forgetGone();
  const out = [];
  let plain = "";
  for (const { segment } of GRAPHEMES.segment(text)) {
    if (!EMOJI.test(segment)) {
      plain += segment;
      continue;
    }
    if (plain) out.push(plain);
    plain = "";
    const box = document.createElement("span");
    box.className = "ae";
    box.textContent = segment;
    unseen.add(box);
    sight.observe(box);
    out.push(box);
  }
  if (plain) out.push(plain);
  return out;
}
