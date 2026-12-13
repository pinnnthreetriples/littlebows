// THE OWNER'S EDITOR OF THE TWO WHEELS. This file only asks the server who the player is and fetches both wheels; the screen itself is
// built after the answer (screen.js), so the loading screen of the design system stands until there is something to show.
// Admin = GET /api/admin/room answers 200. 401 and 403 are «not the owner»; anything else (no answer, 500) is the «no connection» screen
// with a retry (net/down.js), the same as on every page.
import { api } from "./api.js";
import { needed } from "../net/down.js";

async function load() {
  try {
    const room = await api("GET", "/api/admin/room");
    return { room, editor: await api("GET", "/api/admin/editor") };
  } catch (e) {
    if (e.status === 401 || e.status === 403) return null;
    throw e;
  }
}
const data = await needed(load);
// loaded only now: its parts (sprite letters, the ribbon) are not needed while the loading or «no connection» screen stands
const { start } = await import("./screen.js");
start(data);
