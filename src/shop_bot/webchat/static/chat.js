// The web chat page: signing in, then the chat with the bot.

import { Live, call, session } from "./api.js";
import { emojified, pictures } from "./emoji.js";
import { Feed } from "./feed.js";
import { keyboard, restoreKeyboard, setKeyboard, toggleKeyboard } from "./keyboard.js";
import { hide, motion, show, toggle } from "./motion.js";
import * as snapshot from "./snapshot.js";
import { setLang, t } from "./i18n.js";
import { safeUrl } from "./text.js";
import { greeting, initGate, showGate, showMoved } from "./gate.js";
import { initSheet, openSheet } from "./sheet.js";
import { animateAvatar } from "./avatar.js";

const $ = (id) => document.getElementById(id);
const state = {
  me: null,
  bot: "",
  name: "",
  lang: null,
  telegram: "",
  playUrl: "",
  guest: false,
  connected: false,
};
const REVEAL_WAIT = 200; // ms the chat may wait for the emoji pictures in sight before it shows

const feed = new Feed($("feed"), {
  onUnread(count, atBottom) {
    toggle($("jump"), !atBottom || count > 0);
    $("jump-n").classList.toggle("hidden", count === 0);
    $("jump-n").textContent = String(count);
  },
  onChange: remember,
});

const live = new Live({
  onOp: (op) => applyAll([op], null, false),
  onState(on) {
    status(on ? "" : t("connecting"));
    if (on && state.connected) refresh(); // back after a drop: what came meanwhile
    if (on) state.connected = true;
  },
  onRejected: () => signOut(t("ended")),
});

export function toast(text, alert = false) {
  if (alert) {
    $("alert-text").replaceChildren(...emojified(text));
    show($("ov-alert"));
    $("alert-ok").focus();
    return;
  }
  const item = document.createElement("div");
  item.className = "toast";
  item.append(...emojified(text));
  $("toasts").append(item);
  setTimeout(() => item.classList.add("out"), 2600);
  setTimeout(() => item.remove(), 3000);
}

let typingTimer = 0;
function status(text, lively = false) {
  $("state").textContent = text || t("bot");
  $("state").classList.toggle("live", lively);
}

function apply(op) {
  if (op.op === "msg") feed.put(op.id, op.body);
  else if (op.op === "del") feed.remove(op.id);
  else if (op.op === "kb") {
    setKeyboard(op.rows);
    remember();
  }
  else if (op.op === "toast") toast(op.text, op.alert);
  else if (op.op === "moved") moved();
  else if (op.op === "typing") {
    status(t("typing"), true);
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => status(""), 5000);
  }
  if (op.op === "msg" || op.op === "del") empty();
}

// The ops of an answer (`answered`) or one the bot sent on its own. What changes the messages is
// one motion (feed.change); `gone` is the user's pending message the answer replaces. Resolves
// once the page shows them.
function applyAll(ops, gone = null, answered = true) {
  if (answered) {
    clearTimeout(typingTimer);
    status("");
  }
  const list = ops || [];
  const draw = () => {
    gone?.remove();
    for (const op of list) apply(op);
  };
  if (!list.some((op) => op.op === "msg" || op.op === "del")) return draw();
  return feed.change(list, draw, gone);
}

function empty() {
  toggle($("empty"), feed.size === 0);
}

async function answer(request, pending = null) {
  const { status: code, data } = await request;
  if (code === 401) return ended(data);
  if (code === 0) return toast(t("offline"));
  if (code === 409 || code === 403 || code === 429) return toast(data.message || t("offline"));
  if (code !== 200) return toast(t("offline"));
  await applyAll(data.ops, pending);
  if (data.lang && data.lang !== state.lang) await refresh(); // a language picked in the bot
  return true;
}

// `typed`: the user wrote it (it shows at once); a key of the menu just opens its section.
export async function say(text, typed = true) {
  const clean = text.trim();
  if (!clean) return;
  const shown = typed ? feed.pending(clean) : null;
  hide($("empty"));
  const done = await answer(call("send", { text: clean }), shown);
  shown?.remove();
  empty();
  if (typed && done !== true && !$("text").value) {
    $("text").value = clean;
    $("text").dispatchEvent(new Event("input"));
  }
}

// A pressed button takes no second press until the answer; it shows it waits only when the
// answer is slow, so a quick one does not flash.
async function waiting(button, work) {
  button.classList.add("pressed");
  const slow = setTimeout(() => button.classList.add("busy"), 400);
  try {
    return await work;
  } finally {
    clearTimeout(slow);
    button.classList.remove("pressed", "busy");
  }
}

async function press(button) {
  const item = button.closest(".msg");
  const sent = call("press", { id: Number(item.dataset.id), data: button.dataset.data });
  await waiting(button, answer(sent));
}

