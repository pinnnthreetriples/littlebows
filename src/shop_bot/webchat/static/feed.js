// The chat's messages on the page: drawn, kept in step with the server, scrolled.

import { bubble, dayLabel, dayOf } from "./bubble.js";

const NEAR_BOTTOM = 120;

// Two bodies of one message show the same: its picture's signed address is renewed every hour.
function same(a, b) {
  const plain = (body) => JSON.stringify({ ...body, media: body.media && { ...body.media, url: "" } });
  return plain(a) === plain(b);
}

// A kept message whose picture has a new address: the same picture, still shown while it loads.
function renewed(item, body) {
  const img = item.querySelector(".media img");
  const url = body.media?.url;
  if (!img || !url || img.getAttribute("src") === url) return;
  img.src = url;
  img.parentElement.style.setProperty("--photo", `url("${url}")`);
}

export class Feed {
  constructor(element, { onUnread, onChange }) {
    this.el = element;
    this.onUnread = onUnread;
    this.onChange = onChange; // the messages changed: chat.js keeps them for the next reload
    this.unread = 0;
    this.bodies = new Map(); // id → body, of what is shown
    this.from = 0; // px from the bottom to keep while the feed cannot be measured
    element.addEventListener("scroll", () => {
      if (this.atBottom()) this.setUnread(0);
    }, { passive: true });
  }

  atBottom() {
    const el = this.el;
    return el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
  }

  // How far the view is from the bottom: 0 when it is there.
  fromBottom() {
    const el = this.el;
    return this.atBottom() ? 0 : Math.round(el.scrollHeight - el.scrollTop - el.clientHeight);
  }

  // Back to where the view was (the bottom, or `from` px above it), once the feed is laid out.
  settle(from = this.from) {
    this.from = from;
    const el = this.el;
    el.scrollTop = el.scrollHeight - el.clientHeight - from;
    this.setUnread(from ? this.unread : 0); // shows «down» when the view is above the bottom
  }

  toBottom(smooth = false) {
    this.from = 0;
    this.el.scrollTo({ top: this.el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    this.setUnread(0);
  }

  setUnread(count) {
    this.unread = count;
    this.onUnread(count, this.atBottom());
  }

  get size() {
    return this.el.querySelectorAll(".msg").length;
  }

  // The last `count` messages shown, oldest first.
  messages(count) {
    const ids = [...this.bodies.keys()].sort((a, b) => a - b).slice(-count);
    return ids.map((id) => ({ id, body: this.bodies.get(id) }));
  }

  find(id) {
    return this.el.querySelector(`.msg[data-id="${CSS.escape(String(id))}"]`);
  }

  // Draws everything anew, nothing popping in: the chat kept from the last visit, or none.
  reset(messages, from = 0) {
    this.bodies = new Map(messages.map((m) => [m.id, m.body]));
    this.el.replaceChildren(...messages.map((m) => bubble(m.id, m.body)));
    this.days();
    this.settle(from);
  }

  // The server's history over what is shown: only what changed is redrawn, in place, and the
  // view keeps its place (the bottom stays the bottom).
  sync(messages) {
    const from = this.fromBottom();
    for (const chip of this.el.querySelectorAll(".day")) chip.remove();
    const wanted = new Set(messages.map((m) => String(m.id)));
    for (const item of this.el.querySelectorAll(".msg")) {
      if (!wanted.has(item.dataset.id)) item.remove();
    }
    let before = null; // the message the next one goes after
    for (const { id, body } of messages) {
      let item = this.find(id);
      const kept = this.bodies.get(id);
      if (item && kept && same(kept, body)) renewed(item, body);
      else if (item) item.replaceWith((item = bubble(id, body)));
      else item = bubble(id, body);
      const next = before ? before.nextElementSibling : this.el.firstElementChild;
      if (item !== next) this.el.insertBefore(item, next);
      before = item;
    }
    this.bodies = new Map(messages.map((m) => [m.id, m.body]));
    this.days();
    this.settle(from);
    this.onChange();
  }

  // A new or changed message; changes keep their place, new ones go by their id and pop in,
  // unless `swap`: it replaces a screen removed in the same answer, so it is just there.
  put(id, body, swap = false) {
    const stick = this.atBottom();
    const fresh = bubble(id, body);
    const old = this.find(id);
    if (old) {
      old.replaceWith(fresh);
    } else {
      if (!swap) fresh.classList.add("pop");
      const after = [...this.el.querySelectorAll(".msg")].find((m) => Number(m.dataset.id) > id);
      if (after) this.el.insertBefore(fresh, after);
      else this.el.append(fresh);
      if (!stick && body.out) this.setUnread(this.unread + 1);
    }
    this.bodies.set(id, body);
    this.days();
    if (stick || !body.out) this.toBottom();
    this.onChange();
  }

  remove(id) {
    this.bodies.delete(id);
    const old = this.find(id);
    if (!old) return;
    old.remove();
    this.days();
    this.onChange();
  }

  // A message the user just sent, shown before the server answers.
  pending(text) {
    const id = `p${Date.now()}`;
    const body = { out: false, text, entities: [], rows: [], at: Date.now() / 1000, pending: true };
    const item = bubble(id, body);
    item.classList.add("pending", "pop");
    this.el.append(item);
    this.toBottom();
    return item;
  }

  days() {
    for (const chip of this.el.querySelectorAll(".day")) chip.remove();
    let last = null;
    for (const item of this.el.querySelectorAll(".msg[data-at]")) {
      const day = dayOf(Number(item.dataset.at));
      if (day === last) continue;
      last = day;
      const chip = document.createElement("div");
      chip.className = "day";
      chip.textContent = dayLabel(day);
      item.before(chip);
    }
  }
}
