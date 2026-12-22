// «Я не робот»: Cloudflare Turnstile. It is solved ahead, as soon as the sign-in shows (its key
// comes with the page), so «Начать» finds the token ready instead of waiting for the script and
// the check. The widget shows itself only when it needs the visitor. A token is good for one
// request and for five minutes. Nothing here waits for ever: where Cloudflare does not answer,
// the visitor is told and the next press tries again.

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const FRESH = 4 * 60 * 1000; // ms a token is kept: Cloudflare takes it for 5 minutes
const LOAD_WAIT = 10000; // ms for the widget's script
const SOLVE_WAIT = 15000; // ms for a token; none while the visitor has something to tick
let key = ""; // the widget's key from the server; empty: the check is off
let loading = null;
let ahead = null; // the check in work or done: {result, token, why, at, over}
let why = ""; // what went wrong the last time no token came: the server logs it

export const reason = () => why;
// Settles once the widget's script is in (or failed); at once when none is loading.
export const settled = () => (loading ?? Promise.resolve()).then(() => {}, () => {});

export function setKey(found) {
  key = found || "";
}

function load() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("turnstile"));
    };
    document.head.append(script);
  });
  return loading;
}

// The script, or an error saying it did not come in time (a later press may find it loaded).
function loaded() {
  let timer = 0;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("script timeout")), LOAD_WAIT);
  });
  return Promise.race([load(), late]).finally(() => clearTimeout(timer));
}

// The widget at work in `box`: resolves to {token} or {why}.
function widget(box) {
  return new Promise((resolve) => {
    let id = null;
    let timer = 0;
    const done = (found) => {
      clearTimeout(timer);
      box.classList.remove("asks");
      if (id !== null) window.turnstile.remove(id);
      resolve(found);
    };
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => done({ why: "timeout" }), SOLVE_WAIT);
    };
    wait();
    id = window.turnstile.render(box, {
      sitekey: key,
      appearance: "interaction-only",
      "response-field": false,
      retry: "never",
      callback: (token) => done({ token }),
      "error-callback": (code) => {
        done({ why: `error ${code}` });
        return true;
      },
      "unsupported-callback": () => done({ why: "unsupported" }),
      "before-interactive-callback": () => {
        clearTimeout(timer);
        box.classList.add("asks");
      },
      "after-interactive-callback": wait,
    });
  });
}

function solve(box) {
  const mine = { result: null, token: "", why: "", at: 0, over: false };
  mine.result = loaded()
    .then(() => widget(box), (error) => ({ why: error.message === "script timeout" ? error.message : "script" }))
    .catch((error) => ({ why: `render ${error.message}` }))
    .then((found) => Object.assign(mine, found, { at: Date.now(), over: true }));
  return mine;
}

// Starts the check before it is asked for; the token waits for proof().
export function prepare(box) {
  if (key && !ahead) ahead = solve(box);
}

// A token for one request: the one got ahead, or a new one when that failed or is too old. ""
// when the check is off or did not work out: the server decides what that means.
export async function proof(box) {
  why = "";
  if (!key) return "";
  if (ahead?.over && (!ahead.token || Date.now() - ahead.at > FRESH)) ahead = null;
  prepare(box);
  const mine = ahead;
  await mine.result;
  if (ahead === mine) ahead = null; // it is spent
  why = mine.why;
  return mine.token;
}