// A link to this very bot (t.me/<bot>?start=X) starts it here, as Telegram would. Not a guest's
// «open in Telegram» link (start=web_… / play_web_… / play): those must reach Telegram.
function ownStart(url) {
  const found = /^(?:https?:\/\/)?(?:t|telegram)\.me\/([\w]+)\/?(?:\?start=([\w-]+))?$/i.exec(url);
  if (!found || found[1].toLowerCase() !== state.bot.toLowerCase()) return null;
  if (found[2]?.startsWith("web_")) return null;
  if (found[2] === "play" || found[2]?.startsWith("play_web_")) return null;
  return found[2] ? `/start ${found[2]}` : "/start";
}

function openUrl(url) {
  const own = ownStart(url);
  if (own) return say(own);
  // A guest's «open in Telegram» link lasts a day (an old message keeps an old one): the page's
  // own link is fresh.
  const adopt = state.guest && state.telegram && /[?&]start=web_/.test(url);
  const safe = safeUrl(adopt ? state.telegram : url);
  if (safe) window.open(safe, "_blank", "noopener,noreferrer");
}

function playReason(url) {
  try {
    const open = new URL(url, location.origin).searchParams.get("open");
    if (open === "withdraw") return "play_withdraw";
    if (open === "video") return "play_video";
  } catch {
    // malformed URL falls back to default play copy
  }
  return "play_spin";
}

function openApp(button) {
  const target = safeUrl(state.playUrl || state.telegram);
  if (!target) return toast(t("offline"));
  const reason = playReason(button.dataset.app || "");
  const text = $("play-text");
  text.dataset.t = reason;
  text.textContent = t(reason);
  const go = $("play-go");
  go.href = target;
  show($("ov-play"));
  go.focus();
}

function onFeedClick(event) {
  const target = event.target;
  const button = target.closest(".ib");
  if (button) {
    if (button.dataset.data !== undefined) press(button);
    else if (button.dataset.url) openUrl(button.dataset.url);
    else if (button.dataset.app) openApp(button);
    return;
  }
  const link = target.closest("a[href]");
  if (link && ownStart(link.href)) {
    event.preventDefault();
    say(ownStart(link.href));
    return;
  }
  if (target.closest(".spoiler")) target.closest(".spoiler").classList.add("shown");
  else if (target.closest(".fold")) target.closest(".fold").classList.remove("fold");
  else if (target.dataset.unveil) unveil(target.parentElement);
  else if (target.dataset.zoom) zoom(target.src);
  else if (target.dataset.copy) navigator.clipboard?.writeText(target.dataset.copy);
}

function unveil(box) {
  box.classList.remove("hidden-media");
  box.querySelector(".veil")?.remove();
  const video = box.querySelector("video");
  if (video) {
    video.controls = !video.loop;
    if (video.loop) video.play().catch(() => {});
  }
}

function zoom(src) {
  $("lightbox-img").src = src;
  show($("lightbox"));
}

function initComposer() {
  const text = $("text");
  const grow = () => {
    $("btn-send").disabled = !text.value.trim();
    if (!text.offsetParent) return; // hidden (the sign-in page): nothing to measure yet
    text.style.height = "auto";
    text.style.height = `${Math.min(text.scrollHeight, 152)}px`;
    text.classList.toggle("long", text.scrollHeight > 152);
  };
  text.addEventListener("input", grow);
  text.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing && matchMedia("(hover: hover)").matches) {
      event.preventDefault();
      $("form").requestSubmit();
    }
  });
  $("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const value = text.value;
    text.value = "";
    grow();
    say(value);
  });
  $("btn-kb").addEventListener("click", () => {
    toggleKeyboard();
    remember();
  });
  $("keyboard").addEventListener("click", (event) => {
    const key = event.target.closest(".key");
    if (key) waiting(key, say(key.dataset.say, false));
  });
  const cmds = $("cmds");
  const menu = (open) => {
    toggle(cmds, open);
    $("btn-cmd").setAttribute("aria-expanded", String(open));
  };
  $("btn-cmd").addEventListener("click", (event) => {
    event.stopPropagation();
    menu($("btn-cmd").getAttribute("aria-expanded") !== "true");
  });
  cmds.addEventListener("click", (event) => {
    const item = event.target.closest(".cmd");
    menu(false);
    if (item) say(item.dataset.cmd);
  });
  document.addEventListener("click", () => menu(false));
  grow();
}

// What the page shows of the user and the bot: from the server, or from the last visit.
function applyMe(me) {
  const title = state.me?.title;
  state.me = me;
  state.bot = me.bot;
  state.name = me.name || t("guest");
  state.lang = me.lang;
  state.telegram = me.telegram;
  state.playUrl = me.play_url || "";
  state.guest = me.guest;
  setLang(me.lang);
  document.title = me.title;
  if (me.title === title) return;
  $("title").replaceChildren(...emojified(me.title));
  $("empty-title").replaceChildren(...emojified(me.title));
}

