// The sign-in of a player who is not in Telegram: the web version of the bot (/w/) and the login link open the game at
// /next/#dc=<session>. The session is kept for the next visits and leaves the address at once; Telegram's own sign-in
// always wins over it. The server takes it in the header `Authorization: dcs <session>` (webapp/middleware.py) and never
// gives it an admin's rights. It ends with «Выйти на всех устройствах» or after its time: the server answers 401.
import { closeApp, forgetInitData, inClient, initData, openLink } from "../core/telegram";

/** the same key the Mini App before this one used: whoever was signed in there stays signed in */
const KEY = "lb_dc_session";
const CLOSE_AFTER_LINK_MS = 300;
const IN_HASH = /[#&]dc=([\w.-]+)/;

/** The session in an address's #…, and that #… without it (pure: the unit test checks it). */
export function splitHash(hash: string): { session: string; rest: string } {
  const session = IN_HASH.exec(hash)?.[1] ?? "";
  const rest = session ? hash.replace(IN_HASH, (m) => (m[0] === "#" ? "#" : "")).replace(/^#&?/, "#") : hash;
  return { session, rest: rest === "#" ? "" : rest };
}

function take(): string {
  const { session, rest } = splitHash(location.hash);
  if (!session) {
    try {
      return localStorage.getItem(KEY) ?? "";
    } catch {
      return "";
    }
  }
  forgetInitData(); // the link says who plays now, not what this tab remembers of Telegram
  try {
    localStorage.setItem(KEY, session);
    history.replaceState(history.state, "", location.pathname + location.search + rest);
  } catch {
    /* storage off: the address keeps the session, so a reload still has it */
  }
  return session;
}
let held = take();

/** The session while there is no Telegram ("": none). */
export const session = (): string => (initData() ? "" : held);

/** The value of the Authorization header: Telegram's sign-in, else the session. */
export function authorization(): string {
  const dcs = session();
  return dcs ? `dcs ${dcs}` : `tma ${initData()}`;
}

/** The server no longer takes the session: it is forgotten, so the next link starts clean. */
export function endSession(): void {
  if (!session()) return;
  held = "";
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage off */
  }
}

/** Back to the chat with the bot: Telegram closes the Mini App (`link`, a t.me address, is opened in the chat first); a
 * player of the web version goes to its chat, /w/. */
export function toChat(link = ""): void {
  if (!inClient()) return location.assign("/w/");
  if (link) openLink(link);
  // an older client drops the link when the app closes in the same moment
  setTimeout(closeApp, link ? CLOSE_AFTER_LINK_MS : 0);
}
