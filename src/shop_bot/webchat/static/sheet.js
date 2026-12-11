// The profile sheet: a new code, the theme, signing out here or everywhere.

import { call } from "./api.js";
import { t } from "./i18n.js";
import { hide, show } from "./motion.js";

const $ = (id) => document.getElementById(id);
const THEME = "lb.web.theme";
const THEMES = ["auto", "light", "dark"];
let hooks = null; // set by initSheet: signing out, toasts, the bot's and the user's names

function theme() {
  const saved = localStorage.getItem(THEME);
  return THEMES.includes(saved) ? saved : "auto";
}

function applyTheme(name) {
  const root = document.documentElement;
  if (name === "auto") root.removeAttribute("data-theme");
  else root.dataset.theme = name;
  const dark = name === "dark" || (name === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.content = dark ? "#1d1621" : "#ffffff";
  }
  $("theme-val").textContent = t(`theme_${name}`);
}

function close() {
  hide($("ov-sheet"));
}

export function openSheet() {
  const name = hooks.name();
  $("sheet-name").textContent = name;
  $("me-ava").textContent = [...name.replace(/[^\p{L}\p{N}]/gu, "")][0]?.toUpperCase() || "★";
  $("codebox").classList.add("hidden");
  // A guest has no code and no way back in: no new code, no signing out until Telegram is linked.
  for (const id of ["btn-code", "sign-out"]) $(id).classList.toggle("hidden", hooks.guest());
  $("btn-tg").href = hooks.telegram() || "https://t.me/";
  applyTheme(theme());
  show($("ov-sheet"));
}

async function newCode() {
  const { status, data } = await call("code", {});
  if (status === 401) return hooks.signOut(t("ended"));
  if (status !== 200) return hooks.toast(t("offline"));
  const code = data.code;
  $("code-out").textContent = code;
  $("codebox").classList.remove("hidden");
}

async function outEverywhere() {
  if (!confirm(t("sure_out_all"))) return;
  const { status } = await call("logout", {});
  if (status !== 200 && status !== 401) return hooks.toast(t("offline"));
  hooks.signOut();
}

export function initSheet(options) {
  hooks = options;
  applyTheme(theme());
  $("ov-sheet").addEventListener("click", (event) => {
    if (event.target === event.currentTarget) close();
  });
  $("btn-code").addEventListener("click", newCode);
  $("btn-copy").addEventListener("click", async () => {
    await navigator.clipboard?.writeText($("code-out").textContent);
    hooks.toast(t("copied"));
  });
  $("btn-theme").addEventListener("click", () => {
    const next = THEMES[(THEMES.indexOf(theme()) + 1) % THEMES.length];
    localStorage.setItem(THEME, next);
    applyTheme(next);
  });
  $("btn-out").addEventListener("click", () => hooks.signOut());
  $("btn-out-all").addEventListener("click", outEverywhere);
  $("btn-tg").addEventListener("click", close);
}
