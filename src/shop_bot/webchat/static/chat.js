// The web chat page: signing in, then the chat with the bot.

import { Live, call, session } from "./api.js";
import { emojified, pictures } from "./emoji.js";
import { Feed } from "./feed.js";
import { keyboard, restoreKeyboard, rising, setKeyboard, toggleKeyboard } from "./keyboard.js";
import * as snapshot from "./snapshot.js";
import { setLang, t } from "./i18n.js";
import { safeUrl } from "./text.js";
import { initGate, showGate } from "./gate.js";
import { initSheet, openSheet } from "./sheet.js";

const $ = (id) => document.getElementById(id);
const state = { me: null, bot: "", name: "", lang: null, telegram: "", guest: false, connected: false };
const REVEAL_WAIT = 200; // ms the chat may wait for the emoji pictures in sight before it shows

const feed = new Feed($("feed"), {
  onUnread(count, atBottom) {
    $("jump").classList.toggle("hidden", atBottom && count === 0);
    $("jump-n").classList.toggle("hidden", count === 0);
    $("jump-n").textContent = String(count);
  },
  onChange: remember,
});

const live = new Live({
  onOp: apply,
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
    $("ov-alert").classList.remove("hidden");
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

function apply(op, swap = false) {
  if (op.op === "msg") feed.put(op.id, op.body, swap);
  else if (op.op === "del") feed.remove(op.id);
  else if (op.op === "kb") {
    setKeyboard(op.rows);
    remember();
  }
  else if (op.op === "toast") toast(op.text, op.alert);
  else if (op.op === "moved") {
    session.set(op.session); // the guest opened the bot in Telegram: the account is that one now
    location.reload();
  }
  else if (op.op === "typing") {
    status(t("typing"), true);
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => status(""), 5000);
  }
  if (op.op === "msg" || op.op === "del") empty();
}

function applyAll(ops) {
  clearTimeout(typingTimer);
  status("");
  const swap = (ops || []).some((op) => op.op === "del"); // one screen becomes another
  for (const op of ops || []) apply(op, swap);
}

function empty() {
  $("empty").classList.toggle("hidden", feed.size > 0);
}

async function answer(request) {
  const { status: code, data } = await request;
  if (code === 401) return signOut(t("ended"));
  if (code === 0) return toast(t("offline"));
  if (code === 409 || code === 403 || code === 429) return toast(data.message || t("offline"));
  if (code !== 200) return toast(t("offline"));
  applyAll(data.ops);
  if (data.lang && data.lang !== state.lang) await refresh(); // a language picked in the bot
  return true;
}

// `typed`: the user wrote it (it shows at once); a key of the menu just opens its section.
export async function say(text, typed = true) {
  const clean = text.trim();
  if (!clean) return;
  const shown = typed ? feed.pending(clean) : null;
  $("empty").classList.add("hidden");
  const done = await answer(call("send", { text: clean }));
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

// A link to this very bot (t.me/<bot>?start=X) starts it here, as Telegram would.
function ownStart(url) {
  const found = /^(?:https?:\/\/)?(?:t|telegram)\.me\/([\w]+)\/?(?:\?start=([\w-]+))?$/i.exec(url);
  if (!found || found[1].toLowerCase() !== state.bot.toLowerCase()) return null;
  return found[2] ? `/start ${found[2]}` : "/start";
}

function openUrl(url) {
  const own = ownStart(url);
  if (own) return say(own);
  const safe = safeUrl(url);
  if (safe) window.open(safe, "_blank", "noopener,noreferrer");
}

async function openApp(button) {
  const tab = window.open("", "_blank");
  const { status: code, data } = await waiting(button, call("play", { url: button.dataset.app }));
  if (code === 200 && data.url && tab) {
    tab.opener = null;
    tab.location.href = data.url;
  } else {
    tab?.close();
    if (code === 401) signOut(t("ended"));
    else toast(t("offline"));
  }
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
  $("lightbox").classList.remove("hidden");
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
    if (key) say(key.dataset.say, false);
  });
  const cmds = $("cmds");
  const toggle = (open) => {
    cmds.classList.toggle("hidden", !open);
    $("btn-cmd").setAttribute("aria-expanded", String(open));
  };
  $("btn-cmd").addEventListener("click", (event) => {
    event.stopPropagation();
    toggle(cmds.classList.contains("hidden"));
  });
  cmds.addEventListener("click", (event) => {
    const item = event.target.closest(".cmd");
    toggle(false);
    if (item) say(item.dataset.cmd);
  });
  document.addEventListener("click", () => toggle(false));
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
  state.guest = me.guest;
  setLang(me.lang);
  document.title = me.title;
  if (me.title === title) return;
  $("title").replaceChildren(...emojified(me.title));
  $("empty-title").replaceChildren(...emojified(me.title));
}

async function refresh() {
  const { status: code, data } = await call("me");
  if (code === 401 || code === 403) return signOut(code === 403 ? data.message : t("ended"));
  if (code !== 200) return null;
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

// The chat appears once, whole: laid out and scrolled while unseen, with the emoji pictures in
// sight drawn (they come from the browser's cache in a moment), then one short fade.
async function reveal() {
  const app = $("app");
  if (!app.classList.contains("hidden")) return;
  $("gate").classList.add("hidden");
  app.classList.add("veiled");
  app.classList.remove("hidden");
  feed.settle();
  await pictures(app, REVEAL_WAIT);
  feed.settle();
  $("boot").classList.add("hidden");
  app.classList.remove("veiled");
  rising();
}

let offlineSaid = false;
export async function enter() {
  const kept = $("app").classList.contains("hidden") ? snapshot.load() : null;
  if (kept) {
    paint(kept);
    reveal();
  }
  const data = await refresh();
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

export function signOut(message = "") {
  live.stop();
  state.connected = false;
  state.me = null;
  snapshot.forget();
  session.drop();
  $("app").classList.add("hidden");
  $("ov-sheet").classList.add("hidden");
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
  $("alert-ok").addEventListener("click", () => $("ov-alert").classList.add("hidden"));
  $("lightbox").addEventListener("click", () => $("lightbox").classList.add("hidden"));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    for (const id of ["lightbox", "ov-alert", "ov-sheet", "cmds"]) $(id).classList.add("hidden");
    $("btn-cmd").setAttribute("aria-expanded", "false");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) keep();
    else live.wake();
  });
  addEventListener("pagehide", keep);
}

init();
