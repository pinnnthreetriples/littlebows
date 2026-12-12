// THE KEYS TO THE SECRET ROOM. A key is given once for a deck of videos in which at least one was sold; one key is one spin
// of the star wheel. "found" = the player has been through the door once: from then on the home screen shows the small door.
// The prototype keeps both in the browser (the app will keep them on the server). For checks: ?keys=2, ?found=1, ?fresh=1.
const K = "lbRoom",
  Q = new URLSearchParams(location.search);
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(K)) || {};
  } catch {
    return {};
  }
};
const write = (v) => localStorage.setItem(K, JSON.stringify(v));
if (Q.has("fresh")) write({});
if (Q.has("keys")) write({ ...read(), keys: +Q.get("keys") });
if (Q.has("found")) write({ ...read(), found: Q.get("found") !== "0" });

/** The new path (the deck, the key, the door) is on: ?secret, and always inside the room itself (?night). */
export const SECRET = Q.has("secret") || Q.has("night");
export const room = {
  get keys() {
    return read().keys || 0;
  },
  get found() {
    return !!read().found;
  },
  add(n = 1) {
    write({ ...read(), keys: this.keys + n });
  },
  spend() {
    write({ ...read(), keys: Math.max(0, this.keys - 1) });
  },
  find() {
    write({ ...read(), found: true });
  },
};
