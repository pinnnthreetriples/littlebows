// The bot's keyboard under the composer, as a reply keyboard: drawn from its rows, hidden and
// shown by the composer's button. It rises in only once the chat is on screen (`rising`), not
// while the page opens: the animation is given to it while it is hidden, for its next showing.

import { labelled } from "./bubble.js";

const $ = (id) => document.getElementById(id);
export const keyboard = { rows: null, open: true };
let rises = false;

export function drawKeyboard() {
  const box = $("keyboard");
  const rows = keyboard.rows;
  $("btn-kb").classList.toggle("hidden", !rows);
  $("btn-kb").classList.toggle("on", Boolean(rows) && keyboard.open);
  const hidden = !rows || !keyboard.open;
  if (hidden && rises) box.classList.add("rise");
  box.classList.toggle("hidden", hidden);
  box.replaceChildren(...(rows || []).map((row) => {
    const line = document.createElement("div");
    line.className = "krow";
    for (const spec of row) {
      const key = document.createElement("button");
      key.type = "button";
      key.className = `key${spec.style ? ` ${spec.style}` : ""}`;
      key.append(...labelled(spec));
      key.dataset.say = spec.text;
      line.append(key);
    }
    return line;
  }));
}

// Rows the bot sent: the keyboard opens, as in Telegram. The server's rows when the page opens
// (`sent` false) change nothing if they are the ones shown, open or closed.
export function setKeyboard(rows, sent = true) {
  const next = rows && rows.length ? rows : null;
  if (!sent && JSON.stringify(next) === JSON.stringify(keyboard.rows)) return;
  keyboard.rows = next;
  keyboard.open = Boolean(next);
  drawKeyboard();
}

// The keyboard as the last visit left it.
export function restoreKeyboard(rows, open) {
  keyboard.rows = rows && rows.length ? rows : null;
  keyboard.open = open !== false;
  drawKeyboard();
}

export function toggleKeyboard() {
  keyboard.open = !keyboard.open;
  drawKeyboard();
}

export function rising() {
  rises = true;
  if ($("keyboard").classList.contains("hidden")) $("keyboard").classList.add("rise");
}
