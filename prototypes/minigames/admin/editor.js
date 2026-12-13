// THE OWNER'S EDITOR OF THE TWO WHEELS. This file only asks the server who the player is and fetches both wheels; the screen itself is
// built after the answer (screen.js), so the loading screen of the design system stands until there is something to show.
// Admin = GET /api/admin/room answers 200. 401 and 403 are «not the owner»; anything else (no answer, 500) is the «no connection» screen
// with a retry (net/down.js), the same as on every page.
import { api } from "./api.js";
import { needed } from "../net/down.js";
import { ready } from "../ds/ready.js";

// both answers are asked for at once (not one after the other), and the screen's own code (sprite letters, the fonts, the ribbon) is fetched
// meanwhile: nothing waits for what the other part is waiting for
async function load() {
  try {
    const [room, editor] = await Promise.all([api("GET", "/api/admin/room"), api("GET", "/api/admin/editor")]);
    return { room, editor };
  } catch (e) {
    if (e.status === 401 || e.status === 403) return null;
    throw e;
  }
}
const [data, { start }] = await Promise.all([needed(load), import("./screen.js")]);
start(data);
ready(700); // the loading screen of the design system stood until the first rows were built; the pictures get 0.7 s more, not all of them
