// Signing in: «Начать» (a guest, no Telegram needed), the bot's one-time link (#login=...) or a
// code typed here.

import { call, session } from "./api.js";
import { proof, reason, setKey, settled } from "./check.js";
import { t } from "./i18n.js";
import { hide, show } from "./motion.js";
import * as snapshot from "./snapshot.js";

const $ = (id) => document.getElementById(id);
const ERRORS = { 401: "bad_code", 403: "check", 429: "slow", 0: "offline" };
let enter = null; // set by initGate: opens the chat once signed in
let begin = null; // and starts the bot for a new guest
let greeted = null; // the server's hello: the bot's name and the key of «я не робот»
let botUrl = "https://t.me/"; // the bot in Telegram, once the hello names it
const GUESTS_FROM = 2 ** 52; // services/identity.py: the ids of the site's guests begin here

// XXXX-XXXX-XXXX as it is typed: letters and digits only, dashes put in.
function shape(raw) {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  return clean.match(/.{1,4}/g)?.join("-") ?? "";
}

function fail(key) {
  $("gate-err").textContent = key ? t(key) : "";
  if (!key) return;
  $("gate").classList.remove("shake");
  void $("gate").offsetWidth;
  $("gate").classList.add("shake");
}

async function signIn(path, body, errors) {
  const { status, data } = await call(path, body);
  if (status === 200 && data.session) {
    session.set(data.session);
    await enter();
    return true;
  }
  fail(errors[status] ?? "offline");
  return false;
}

async function submit(event) {
  event.preventDefault();
  const code = $("code").value.replace(/-/g, "");
  if (code.length !== 12) return fail("short_code");
  const go = $("gate-go");
  go.disabled = true;
  await signIn("login", { code, ...(await check()) }, ERRORS);
  go.disabled = false;
}

// The token of «я не робот» for one sign-in; the widget shows under the buttons if it must.
async function check() {
  await greeted;
  const token = await proof($("gate-check"));
  return token ? { check: token } : { check: "", why: reason() };
}

async function start() {
  const go = $("gate-start");
  go.disabled = true;
  const done = await signIn("guest", await check(), ERRORS);
  go.disabled = false;
  if (done) await begin();
}

// «У меня есть код»: the code field instead of «Начать»; the same button leads back.
function byCode(shown) {
  for (const id of ["by-code", "gate-go"]) $(id).classList.toggle("hidden", !shown);
  $("gate-start").classList.toggle("hidden", shown);
  const other = $("gate-has-code");
  other.dataset.t = shown ? "no_code" : "have_code";
  other.textContent = t(other.dataset.t);
  if (shown) $("code").focus();
}

// Settles once the server's hello is in and the «Я не робот» script it may start has loaded:
// what can wait (the shop's moving picture) does not compete with the sign-in.
export async function greeting() {
  await greeted;
  await settled();
}

export function showGate(message = "") {
  $("boot").classList.add("hidden");
  $("moved").classList.add("hidden");
  $("gate").classList.remove("hidden");
  $("gate-err").textContent = message;
  $("code").value = "";
  byCode(false);
}

async function hello() {
  const { status, data } = await call("hello");
  if (status !== 200) return;
  setKey(data.check);
  if (!data.bot) return;
  if (data.title) {
    $("gate-title").removeAttribute("data-t"); // the bot's name, in every language
    $("gate-title").textContent = data.title;
  }
  botUrl = `https://t.me/${data.bot}`;
  const link = $("gate-bot");
  link.href = botUrl;
  link.hidden = false;
}

// The page of a guest whose account went to Telegram: the bot is there, and this site is signed
// in again only with the bot's link or a code.
export function showMoved() {
  $("boot").classList.add("hidden");
  $("gate").classList.add("hidden");
  $("moved").classList.remove("hidden");
}

export async function initGate(options) {
  enter = options.enter;
  begin = options.begin;
  $("gate-start").addEventListener("click", start);
  $("gate-has-code").addEventListener("click", () => byCode($("by-code").classList.contains("hidden")));
  $("code").addEventListener("input", (event) => {
    const input = event.target;
    input.value = shape(input.value);
    fail("");
  });
  $("gate-form").addEventListener("submit", submit);
  $("moved-bot").addEventListener("click", () => window.open(botUrl, "_blank", "noopener,noreferrer"));
  $("moved-enter").addEventListener("click", () => showGate());
  greeted = hello();
  // A link from the bot opened in a tab that already shows this page: sign in with it too.
  window.addEventListener("hashchange", () => linked() && location.reload());
  if (await fromLink()) return;
  if (session.get()) return enter();
  showGate();
}

function linked() {
  return new URLSearchParams(location.hash.slice(1)).get("login");
}

// Signs in with the bot's one-time link, if the address has one; true when it was there.
// A link used twice (the bot's button pressed again) keeps the session this browser has.
async function fromLink() {
  const token = linked();
  if (!token) return false;
  history.replaceState(null, "", location.pathname);
  if (!(await switching(token))) {
    await enter();
    return true;
  }
  if (await signIn("link", { token }, { 401: "bad_link", 0: "offline" })) return true;
  if (session.get()) await enter();
  else showGate($("gate-err").textContent);
  return true;
}

// The account a token is for: <kind>.<user id>.… (services/web_access.py).
function owner(token) {
  return token.split(".")[1] || "";
}

// May a link sign in here? A link of another account must not quietly replace the session this
// browser keeps (someone's link could take a guest's account away for good): the user decides,
// and staying is the default. A link of the same account, or a kept session already ended: yes.
async function switching(token) {
  const mine = session.get();
  if (!mine || owner(mine) === owner(token)) return true;
  if ((await call("me")).status === 401) return true;
  $("switch-guest").classList.toggle("hidden", Number(owner(mine)) < GUESTS_FROM);
  const yes = await ask($("ov-switch"));
  if (yes) snapshot.forget(); // the other account's chat is not drawn first
  return yes;
}

function ask(sheet) {
  return new Promise((resolve) => {
    const done = (yes) => {
      sheet.onclick = null;
      hide(sheet);
      resolve(yes);
    };
    sheet.onclick = (event) => {
      if (event.target === sheet || event.target.closest("#switch-keep")) done(false);
      else if (event.target.closest("#switch-go")) done(true);
    };
    show(sheet);
    $("switch-keep").focus();
  });
}
