// THE KEYS TO THE SECRET ROOM. Every video sold from a deck gives one key; one key is one spin
// of the star wheel. "found" = the player has been through the door once: from then on the home screen shows the small door.
// The demo keeps both in the browser (?keys=2, ?found=1, ?fresh=1); on the real server (signed
// in through Telegram) the key count is the server's: the state at load, then every answer that changes it, and the page never
// takes a key off on its own. There the room is found when the browser has the flag or the player holds a key.
import * as live from "../net/live.js";
import { dev } from "../net/mode.js";
const REAL = live.ON,
  K = "lbRoom",
  Q = new URLSearchParams(location.search);
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(K)) || {};
  } catch {
    return {};
  }
};
const write = (v) => localStorage.setItem(K, JSON.stringify(v));
// the demo only: ?fresh, ?keys=N, ?found=0|1
if (dev("fresh")) write({});
if (dev("keys")) write({ ...read(), keys: +Q.get("keys") });
if (dev("found")) write({ ...read(), found: Q.get("found") !== "0" });

/** The new path (the deck, the key, the door) is on: ?secret, and always inside the room itself (?night). */
export const SECRET = Q.has("secret") || Q.has("night") || REAL;
let held = live.STATE?.keys ?? 0;
export const room = {
  get keys() {
    return REAL ? held : read().keys || 0;
  },
  get found() {
    return !!read().found || (REAL && held > 0);
  },
  /** The player earned n keys: the demo counts them, the real server says how many there are now (total). */
  earn(n, total) {
    if (REAL) held = total;
    else write({ ...read(), keys: this.keys + n });
  },
  /** The server's count after a spin (real mode only). */
  set(total) {
    held = total;
  },
  /** The demo's spin takes a key. */
  spend() {
    write({ ...read(), keys: Math.max(0, this.keys - 1) });
  },
  find() {
    write({ ...read(), found: true });
  },
};
