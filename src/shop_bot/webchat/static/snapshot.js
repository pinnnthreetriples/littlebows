// The chat as it was last drawn, kept in this browser: a reload paints it at once, before the
// server is asked, and then only what changed is redrawn (chat.js). It belongs to one session and
// goes when the page signs out.

import { session } from "./api.js";

const KEY = "wc-snapshot";
export const KEEP = 60; // messages: more than a screen, the rest comes with the server's history
const MAX = 300000; // characters; localStorage is shared with the games' pages

// Which session it was drawn for, without keeping the session a second time.
function owner() {
  let hash = 0;
  for (const char of session.get()) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return String(hash);
}

export function load() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || "null");
    return kept && kept.owner === owner() && Array.isArray(kept.messages) ? kept : null;
  } catch {
    return null;
  }
}

// Keeps `chat`: {me, messages, keyboard, open, from}; the oldest messages go if it is too big.
export function save(chat) {
  let messages = chat.messages.slice(-KEEP);
  let text = "";
  for (;;) {
    text = JSON.stringify({ ...chat, messages, owner: owner() });
    if (text.length <= MAX || !messages.length) break;
    messages = messages.slice(Math.ceil(messages.length / 4));
  }
  try {
    localStorage.setItem(KEY, text);
  } catch {
    forget(); // no room: none rather than an old one
  }
}

export function forget() {
  localStorage.removeItem(KEY);
}
