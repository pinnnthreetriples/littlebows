// The bot's keyboard under the composer, as a reply keyboard: drawn from its rows, hidden and
// shown by the composer's button. A change the user sees happen slides the composer (motion.js);
// the keyboard the page opens with, from the last visit or the server, is just there.

import { labelled } from "./bubble.js";
import { resize } from "./motion.js";

const $ = (id) => document.getElementById(id);
export const keyboard = { rows: null, open: true };

function draw() {
  const box = $("keyboard");
  const rows = keyboard.rows;
  $("btn-kb").classList.toggle("hidden", !rows);
  $("btn-kb").classList.toggle("on", Boolean(rows) && keyboard.open);
  box.classList.toggle("hidden", !rows || !keyboard.open);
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

function redraw(live) {
  if (live) resize($("keyboard").parentElement, $("feed"), $("keyboard"), draw);
  else draw();
}

// Rows the bot sent: the keyboard opens, as in Telegram. The server's rows when the page opens
// (`sent` false) change nothing if they are the ones shown, open or closed.
export function setKeyboard(rows, sent = true) {
  const next = rows && rows.length ? rows : null;
  if (!sent && JSON.stringify(next) === JSON.stringify(keyboard.rows)) return;
  keyboard.rows = next;
  keyboard.open = Boolean(next);
  redraw(sent);
}

// The keyboard as the last visit left it.
export function restoreKeyboard(rows, open) {
  keyboard.rows = rows && rows.length ? rows : null;
  keyboard.open = open !== false;
  redraw(false);
}

export function toggleKeyboard() {
  keyboard.open = !keyboard.open;
  redraw(true);
}
