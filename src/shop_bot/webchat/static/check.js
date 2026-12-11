// «Я не робот»: Cloudflare Turnstile. The widget shows itself only when it needs the visitor;
// its script is loaded the first time a token is asked for.

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let key = ""; // the widget's key from the server; empty: the check is off
let loading = null;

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

// A fresh token for one request, shown in `box` if the visitor has to tick it. "" when the check
// is off or did not work out: the server decides what that means.
export async function proof(box) {
  if (!key) return "";
  try {
    await load();
  } catch {
    return "";
  }
  return new Promise((resolve) => {
    const done = (token) => {
      window.turnstile.remove(id);
      resolve(token);
    };
    const id = window.turnstile.render(box, {
      sitekey: key,
      appearance: "interaction-only",
      "response-field": false,
      retry: "never",
      callback: done,
      "error-callback": () => {
        done("");
        return true;
      },
    });
  });
}
