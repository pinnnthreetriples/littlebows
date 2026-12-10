// Telegram Premium's custom emoji: a button's icon, an emoji in a text. The server gives the
// sticker (/w/api/emoji/<id>): a WebP picture, a WEBM video or a Lottie animation (a TGS,
// unzipped). Until it is drawn, and if it cannot be, the plain emoji stays.

import { session } from "./api.js";

// lottie-web 5.13.0 (MIT, vendor/lottie-web.LICENSE.txt): build/player/lottie_light.min.js of its
// npm tarball, loaded only when an animated emoji is on the page.
const LOTTIE = new URL("./vendor/lottie_light.min.js", import.meta.url).href;
const ID = /^\d{1,20}$/;

const found = new Map(); // id → Promise of {kind, url | data} or null: one request per id
const players = new Map(); // element → what moves it: {play(), pause(), stop(), visible}
const still = matchMedia("(prefers-reduced-motion: reduce)");
let lottiePlayer = null;

async function fetchEmoji(id) {
  try {
    const response = await fetch(`/w/api/emoji/${id}`, {
      headers: { Authorization: `wcs ${session.get()}` },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(String(response.status));
    const type = response.headers.get("Content-Type") || "";
    if (type.startsWith("application/json")) return { kind: "lottie", data: await response.json() };
    const url = URL.createObjectURL(await response.blob());
    return { kind: type.startsWith("video/") ? "video" : "image", url };
  } catch {
    found.delete(id); // too often or offline: the next drawing asks again
    return null;
  }
}

function sticker(id) {
  if (!found.has(id)) found.set(id, fetchEmoji(id));
  return found.get(id);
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

// An element for the custom emoji `id`, of class `className`; what is put in it (the plain
// emoji) shows until the sticker is drawn in its place. Null for an id that is no id.
export function customEmoji(id, className) {
  if (!ID.test(String(id || ""))) return null;
  const box = document.createElement("span");
  box.className = className;
  sticker(id).then((got) => {
    if (!got) return;
    if (got.kind === "image") drawImage(box, got.url);
    else if (got.kind === "video") drawVideo(box, got.url);
    else drawLottie(box, got.data);
  });
  return box;
}
