// «Я не робот»: Cloudflare Turnstile. The widget shows itself only when it needs the visitor;
// its script starts loading as soon as the sign-in shows (its key comes with the server's hello),
// so «Начать» does not wait for it, and otherwise the first time a token is asked for.

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let key = ""; // the widget's key from the server; empty: the check is off
let loading = null;
let why = ""; // what went wrong the last time no token came: the server logs it

export const reason = () => why;
// Settles once the widget's script is in (or failed); at once when none is loading.
export const settled = () => (loading ?? Promise.resolve()).then(() => {}, () => {});

export function setKey(found) {
  key = found || "";
  const signingIn = !document.getElementById("gate")?.classList.contains("hidden");
  if (key && signingIn) load().catch(() => {}); // a failure is tried again by proof()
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

// A fresh token for one request, shown in `box` if the visitor has to tick it. "" when the check
// is off or did not work out: the server decides what that means.
export async function proof(box) {
  why = "";
  if (!key) return "";
  try {
    await load();
  } catch {
    why = "script";
    return "";
  }
  return new Promise((resolve) => {
    const done = (token, reason = "") => {
      why = reason;
      window.turnstile.remove(id);
      resolve(token);
    };
    const id = window.turnstile.render(box, {
      sitekey: key,
      appearance: "interaction-only",
      "response-field": false,
      retry: "never",
      callback: (token) => done(token),
      "error-callback": (code) => {
        done("", `error ${code}`);
        return true;
      },
      "unsupported-callback": () => done("", "unsupported"),
    });
  });
}
