// The owner's calls (/api/admin/*). net/live.js `call` knows only GET and POST, and it opens the player's state for a page that plays;
// the editor needs PUT, PATCH and DELETE and no player state, so it has its own call with the same sign-in header.
import { TMA } from "../net/mode.js";

/** One call to the server: resolves to its JSON; rejects with `status` and `message` when the server refuses (the owner's refusals are
 * 400 { error: "notice", message } in Russian), without `status` when it does not answer. */
export async function api(method, path, body) {
  const ctl = new AbortController(),
    timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(path, {
      method,
      headers: { Authorization: `tma ${TMA}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error(data?.message || `Ошибка ${r.status}`), { code: data?.error, status: r.status });
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** What to tell the owner about a failed call: the server's own words, or that there is no connection. */
export const wording = (e) => (e.status ? e.message : "Нет связи. Попробуйте ещё раз");
