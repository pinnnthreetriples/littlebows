// THE ADAPTER TO TELEGRAM'S MINI APP OBJECT for the features added after sign-in and payments: the system back button, swipe lock, bar
// colours, and "the app went to the background". Every call is silent when we are outside Telegram or the client is too old, so a
// plain browser sees nothing of it. (Sign-in, payments and the older calls elsewhere keep reading window.Telegram themselves.)
import { OURS } from "./frame.js";

/** Telegram's WebApp object: the page above's when it is ours (a page in a frame that loaded Telegram's script has a copy that is cut off
 * from Telegram: the profile in the home's frame), else this window's own, else the top page's (a page of ours in a frame has none; the top
 * page is same-origin, and in Telegram Web it is Telegram's own and closed to us, which throws and falls back to null). Not cached: the
 * script may load late. */
export function tg() {
  try {
    if (OURS) {
      const above = window.parent.Telegram?.WebApp;
      if (above) return above;
    }
    return window.Telegram?.WebApp ?? (window.top !== window ? window.top.Telegram?.WebApp : null) ?? null;
  } catch {
    return null;
  }
}

/** The client speaks at least this Bot API version of the Mini App. */
export const can = (version) => !!tg()?.isVersionAtLeast?.(version);

// Pages that load telegram-web-app.js not at all (the wheel, the chest) get it here, after first paint and never as a frame's own copy
// (a frame's own object would hide the top page's). Only when this tab was opened by Telegram: the sign-in data in the address or kept
// by net/mode.js. Outside Telegram nothing is requested.
(() => {
  if (window.Telegram || OURS) return;
  let inTelegram = /tgWebAppData=/.test(location.hash);
  try {
    inTelegram ||= !!sessionStorage.getItem("lbTma");
  } catch {
    /* storage may be closed */
  }
  if (!inTelegram) return;
  const s = document.createElement("script");
  s.src = "https://telegram.org/js/telegram-web-app.js";
  s.async = true;
  document.head.append(s);
})();

/** Runs `fn` now if Telegram's object is there; else once more when the page has finished loading (the script is async). */
function whenThere(fn) {
  if (tg()) return fn();
  if (document.readyState !== "complete") addEventListener("load", fn, { once: true });
}

/** The page's dark ground as #RRGGBB, from the design token --violet-13 (the ground of <html>); null if it cannot be read. */
function ground() {
  const m = getComputedStyle(document.documentElement).getPropertyValue("--violet-13").trim().match(/^(\d+)\s+(\d+)\s+(\d+)$/);
  return m && "#" + m.slice(1, 4).map((n) => (+n).toString(16).padStart(2, "0")).join("");
}

let inited = false;
/** Once per app start: a swipe down must not close the app mid-spin, and Telegram's own bars take the page's dark ground. */
export function tgInit() {
  whenThere(() => {
    const app = tg();
    if (inited || !app) return;
    inited = true;
    const call = (version, fn) => can(version) && fn();
    call("7.7", () => app.disableVerticalSwipes());
    const color = ground();
    if (!color) return;
    call("6.1", () => {
      app.setHeaderColor(color);
      app.setBackgroundColor(color);
    });
    call("7.10", () => app.setBottomBarColor(color));
  });
}

let shown = null; // the one handler on Telegram's button now
let want = null; // the handler the page asked for last
function applyBack() {
  const b = tg()?.BackButton;
  if (!b || !can("6.1")) return;
  if (shown) b.offClick(shown);
  shown = want;
  if (want) {
    b.onClick(want);
    b.show();
  } else b.hide();
}
/** Telegram's back button with exactly this handler (the previous one is removed), or hidden for null. */
export function tgBack(handler) {
  // Telegram's button belongs to the outermost page of ours: a page in a frame (the profile over the home, the wheel in the home) never
  // touches it, or its handler would replace the one the page above steers (shell/pages.js, shell/game.js)
  if (OURS) return;
  want = handler;
  whenThere(applyBack);
}

/** Whether the page is out of sight: the tab is hidden or Telegram has sent the app to the background (8.0). */
export const isAway = () => document.hidden || gone;
let gone = false;
let last = false;
const subs = new Set();
const notify = () => {
  const now = isAway();
  if (now === last) return; // visibilitychange and Telegram's own event often both say it: once is enough
  last = now;
  for (const [sleep, wake] of subs) (now ? sleep : wake)();
};
let hooked = null;
function hook() {
  const app = tg();
  if (hooked || !app || !can("8.0")) return;
  hooked = app;
  const off = () => ((gone = true), notify()),
    on = () => ((gone = false), notify());
  app.onEvent("deactivated", off);
  app.onEvent("activated", on);
  // a frame that is replaced (the wheel's frame is built anew on every return home) must not leave its handlers on the top page
  addEventListener("pagehide", () => {
    app.offEvent("deactivated", off);
    app.offEvent("activated", on);
  });
}
/** `onSleep` when the page goes out of sight, `onWake` when it is back; each fires only on a real change. */
export function tgAwake(onSleep, onWake) {
  if (!subs.size) {
    addEventListener("visibilitychange", notify);
    last = isAway();
  }
  subs.add([onSleep, onWake]);
  whenThere(hook);
}