async function refresh() {
  // "seen": someone is looking at the page, which counts as a visit; a tab in the background is not one
  const { status: code, data } = await call(document.hidden ? "me" : "me?seen");
  if (code === 401) return ended(data);
  if (code === 403) return signOut(data.message);
  if (code !== 200) return null;
  return fill(data);
}

// The user's page as the server has it: from /me, or from the answer that signed the user in.
function fill(data) {
  const { messages, keyboard: rows, ...me } = data;
  applyMe(me);
  feed.sync(messages);
  setKeyboard(rows, false);
  empty();
  return data;
}

// The chat is kept for the next reload a moment after it changes, and as the page goes.
let keeping = 0;
function remember() {
  clearTimeout(keeping);
  keeping = setTimeout(keep, 300);
}

function keep() {
  clearTimeout(keeping);
  if (!state.me || !session.get() || $("app").classList.contains("hidden")) return;
  const messages = feed.messages(snapshot.KEEP);
  snapshot.save({ me: state.me, messages, keyboard: keyboard.rows, open: keyboard.open, from: feed.fromBottom() });
}

// The last visit's chat, drawn before anything is asked; the server's then corrects it.
function paint(kept) {
  applyMe(kept.me);
  feed.reset(kept.messages, kept.from || 0);
  restoreKeyboard(kept.keyboard, kept.open);
  empty();
}

// The chat laid out while unseen (opacity, not display: its header, composer and fonts are laid
// out while the server is asked); it takes no taps until it shows.
function veil() {
  const app = $("app");
  if (!app.classList.contains("hidden")) return;
  app.classList.add("veiled");
  app.classList.remove("hidden");
}

// The chat appears once, whole: laid out and scrolled while unseen, with the emoji pictures in
// sight drawn (they come from the browser's cache in a moment), then one short fade.
let revealed = false; // reveal() has begun: once a sign-in
async function reveal() {
  if (revealed) return;
  revealed = true;
  const app = $("app");
  $("gate").classList.add("hidden");
  veil();
  feed.settle();
  await pictures(app, REVEAL_WAIT);
  feed.settle();
  $("boot").classList.add("hidden");
  app.classList.remove("veiled");
  motion.on = true; // from now on what changes moves (motion.js)
}

let offlineSaid = false;
export async function enter(me = null) {
  const kept = revealed ? null : snapshot.load();
  if (kept) {
    paint(kept);
    reveal();
  } else {
    veil();
  }
  const data = me ? fill(me) : await refresh();
  if (!data) {
    if (!session.get()) return; // signed out
    if (!offlineSaid) toast(t("offline"));
    offlineSaid = true;
    setTimeout(enter, 3000); // the server did not answer: the page waits for it
    return;
  }
  offlineSaid = false;
  reveal();
  live.start();
  if (matchMedia("(hover: hover)").matches) $("text").focus();
}

// A session the server refused: a guest's account that went to Telegram says so, the rest sign in again.
function ended(data) {
  if (data.error === "moved") return moved();
  return signOut(t("ended"));
}

// The guest's account was opened in Telegram (by its owner or by anyone the link reached): the
// page gets no session for that account, it shows where the account went. The bot sends the
// account's owner a link to sign in here.
function moved() {
  signOut();
  showMoved();
}

export function signOut(message = "") {
  live.stop();
  motion.on = false;
  revealed = false;
  state.connected = false;
  state.me = null;
  snapshot.forget();
  session.drop();
  $("app").classList.add("hidden");
  $("app").classList.remove("veiled");
  $("ov-sheet").classList.add("hidden");
  $("ov-play").classList.add("hidden");
  feed.reset([]);
  showGate(message);
}

function init() {
  setLang(navigator.language);
  initComposer();
  initGate({ enter, begin: () => say("/start") });
  initSheet({ signOut, toast, telegram: () => state.telegram, guest: () => state.guest, name: () => state.name });
  $("feed").addEventListener("click", onFeedClick);
  $("jump").addEventListener("click", () => feed.toBottom(true));
  $("btn-start").addEventListener("click", () => say("/start"));
  $("btn-menu").addEventListener("click", openSheet);
  $("alert-ok").addEventListener("click", () => hide($("ov-alert")));
  $("ov-play").addEventListener("click", (event) => {
    if (event.target === event.currentTarget || event.target.closest("#play-close, #play-go")) {
      hide($("ov-play"));
    }
  });
  $("lightbox").addEventListener("click", () => hide($("lightbox")));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    for (const id of ["lightbox", "ov-alert", "ov-sheet", "ov-play", "cmds"]) hide($(id));
    $("btn-cmd").setAttribute("aria-expanded", "false");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) keep();
    else live.wake();
  });
  addEventListener("pagehide", keep);
  animateAvatar(greeting());
}

init();
